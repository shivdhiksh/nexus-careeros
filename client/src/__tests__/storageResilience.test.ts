import { describe, expect, it, vi } from 'vitest';
import type { AdaptiveRoadmap } from '@nexus/shared';

vi.mock('../lib/firebase', () => ({
  getFirebaseClients: vi.fn().mockResolvedValue(null),
  isFirebaseClientConfigured: false,
}));

import {
  loadUserWorkspace,
  mergeConcurrentRoadmaps,
  stripUndefinedDeep,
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
});
