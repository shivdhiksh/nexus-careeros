// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdaptiveRoadmap, StudentProfile } from '@nexus/shared';
import { buildDeterministicStarterRoadmap } from '../utils/starterRoadmap';
import {
  applyAgentProposalToRoadmap,
  applyScenarioToProfile,
  buildAgentCrossOsContext,
  toProfileInput,
  updateRoadmapNodeStatus,
  withTargetCompletionDate,
} from '../utils/roadmapState';

const BASE_PROFILE: StudentProfile = {
  uid: 'uid-state-1',
  fullName: 'Aarav Mehta',
  institution: 'IIIT Hyderabad',
  branch: 'CSE',
  yearOfStudy: 3,
  cgpa: 8.9,
  currentSkills: [{ name: 'SQL', level: 'intermediate' }],
  interests: ['Backend'],
  targetCareer: 'Backend Engineer',
  secondaryGoals: ['Open Source'],
  weeklyHoursAvailable: 14,
  targetCompletionDate: '2026-08-01',
  constraints: ['Semester exams'],
  githubUsername: 'aarav-dev',
  aptitudeProfile: {
    systemsThinking: 4,
    analyticalModeling: 4,
    productDesign: 3,
    infrastructureSecurity: 4,
    preferredWorkStyle: 'architect',
  },
  careerRecommendations: [],
  requiredSkillsForTarget: [{ name: 'SQL', level: 'intermediate' }],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const BASE_ROADMAP: AdaptiveRoadmap = {
  id: 'rm-state-1',
  targetCareer: 'Backend Engineer',
  horizonDays: 90,
  weeklyHoursBudget: 14,
  nodes: [
    {
      id: 'n1',
      title: 'SQL Basics',
      description: 'Relational queries and indexing.',
      horizon: '30_day',
      weekNumber: 1,
      category: 'fundamentals',
      skillsTargeted: ['SQL'],
      estimatedHours: 6,
      dependencies: [],
      status: 'available',
      dailyMissionSteps: [{ id: 's1', label: 'Write JOIN queries', done: false }],
    },
    {
      id: 'n2',
      title: 'REST APIs',
      description: 'Express TypeScript APIs.',
      horizon: '30_day',
      weekNumber: 2,
      category: 'core_skill',
      skillsTargeted: ['Node.js'],
      estimatedHours: 8,
      dependencies: [],
      status: 'available',
      dailyMissionSteps: [{ id: 's2', label: 'Build rate limiter', done: false }],
    },
  ],
  adaptationHistory: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

beforeEach(() => {
  window.sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('Client Starter Roadmap & Extended State Transitions', () => {
  it('re-exports deterministic starter roadmap builder cleanly', () => {
    const rm = buildDeterministicStarterRoadmap(BASE_PROFILE, 90);
    expect(rm.targetCareer).toBe('Backend Engineer');
    expect(rm.nodes.length).toBeGreaterThan(0);
  });

  it('serializes full StudentProfile inputs, replaces/adjusts nodes cleanly, and sets dates', () => {
    const serialized = toProfileInput(BASE_PROFILE);
    expect(serialized.institution).toBe('IIIT Hyderabad');
    expect(serialized.cgpa).toBe(8.9);
    expect(serialized.githubUsername).toBe('aarav-dev');
    expect(serialized.aptitudeProfile?.preferredWorkStyle).toBe('architect');

    const replacedWithPatch = applyAgentProposalToRoadmap({
      roadmap: BASE_ROADMAP,
      targetCareer: 'Backend Engineer',
      changeId: 'chg-replace-patch',
      targetChange: {
        id: 'chg-replace-patch',
        action: 'replace_node',
        targetNodeId: 'n1',
        rationale: 'Upgrade to query tuning lab',
        proposedHours: 9,
        proposedWeek: 2,
        proposedNode: { title: 'PostgreSQL Query Tuning' },
        status: 'pending',
      },
    });
    expect(replacedWithPatch.nodes.find((n) => n.id === 'n1')?.title).toBe(
      'PostgreSQL Query Tuning',
    );

    const replacedNoPatch = applyAgentProposalToRoadmap({
      roadmap: BASE_ROADMAP,
      targetCareer: 'Backend Engineer',
      changeId: 'chg-replace-plain',
      targetChange: {
        id: 'chg-replace-plain',
        action: 'replace_node',
        targetNodeId: 'n2',
        rationale: 'Focus on security middleware',
        proposedHours: 10,
        status: 'pending',
      },
    });
    expect(replacedNoPatch.nodes.find((n) => n.id === 'n2')?.description).toBe(
      'Focus on security middleware',
    );

    const completedFirst = updateRoadmapNodeStatus(BASE_ROADMAP, 'n1', 'completed');
    const adjusted = applyAgentProposalToRoadmap({
      roadmap: completedFirst,
      targetCareer: 'Backend Engineer',
      changeId: 'chg-adjust',
      targetChange: {
        id: 'chg-adjust',
        action: 'adjust_hours',
        targetNodeId: 'n2',
        rationale: 'Trim lab scope during exams',
        proposedHours: 5,
        proposedWeek: 3,
        proposedNode: { title: 'Lean REST APIs' },
        status: 'pending',
      },
    });
    expect(adjusted.nodes.find((n) => n.id === 'n2')?.estimatedHours).toBe(5);
    expect(adjusted.nodes.find((n) => n.id === 'n1')?.status).toBe('completed');

    const withDate = withTargetCompletionDate(BASE_ROADMAP, '2026-10-15');
    expect(withDate.targetCompletionDate).toBe('2026-10-15');

    const sameCareerScenario = applyScenarioToProfile(BASE_PROFILE, {
      weeklyHoursAvailable: 12,
      targetCareer: 'Backend Engineer',
      targetCompletionDate: '2026-09-01',
      currentSkills: BASE_PROFILE.currentSkills,
      constraints: [],
    });
    expect(sameCareerScenario.requiredSkillsForTarget).toHaveLength(1);
    expect(sameCareerScenario.targetCompletionDate).toBe('2026-09-01');
  });

  it('builds rich cross-OS context across Projects, GitHub, Radar, Identity, and Jobs', () => {
    const ctx = buildAgentCrossOsContext({
      projects: [
        {
          id: 'p1',
          title: 'Distributed Cache',
          difficulty: 'intermediate',
          estimatedWeeks: 3,
          problemStatement: 'Design an LRU cache.',
          targetSkillsAddressed: ['Caching'],
          techStack: ['TypeScript'],
          githubGuidance: {
            repoStructure: ['src/cache.ts'],
            readmeChecklist: ['Benchmarks'],
            deploymentTarget: 'Render',
          },
          milestones: [
            { id: 'm1', title: 'Core engine', deliverable: 'LRU cache engine', completed: true },
          ],
        },
      ],
      githubAnalysis: {
        username: 'aarav-dev',
        profileUrl: 'https://github.com/aarav-dev',
        analyzedAt: '2026-12-01T00:00:00.000Z',
        publicRepoCount: 3,
        observedRepos: [],
        topLanguages: [{ language: 'TypeScript', count: 3 }],
        documentationScore: 60,
        roadmapConnections: [],
        portfolioGaps: ['Low docs'],
        disclaimer: 'Portfolio evidence only.',
      },
      learnState: {
        quizAttempts: [],
        weakSkills: ['Docker'],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      opportunitiesState: {
        items: [
          {
            id: 'op1',
            title: 'GSoC 2026',
            category: 'open_source',
            url: 'https://cncf.io',
            eligibility: 'Undergrads',
            status: 'saved',
            retrievedAt: '2026-12-01T00:00:00.000Z',
            isGrounded: false,
          },
        ],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      identityState: {
        resumeAnalysis: {
          heuristicCompatibilityScore: 76,
          heuristicDisclaimer: 'Heuristic feedback.',
          strengths: ['Strong SQL modeling'],
          skillAndExperienceGaps: ['Kubernetes'],
          roleSpecificImprovements: ['Add SLA metrics'],
          portfolioSuggestions: ['Document benchmarks'],
          linkedinGuidance: {
            headlineSuggestion: 'Backend Engineer',
            aboutSummaryChecklist: ['Highlight TS/SQL'],
          },
          analyzedAt: '2026-12-01T00:00:00.000Z',
          metrics: {
            provider: 'gemini',
            model: 'gemini-test',
            latencyMs: 10,
            cacheHit: false,
            fallbackUsed: false,
          },
        },
        interviewQuestions: [],
        interviewFeedbacks: [],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      jobsState: {
        applications: [
          {
            id: 'app1',
            roleTitle: 'Backend Intern',
            companyOrOrg: 'Acme',
            status: 'interviewing',
            missingSkills: [],
            prepPlan: ['Review distributed locks'],
            notes: 'Screening next week',
            heuristicMatchScore: 79,
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
          {
            id: 'app2',
            roleTitle: 'SWE Intern',
            companyOrOrg: 'OldCo',
            status: 'rejected',
            missingSkills: [],
            prepPlan: [],
            notes: '',
            heuristicMatchScore: 60,
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    });

    expect(ctx.projectsSummary?.topLanguages).toEqual(['TypeScript']);
    expect(ctx.opportunitiesSummary?.savedCount).toBe(1);
    expect(ctx.identitySummary?.topGap).toBe('Kubernetes');
    expect(ctx.applicationsSummary?.total).toBe(2);
    expect(ctx.applicationsSummary?.interviewingCount).toBe(1);
  });
});

describe('Firebase Client Session Initialization & Fallbacks', () => {
  it('creates and reuses sessionStorage local-session identity when unconfigured', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', '');

    const { getFirebaseClients, initializeAnonymousSession, isFirebaseClientConfigured } =
      await import('../lib/firebase');
    expect(isFirebaseClientConfigured).toBe(false);
    expect(await getFirebaseClients()).toBeNull();

    const first = await initializeAnonymousSession();
    const second = await initializeAnonymousSession();
    expect(first.mode).toBe('local-session');
    expect(first.uid).toMatch(/^local-/);
    expect(second.uid).toBe(first.uid);
    expect(await first.getIdToken()).toBeNull();
  });

  it('initializes Firebase emulator clients, handles existing currentUser, and recovers signInAnonymously failures', async () => {
    vi.stubEnv('VITE_USE_FIREBASE_EMULATOR', 'true');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'demo-nexus-test');
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');

    const mockAuth: {
      currentUser: {
        uid: string;
        isAnonymous: boolean;
        getIdToken: () => Promise<string>;
      } | null;
      authStateReady: ReturnType<typeof vi.fn>;
    } = {
      currentUser: {
        uid: 'fb-existing-1',
        isAnonymous: true,
        getIdToken: async () => 'jwt-existing',
      },
      authStateReady: vi.fn(async () => undefined),
    };
    const mockDb = { type: 'firestore-lite' };
    const connectAuthEmulator = vi.fn();
    const connectFirestoreEmulator = vi.fn();
    const signInAnonymously = vi.fn(async () => ({ user: mockAuth.currentUser }));
    let authStateCb: ((u: unknown) => void) | undefined;
    const onAuthStateChanged = vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
      authStateCb = cb;
      return vi.fn();
    });

    vi.doMock('firebase/app', () => ({
      getApps: () => [],
      initializeApp: vi.fn(() => ({ name: 'mock-app' })),
    }));
    vi.doMock('firebase/auth', () => ({
      connectAuthEmulator,
      getAuth: vi.fn(() => mockAuth),
      onAuthStateChanged,
      signInAnonymously,
    }));
    vi.doMock('firebase/firestore/lite', () => ({
      connectFirestoreEmulator,
      getFirestore: vi.fn(() => mockDb),
    }));

    const { getFirebaseClients, initializeAnonymousSession, isFirebaseClientConfigured } =
      await import('../lib/firebase');
    expect(isFirebaseClientConfigured).toBe(true);

    const clients1 = await getFirebaseClients();
    const clients2 = await getFirebaseClients();
    expect(clients1).toBeTruthy();
    expect(clients2?.app).toBe(clients1?.app);
    expect(connectAuthEmulator).toHaveBeenCalledTimes(1);
    expect(connectFirestoreEmulator).toHaveBeenCalledTimes(1);

    const existingIdentity = await initializeAnonymousSession();
    expect(existingIdentity.mode).toBe('firebase');
    expect(existingIdentity.uid).toBe('fb-existing-1');
    expect(await existingIdentity.getIdToken()).toBe('jwt-existing');

    // Now test fresh anonymous sign-in when currentUser is initially null
    mockAuth.currentUser = null;
    signInAnonymously.mockImplementationOnce(async () => {
      authStateCb?.({
        uid: 'fb-anon-new',
        isAnonymous: true,
        getIdToken: async () => 'jwt-anon-new',
      });
      return { user: null };
    });
    const freshIdentity = await initializeAnonymousSession();
    expect(freshIdentity.uid).toBe('fb-anon-new');
    expect(await freshIdentity.getIdToken()).toBe('jwt-anon-new');

    // Verify rejection path when signInAnonymously fails
    signInAnonymously.mockRejectedValueOnce(new Error('network blocked'));
    await expect(initializeAnonymousSession()).rejects.toThrow('network blocked');
  });
});
