import { describe, expect, it, vi } from 'vitest';
import type { AdaptiveRoadmap } from '@nexus/shared';

vi.mock('../lib/firebase', () => ({
  getFirebaseClients: vi.fn().mockResolvedValue(null),
  isFirebaseClientConfigured: false,
}));

import {
  clearProfileDraft,
  CloudSyncPendingError,
  enqueueSliceWrite,
  getPendingWriteQueueSize,
  loadUserWorkspace,
  mergeConcurrentRoadmaps,
  readPendingSyncSlices,
  readProfileDraft,
  saveStudentProfile,
  stripUndefinedDeep,
  writeProfileDraft,
} from '../lib/storage';

function sampleRoadmap(overrides: Partial<AdaptiveRoadmap> = {}): AdaptiveRoadmap {
  return {
    id: 'rm-1',
    targetCareer: 'Backend Engineer',
    horizonDays: 90,
    weeklyHoursBudget: 12,
    nodes: [
      {
        id: 'n1',
        title: 'REST & Auth',
        description: 'Build Express APIs with validation.',
        horizon: '30_day',
        weekNumber: 1,
        category: 'core_skill',
        skillsTargeted: ['Node.js', 'REST APIs'],
        estimatedHours: 8,
        dependencies: [],
        status: 'available',
        dailyMissionSteps: [
          { id: 's1', label: 'Setup routes', done: true },
          { id: 's2', label: 'Add middleware', done: false },
        ],
      },
      {
        id: 'n2',
        title: 'PostgreSQL Indexing',
        description: 'Optimize SQL queries and indexes.',
        horizon: '30_day',
        weekNumber: 2,
        category: 'core_skill',
        skillsTargeted: ['SQL'],
        estimatedHours: 6,
        dependencies: ['n1'],
        status: 'locked',
        dailyMissionSteps: [{ id: 's3', label: 'Benchmark index', done: false }],
      },
    ],
    adaptationHistory: [],
    updatedAt: '2026-12-03T10:00:00.000Z',
    ...overrides,
  };
}

interface ProcessEmitterLike {
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
  off(event: 'unhandledRejection', listener: (reason: unknown) => void): void;
}

function getProcessEmitter(): ProcessEmitterLike | null {
  if (!('process' in globalThis)) return null;
  const candidate = (globalThis as { process?: unknown }).process;
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    'on' in candidate &&
    'off' in candidate &&
    typeof (candidate as { on?: unknown }).on === 'function'
  ) {
    return candidate as ProcessEmitterLike;
  }
  return null;
}

describe('Phase 0 Firestore Serialization & Concurrency Resilience', () => {
  it('LOCAL-01: strips nested undefined fields cleanly before Firestore writes', () => {
    const dirty = {
      id: 'rm-1',
      targetCompletionDate: undefined,
      nodes: [
        {
          id: 'n1',
          completedAt: undefined,
          steps: [{ id: 's1', note: undefined }],
        },
      ],
    };

    const cleaned = stripUndefinedDeep(dirty);
    const cleanedNode = cleaned.nodes[0];
    const cleanedStep = cleanedNode?.steps[0];
    expect('targetCompletionDate' in cleaned).toBe(false);
    expect(cleanedNode && 'completedAt' in cleanedNode).toBe(false);
    expect(cleanedStep && 'note' in cleanedStep).toBe(false);
    expect(cleaned.id).toBe('rm-1');
  });

  it('LOCAL-03: preserves completed milestone progress across concurrent remote writes', () => {
    const base = sampleRoadmap();
    const firstNode = base.nodes[0];
    const secondNode = base.nodes[1];
    expect(firstNode).toBeDefined();
    expect(secondNode).toBeDefined();
    if (!firstNode || !secondNode) return;

    const remoteNewer = sampleRoadmap({
      updatedAt: '2026-12-03T10:04:00.000Z',
      nodes: [
        {
          ...firstNode,
          status: 'completed',
          completedAt: '2026-12-03T10:04:00.000Z',
          dailyMissionSteps: [
            { id: 's1', label: 'Setup routes', done: true },
            { id: 's2', label: 'Add middleware', done: true },
          ],
        },
        secondNode,
      ],
    });

    const merged = mergeConcurrentRoadmaps(
      sampleRoadmap({ updatedAt: '2026-12-03T10:05:00.000Z' }),
      remoteNewer,
    );
    expect(merged.nodes[0]?.status).toBe('completed');
    expect(merged.nodes[0]?.dailyMissionSteps.every((s) => s.done)).toBe(true);
    expect(merged.nodes[0]?.completedAt).toBe('2026-12-03T10:04:00.000Z');
    const mergedSecond = merged.nodes[1];
    expect(mergedSecond && 'completedAt' in mergedSecond).toBe(false);
  });

  it('LOCAL-02: reports failed slices when Firebase clients are unavailable in firebase mode', async () => {
    const res = await loadUserWorkspace('u-test', 'firebase');
    expect(res.failedSlices).toEqual([
      'profile',
      'roadmap',
      'projects',
      'agent',
      'github',
    ]);
    expect(res.state.profile).toBeNull();
    expect(res.state.roadmap).toBeNull();
  });

  it('QUALITY-01: serializes concurrent writes, cleans up settled queue entries, and leaks zero unhandled rejections on failure', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    const proc = getProcessEmitter();
    proc?.on('unhandledRejection', onUnhandled);

    try {
      const order: string[] = [];
      let releaseFirst!: () => void;
      const firstGate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });

      const first = enqueueSliceWrite('u-queue:roadmap', async () => {
        order.push('first-start');
        await firstGate;
        order.push('first-end');
        return 'ok-1';
      });
      const second = enqueueSliceWrite('u-queue:roadmap', async () => {
        order.push('second-run');
        return 'ok-2';
      });

      expect(getPendingWriteQueueSize()).toBe(1);
      releaseFirst();
      await expect(Promise.all([first, second])).resolves.toEqual(['ok-1', 'ok-2']);
      await Promise.resolve();
      expect(order).toEqual(['first-start', 'first-end', 'second-run']);
      expect(getPendingWriteQueueSize()).toBe(0);

      // Caught failure must neither retain map entry nor fire unhandledRejection, and recovery succeeds
      const failing = enqueueSliceWrite('u-queue:roadmap', async () => {
        throw new Error('simulated network write failure');
      });
      await expect(failing).rejects.toThrow('simulated network write failure');
      await new Promise((r) => setTimeout(r, 15));
      expect(getPendingWriteQueueSize()).toBe(0);
      expect(unhandled).toEqual([]);

      const recovered = enqueueSliceWrite('u-queue:roadmap', async () => 'recovered-ok');
      await expect(recovered).resolves.toBe('recovered-ok');
      await Promise.resolve();
      expect(getPendingWriteQueueSize()).toBe(0);
    } finally {
      proc?.off('unhandledRejection', onUnhandled);
    }
  });

  it('LIVE-02: preserves profile draft and falls back to local pending-sync cache when cloud write fails', async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
    };

    try {
      const uid = 'u-live02';
      writeProfileDraft(uid, {
        fullName: 'Kabir Mehta',
        institution: 'NIT Surathkal',
        branch: 'CSE',
        yearOfStudy: 3,
        cgpa: '8.7',
        targetCareer: 'Backend & Distributed Systems Engineer',
        weeklyHoursAvailable: 14,
        targetCompletionDate: '2026-12-31',
        githubUsername: 'kabir-dev',
        skills: [{ name: 'Java', level: 'intermediate' }],
        interestsText: 'Distributed systems',
        secondaryGoalsText: 'Backend internships',
        constraints: ['Evening classes'],
        aptitude: {
          systemsThinking: 4,
          analyticalModeling: 4,
          productDesign: 3,
          infrastructureSecurity: 4,
          preferredWorkStyle: 'builder',
        },
        updatedAt: '2026-12-03T12:00:00.000Z',
      });
      expect(readProfileDraft(uid)?.fullName).toBe('Kabir Mehta');

      await expect(
        saveStudentProfile(uid, 'firebase', {
          uid,
          fullName: 'Kabir Mehta',
          institution: 'NIT Surathkal',
          branch: 'CSE',
          yearOfStudy: 3,
          cgpa: 8.7,
          currentSkills: [{ name: 'Java', level: 'intermediate' }],
          interests: ['Distributed systems'],
          targetCareer: 'Backend & Distributed Systems Engineer',
          secondaryGoals: ['Backend internships'],
          weeklyHoursAvailable: 14,
          targetCompletionDate: '2026-12-31',
          constraints: ['Evening classes'],
          githubUsername: 'kabir-dev',
          aptitudeProfile: {
            systemsThinking: 4,
            analyticalModeling: 4,
            productDesign: 3,
            infrastructureSecurity: 4,
            preferredWorkStyle: 'builder',
          },
          careerRecommendations: [],
          requiredSkillsForTarget: [],
          updatedAt: '2026-12-03T12:05:00.000Z',
        }),
      ).rejects.toBeInstanceOf(CloudSyncPendingError);

      expect(readPendingSyncSlices(uid)).toEqual(['profile']);
      const recovered = await loadUserWorkspace(uid, 'firebase');
      expect(recovered.state.profile?.fullName).toBe('Kabir Mehta');
      expect(recovered.pendingSyncSlices).toEqual(['profile']);

      clearProfileDraft(uid);
      expect(readProfileDraft(uid)).toBeNull();
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });
});
