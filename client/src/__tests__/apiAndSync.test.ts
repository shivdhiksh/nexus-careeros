// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdaptiveRoadmap, StudentProfile } from '@nexus/shared';

vi.hoisted(() => {
  vi.stubEnv('VITE_ENABLE_EXTENDED_FIRESTORE', 'true');
});

const firestoreStore = new Map<string, Record<string, unknown>>();
let failNextSetDocError: Error | null = null;

vi.mock('../lib/firebase', () => ({
  getFirebaseClients: vi.fn().mockResolvedValue({
    app: {},
    auth: {},
    db: { kind: 'mock-db' },
  }),
  isFirebaseClientConfigured: true,
}));

vi.mock('firebase/firestore/lite', () => ({
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
  getDoc: vi.fn(async (ref: { path: string }) => {
    const val = firestoreStore.get(ref.path);
    return {
      exists: () => val !== undefined,
      data: () => val,
    };
  }),
  setDoc: vi.fn(async (ref: { path: string }, payload: Record<string, unknown>) => {
    if (failNextSetDocError) {
      const err = failNextSetDocError;
      failNextSetDocError = null;
      throw err;
    }
    firestoreStore.set(ref.path, payload);
  }),
  runTransaction: vi.fn(async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      get: async (ref: { path: string }) => {
        const val = firestoreStore.get(ref.path);
        return { exists: () => val !== undefined, data: () => val };
      },
      set: (ref: { path: string }, payload: Record<string, unknown>) => {
        firestoreStore.set(ref.path, payload);
      },
    };
    return fn(tx);
  }),
}));

import {
  adviseStudentAgent,
  analyzeGitHubPortfolio,
  analyzeJobDescription,
  analyzeResumeIdentity,
  analyzeStudentProfile,
  ApiClientError,
  discoverOpportunities,
  evaluateInterviewAnswer,
  fetchLearnPractice,
  fetchLearnResources,
  fetchLiveCareerTrends,
  fetchSystemHealth,
  generateAdaptiveRoadmap,
  generateInterviewQuestions,
  recalculateAdaptiveRoadmap,
  recommendProjects,
} from '../lib/api';
import {
  loadUserWorkspace,
  saveActiveRoadmap,
  saveAgentAdvice,
  saveGitHubAnalysis,
  saveIdentityState,
  saveJobsState,
  saveLearnState,
  saveOpportunitiesState,
  saveProjects,
  saveStudentProfile,
} from '../lib/storage';

const BASE_PROFILE: StudentProfile = {
  uid: 'u-cloud',
  fullName: 'Meera Iyer',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [{ name: 'SQL', level: 'intermediate' }],
  interests: ['Backend Systems'],
  targetCareer: 'Backend & Distributed Systems Engineer',
  secondaryGoals: ['Open Source'],
  weeklyHoursAvailable: 14,
  constraints: ['Semester labs'],
  aptitudeProfile: {
    systemsThinking: 4,
    analyticalModeling: 3,
    productDesign: 3,
    infrastructureSecurity: 4,
    preferredWorkStyle: 'architect',
  },
  careerRecommendations: [],
  requiredSkillsForTarget: [],
  updatedAt: '2026-12-03T12:00:00.000Z',
};

const BASE_ROADMAP: AdaptiveRoadmap = {
  id: 'rm-cloud',
  targetCareer: 'Backend & Distributed Systems Engineer',
  horizonDays: 90,
  weeklyHoursBudget: 14,
  nodes: [
    {
      id: 'n1',
      title: 'SQL Indexing',
      description: 'Master B-tree and composite indexes.',
      horizon: '30_day',
      weekNumber: 1,
      category: 'core_skill',
      skillsTargeted: ['SQL'],
      estimatedHours: 8,
      dependencies: [],
      status: 'available',
      dailyMissionSteps: [{ id: 's1', label: 'Create composite index', done: false }],
    },
  ],
  adaptationHistory: [],
  updatedAt: '2026-12-03T12:00:00.000Z',
};

afterEach(() => {
  firestoreStore.clear();
  failNextSetDocError = null;
  vi.restoreAllMocks();
});

describe('API Client & Firestore Sync Integration', () => {
  it('sends Bearer tokens across all typed API wrappers and maps HTTP errors via ApiClientError', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/api/health') {
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 });
      }
      if (url === '/api/jobs/analyze') {
        return new Response(
          JSON.stringify({ error: 'VALIDATION_ERROR', message: 'JD too short' }),
          {
            status: 400,
          },
        );
      }
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer tok-123');
      return new Response(JSON.stringify({ ok: true, endpoint: url }), { status: 200 });
    });

    const getToken = async () => 'tok-123';
    await expect(fetchSystemHealth()).resolves.toMatchObject({ status: 'ok' });
    await analyzeStudentProfile(BASE_PROFILE, getToken);
    await generateAdaptiveRoadmap({ profile: BASE_PROFILE, horizonDays: 90 }, getToken);
    await recalculateAdaptiveRoadmap(
      {
        profile: BASE_PROFILE,
        existingRoadmap: BASE_ROADMAP,
        trigger: 'availability_change',
        changeReason: 'test',
        useVerificationAgent: false,
      },
      getToken,
    );
    await recommendProjects({ profile: BASE_PROFILE, missingSkills: ['Docker'] }, getToken);
    await adviseStudentAgent(
      { profile: BASE_PROFILE, roadmap: BASE_ROADMAP, useVerificationAgent: false },
      getToken,
    );
    await fetchLiveCareerTrends({ targetCareer: 'Backend', branch: 'CSE' }, getToken);
    await analyzeGitHubPortfolio(
      { username: 'octocat', targetCareer: 'Backend', missingSkills: [] },
      getToken,
    );
    await fetchLearnPractice(
      { skill: 'SQL', targetCareer: 'Backend', level: 'beginner' },
      getToken,
    );
    await fetchLearnResources({ skill: 'SQL', targetCareer: 'Backend' }, getToken);
    await discoverOpportunities(
      { category: 'hackathon', targetCareer: 'Backend', branch: 'CSE' },
      getToken,
    );
    await analyzeResumeIdentity(
      {
        resumeText: 'A'.repeat(65),
        targetCareer: 'Backend',
        currentSkills: ['SQL'],
        missingSkills: ['Docker'],
      },
      getToken,
    );
    await generateInterviewQuestions(
      { targetCareer: 'Backend', missingSkills: ['Docker'] },
      getToken,
    );
    await evaluateInterviewAnswer(
      {
        targetCareer: 'Backend',
        question: 'Explain Raft consensus.',
        studentAnswer: 'A'.repeat(25),
      },
      getToken,
    );

    await expect(
      analyzeJobDescription(
        {
          roleTitle: 'Intern',
          companyOrOrg: 'Acme',
          jobDescription: 'A'.repeat(55),
          profile: BASE_PROFILE,
        },
        getToken,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR', message: 'JD too short' });

    const errInstance = new ApiClientError(502, 'E', 'msg');
    expect(errInstance.status).toBe(502);
    expect(fetchSpy).toHaveBeenCalledTimes(15);
  });

  it('persists profile, transaction-merged roadmap, projects, agent, github, and extended slices cleanly', async () => {
    // 1. Permission-denied aptitude fallback writes legacy profile without failing
    const permErr = Object.assign(new Error('Missing or insufficient permissions'), {
      code: 'permission-denied',
    });
    failNextSetDocError = permErr;
    await saveStudentProfile('u-cloud', 'firebase', BASE_PROFILE);
    expect(firestoreStore.has('users/u-cloud/profile/current')).toBe(true);

    // 2. Concurrent remote completed milestone survives local incomplete save via runTransaction
    const firstNode = BASE_ROADMAP.nodes[0];
    if (!firstNode) throw new Error('Expected BASE_ROADMAP to contain at least one node');
    firestoreStore.set('users/u-cloud/roadmap/active', {
      ...BASE_ROADMAP,
      updatedAt: '2026-12-03T12:05:00.000Z',
      nodes: [
        {
          ...firstNode,
          status: 'completed',
          completedAt: '2026-12-03T12:05:00.000Z',
          dailyMissionSteps: [{ id: 's1', label: 'Create composite index', done: true }],
        },
      ],
    });
    const merged = await saveActiveRoadmap(
      'u-cloud',
      'firebase',
      BASE_ROADMAP,
      '2026-12-03T11:59:00.000Z',
    );
    expect(merged.nodes[0]?.status).toBe('completed');
    expect(merged.nodes[0]?.dailyMissionSteps[0]?.done).toBe(true);

    // 3. Persist projects, agent, github, and extended collections
    await saveProjects('u-cloud', 'firebase', []);
    await saveAgentAdvice('u-cloud', 'firebase', {
      id: 'adv-1',
      generatedAt: '2026-12-03T12:00:00.000Z',
      weeklyFocusSummary: 'Focus on backend APIs and SQL tests this week.',
      topActions: [
        { title: 'Add tests', whyNow: 'Ensure reliability', estimatedMinutes: 45 },
        { title: 'Deploy build', whyNow: 'Verify live app', estimatedMinutes: 45 },
      ],
      proposedChanges: [],
      metrics: {
        provider: 'gemini',
        model: 'm',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    });
    await saveGitHubAnalysis('u-cloud', 'firebase', {
      username: 'octocat',
      profileUrl: 'https://github.com/octocat',
      analyzedAt: '2026-12-03T12:00:00.000Z',
      publicRepoCount: 2,
      topLanguages: [{ language: 'TypeScript', count: 2 }],
      documentationScore: 100,
      observedRepos: [],
      roadmapConnections: [],
      portfolioGaps: [],
      disclaimer: 'Observed public GitHub metadata is portfolio evidence only.',
    });
    await saveLearnState('u-cloud', 'firebase', {
      quizAttempts: [],
      weakSkills: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    });
    await saveOpportunitiesState('u-cloud', 'firebase', {
      items: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    });
    await saveIdentityState('u-cloud', 'firebase', {
      interviewQuestions: [],
      interviewFeedbacks: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    });
    await saveJobsState('u-cloud', 'firebase', {
      applications: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    });

    const loaded = await loadUserWorkspace('u-cloud', 'firebase');
    expect(loaded.failedSlices).toEqual([]);
    expect(loaded.state.profile?.fullName).toBe('Meera Iyer');
    expect(loaded.state.roadmap?.nodes[0]?.status).toBe('completed');
    expect(loaded.state.githubAnalysis?.username).toBe('octocat');
    expect(loaded.state.agentAdvice?.id).toBe('adv-1');
  });

  it('SYNC-01: preserves offline pending profile & roadmap progress even when remote updatedAt is newer', async () => {
    window.localStorage.clear();
    firestoreStore.clear();

    const firstNode = BASE_ROADMAP.nodes[0];
    if (!firstNode) throw new Error('Expected BASE_ROADMAP to contain at least one node');

    const olderOfflineProfile: StudentProfile = {
      ...BASE_PROFILE,
      fullName: 'Meera Offline Draft',
      currentSkills: [{ name: 'Docker', level: 'intermediate' }],
      updatedAt: '2026-12-03T10:00:00.000Z',
    };
    const newerRemoteProfile: StudentProfile = {
      ...BASE_PROFILE,
      fullName: 'Meera Remote',
      currentSkills: [{ name: 'SQL', level: 'advanced' }],
      updatedAt: '2026-12-03T14:00:00.000Z',
    };
    const olderOfflineRoadmap: AdaptiveRoadmap = {
      ...BASE_ROADMAP,
      updatedAt: '2026-12-03T10:00:00.000Z',
      nodes: [
        {
          ...firstNode,
          status: 'completed',
          completedAt: '2026-12-03T10:00:00.000Z',
          dailyMissionSteps: [{ id: 's1', label: 'Create composite index', done: true }],
        },
      ],
    };
    const newerRemoteRoadmap: AdaptiveRoadmap = {
      ...BASE_ROADMAP,
      weeklyHoursBudget: 18,
      updatedAt: '2026-12-03T14:00:00.000Z',
      nodes: [
        {
          ...firstNode,
          status: 'in_progress',
          dailyMissionSteps: [{ id: 's1', label: 'Create composite index', done: false }],
        },
      ],
    };

    window.localStorage.setItem('nexus_v1:u-sync01:profile', JSON.stringify(olderOfflineProfile));
    window.localStorage.setItem('nexus_v1:u-sync01:roadmap', JSON.stringify(olderOfflineRoadmap));
    window.localStorage.setItem(
      'nexus_v1:u-sync01:pending_sync',
      JSON.stringify(['profile', 'roadmap']),
    );
    firestoreStore.set('users/u-sync01/profile/current', newerRemoteProfile);
    firestoreStore.set('users/u-sync01/roadmap/active', newerRemoteRoadmap);

    const loaded = await loadUserWorkspace('u-sync01', 'firebase');
    expect(loaded.pendingSyncSlices).toEqual(['profile', 'roadmap']);
    expect(loaded.conflictSlices).toEqual(['profile', 'roadmap']);

    const mergedSkillNames = loaded.state.profile?.currentSkills.map((s) => s.name) ?? [];
    expect(mergedSkillNames).toContain('Docker');
    expect(mergedSkillNames).toContain('SQL');
    expect(loaded.state.roadmap?.weeklyHoursBudget).toBe(18);
    expect(loaded.state.roadmap?.nodes[0]?.status).toBe('completed');
    expect(loaded.state.roadmap?.nodes[0]?.dailyMissionSteps[0]?.done).toBe(true);
  });
});
