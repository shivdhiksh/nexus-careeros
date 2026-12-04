// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdaptiveRoadmap,
  AgentAdviceSession,
  CareerRecommendation,
  GitHubPortfolioAnalysis,
  ProjectBlueprint,
  StudentProfile,
  StudentProfileInput,
} from '@nexus/shared';
import type * as ApiModule from '../lib/api';
import type * as StorageModule from '../lib/storage';
import { buildDeterministicStarterRoadmap } from '../utils/starterRoadmap';

const BASE_PROFILE_INPUT: StudentProfileInput = {
  fullName: 'Arjun Mehta',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [{ name: 'SQL', level: 'intermediate' }],
  interests: ['Distributed Systems'],
  targetCareer: 'Backend & Distributed Systems Engineer',
  secondaryGoals: ['Open Source'],
  weeklyHoursAvailable: 14,
  constraints: ['Semester labs'],
};

const BASE_RECOMMENDATION: CareerRecommendation = {
  role: 'Site Reliability Engineer',
  fitScore: 86,
  rationale: 'Strong fit for distributed systems and observability.',
  missingCoreSkills: ['Docker', 'Kubernetes'],
  timelineEstimateWeeks: 16,
  strengthsMatched: ['Solid SQL foundation', 'Systems thinking'],
  alternativePathways: ['Platform Engineer'],
};

const BASE_PROFILE: StudentProfile = {
  ...BASE_PROFILE_INPUT,
  uid: 'uid-flow-1',
  careerRecommendations: [BASE_RECOMMENDATION],
  requiredSkillsForTarget: [
    { name: 'SQL & Database Design', level: 'intermediate' },
    { name: 'Caching', level: 'intermediate' },
    { name: 'Docker', level: 'beginner' },
  ],
  updatedAt: '2026-12-03T12:00:00.000Z',
};

const BASE_ROADMAP: AdaptiveRoadmap = buildDeterministicStarterRoadmap(BASE_PROFILE, 90);
const FIRST_NODE = BASE_ROADMAP.nodes[0];
const FIRST_STEP = FIRST_NODE?.dailyMissionSteps[0];

const SAMPLE_PROJECT: ProjectBlueprint = {
  id: 'proj-flow-1',
  title: 'Distributed Rate Limiter',
  problemStatement: 'Prevent burst overload across multi-node APIs.',
  targetSkillsAddressed: ['Caching'],
  techStack: ['Node.js', 'Redis'],
  difficulty: 'intermediate',
  estimatedWeeks: 3,
  milestones: [
    { id: 'pm-1', title: 'Core', deliverable: 'Redis script', completed: false },
    { id: 'pm-2', title: 'Bench', deliverable: 'Load report', completed: false },
  ],
  githubGuidance: {
    repoStructure: ['src/', 'tests/'],
    readmeChecklist: ['Latency table', 'Setup guide'],
    deploymentTarget: 'Docker',
  },
};

const SAMPLE_ADVICE: AgentAdviceSession = {
  id: 'adv-flow-1',
  generatedAt: '2026-12-03T12:00:00.000Z',
  weeklyFocusSummary: 'Complete Caching milestone before Docker containerization.',
  topActions: [
    { title: 'Finish step', whyNow: 'Unlocks next week', estimatedMinutes: 45 },
    { title: 'Benchmark p95', whyNow: 'Demonstrates engineering rigor', estimatedMinutes: 45 },
  ],
  proposedChanges: [
    {
      id: 'patch-flow-1',
      action: 'adjust_hours',
      targetNodeId: FIRST_NODE?.id ?? 'starter-node-1',
      rationale: 'Keep weekly pacing within semester lab cap.',
      proposedHours: 7,
      status: 'pending',
    },
  ],
  metrics: { provider: 'gemini', model: 'm', latencyMs: 12, cacheHit: false, fallbackUsed: false },
};

const mockState = vi.hoisted(() => ({
  sessionMode: 'firebase',
  failedSlices: [] as string[],
  pendingSyncSlices: [] as string[],
  conflictSlices: [] as string[],
  throwOnGenerateRoadmap: false,
  throwCloudPendingOnProfileSave: false,
  remoteProfile: null as StudentProfile | null,
  remoteRoadmap: null as AdaptiveRoadmap | null,
}));

vi.mock('../lib/firebase', () => ({
  initializeAnonymousSession: vi.fn(async () => ({
    uid: 'uid-flow-1',
    mode: mockState.sessionMode,
    getIdToken: async () => (mockState.sessionMode === 'firebase' ? 'tok-flow' : null),
  })),
  isFirebaseClientConfigured: true,
}));

vi.mock('../lib/storage', async () => {
  const actual = await vi.importActual<typeof StorageModule>('../lib/storage');
  return {
    ...actual,
    clearProfileDraft: vi.fn(),
    readLocalSlice: vi.fn((_uid: string, slice: string) => {
      if (slice === 'profile') return BASE_PROFILE;
      if (slice === 'roadmap') return BASE_ROADMAP;
      return null;
    }),
    loadUserWorkspace: vi.fn(async () => ({
      state: {
        profile: mockState.remoteProfile,
        roadmap: mockState.remoteRoadmap,
        projects: [SAMPLE_PROJECT],
        agentAdvice: SAMPLE_ADVICE,
        githubAnalysis: null,
        learnState: { quizAttempts: [], weakSkills: [], updatedAt: '2026-12-03T12:00:00.000Z' },
        opportunitiesState: { items: [], updatedAt: '2026-12-03T12:00:00.000Z' },
        identityState: {
          interviewQuestions: [],
          interviewFeedbacks: [],
          updatedAt: '2026-12-03T12:00:00.000Z',
        },
        jobsState: { applications: [], updatedAt: '2026-12-03T12:00:00.000Z' },
      },
      failedSlices: [...mockState.failedSlices],
      corruptedSlices: [],
      pendingSyncSlices: [...mockState.pendingSyncSlices],
      conflictSlices: [...mockState.conflictSlices],
    })),
    saveStudentProfile: vi.fn(async (_uid: string, _mode: string, prof: StudentProfile) => {
      if (mockState.throwCloudPendingOnProfileSave) {
        throw new actual.CloudSyncPendingError('profile', 'Simulated offline save');
      }
      mockState.remoteProfile = prof;
      mockState.pendingSyncSlices = mockState.pendingSyncSlices.filter((s) => s !== 'profile');
      mockState.conflictSlices = mockState.conflictSlices.filter((s) => s !== 'profile');
    }),
    saveActiveRoadmap: vi.fn(async (_uid: string, _mode: string, rm: AdaptiveRoadmap) => {
      mockState.remoteRoadmap = rm;
      mockState.pendingSyncSlices = mockState.pendingSyncSlices.filter((s) => s !== 'roadmap');
      mockState.conflictSlices = mockState.conflictSlices.filter((s) => s !== 'roadmap');
      return rm;
    }),
    saveProjects: vi.fn(async () => undefined),
    saveAgentAdvice: vi.fn(async () => undefined),
    saveGitHubAnalysis: vi.fn(async () => undefined),
    saveLearnState: vi.fn(async () => undefined),
    saveOpportunitiesState: vi.fn(async () => undefined),
    saveIdentityState: vi.fn(async () => undefined),
    saveJobsState: vi.fn(async () => undefined),
  };
});

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof ApiModule>('../lib/api');
  return {
    ...actual,
    fetchSystemHealth: vi.fn(async () => ({
      status: 'ok',
      service: 'nexus-api',
      environment: 'test',
      uptimeSeconds: 120,
      integrations: {
        geminiConfigured: true,
        geminiModel: 'gemini-2.5-flash',
        nemotronConfigured: true,
        nemotronModel: 'nemotron-ultra',
        firebaseAdminConfigured: true,
        githubTokenConfigured: true,
      },
    })),
    analyzeStudentProfile: vi.fn(async () => ({
      careerRecommendations: [BASE_RECOMMENDATION],
      requiredSkillsForTarget: BASE_PROFILE.requiredSkillsForTarget,
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 12,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    generateAdaptiveRoadmap: vi.fn(async () => {
      if (mockState.throwOnGenerateRoadmap) {
        throw new Error('Upstream quota temporarily exhausted.');
      }
      return {
        roadmap: BASE_ROADMAP,
        graphStats: {
          totalEstimatedHours: 24,
          estimatedCompletionWeeks: 2,
          removedCycles: 0,
          prunedDependencies: 0,
        },
        metrics: {
          provider: 'gemini' as const,
          model: 'g',
          latencyMs: 15,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }),
    recalculateAdaptiveRoadmap: vi.fn(async () => ({
      roadmap: {
        ...BASE_ROADMAP,
        weeklyHoursBudget: 10,
        horizonDays: 90 as const,
        updatedAt: '2026-12-03T12:15:00.000Z',
      },
      adaptationRecord: {
        timestamp: '2026-12-03T12:15:00.000Z',
        trigger: 'availability_change' as const,
        reason: 'Labs exam prep',
        previousWeeklyHours: 14,
        newWeeklyHours: 10,
        preservedCompletedCount: 0,
        addedNodeTitles: [],
        modifiedNodeTitles: [],
        removedNodeTitles: [],
      },
      verificationNotes: 'Nemotron verified realistic weekly pacing.',
      metrics: {
        provider: 'nvidia-nemotron' as const,
        model: 'n',
        latencyMs: 25,
        cacheHit: false,
        fallbackUsed: true,
      },
    })),
    recommendProjects: vi.fn(async () => ({
      projects: [SAMPLE_PROJECT],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    adviseStudentAgent: vi.fn(async () => ({
      session: SAMPLE_ADVICE,
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    fetchLiveCareerTrends: vi.fn(async () => ({
      targetCareer: 'Backend & Distributed Systems Engineer',
      retrievedAt: '2026-12-03T12:00:00.000Z',
      groundingAvailable: true,
      summary: 'High demand for distributed caching and TypeScript.',
      trends: [
        {
          topic: 'OpenTelemetry adoption',
          relevanceNote: 'Tracing standard across cloud services.',
          recommendedAction: 'Instrument microservice endpoints with OpenTelemetry.',
        },
      ],
      sources: [{ title: 'Cloud Native', url: 'https://cncf.io' }],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    analyzeGitHubPortfolio: vi.fn(async (): Promise<GitHubPortfolioAnalysis> => ({
      username: 'octocat',
      profileUrl: 'https://github.com/octocat',
      analyzedAt: '2026-12-03T12:00:00.000Z',
      publicRepoCount: 3,
      topLanguages: [{ language: 'TypeScript', count: 3 }],
      documentationScore: 90,
      observedRepos: [
        {
          name: 'api-gateway',
          url: 'https://github.com/octocat/api-gateway',
          description: 'Gateway',
          primaryLanguage: 'TypeScript',
          stars: 4,
          hasDescription: true,
          topics: ['typescript'],
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      roadmapConnections: ['TypeScript backed by api-gateway'],
      portfolioGaps: ['Add docker compose bench'],
      disclaimer: 'Observed public GitHub metadata is portfolio evidence only.',
    })),
    fetchLearnPractice: vi.fn(async () => ({
      skill: 'Caching',
      revisionTip: 'Compare write-through vs cache-aside eviction tradeoffs.',
      questions: [
        {
          id: 'lq-1',
          question: 'Which policy evicts least recently used entries?',
          options: ['LRU', 'FIFO', 'Random', 'LFU'],
          correctIndex: 0,
          explanation: 'LRU tracks recency of access across cache hits.',
        },
        {
          id: 'lq-2',
          question: 'What prevents thundering herd on hot key expiry?',
          options: ['Request coalescing', 'Disable TLS', 'Drop indexes', 'Poll loop'],
          correctIndex: 0,
          explanation: 'Single-flight coalescing avoids stampedes.',
        },
        {
          id: 'lq-3',
          question: 'What TTL pattern spreads expirations out?',
          options: ['Jittered TTL', 'Zero TTL', 'Infinite TTL', 'Negative TTL'],
          correctIndex: 0,
          explanation: 'Jitter spreads expiry spikes evenly.',
        },
      ],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    fetchLearnResources: vi.fn(async () => ({
      skill: 'Caching',
      guidanceSummary: 'Start with official Redis eviction & TTL patterns.',
      groundingAvailable: true,
      sources: [{ title: 'Redis Docs', url: 'https://redis.io/docs' }],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    discoverOpportunities: vi.fn(async () => ({
      category: 'hackathon' as const,
      summary: 'Active systems and cloud engineering hackathons.',
      groundingAvailable: true,
      retrievedAt: '2026-12-03T12:00:00.000Z',
      leads: [
        {
          title: 'Global Distributed Systems Hackathon',
          url: 'https://opensource.org/events',
          eligibilityNote: 'Open to undergraduate engineering students globally.',
          retrievedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    analyzeResumeIdentity: vi.fn(async () => ({
      heuristicCompatibilityScore: 81,
      heuristicDisclaimer: 'Heuristic compatibility indicator only.',
      strengths: ['Quantified latency drop'],
      skillAndExperienceGaps: ['Add Docker containerization project'],
      roleSpecificImprovements: [
        'Quantify p95 latency reduction on API gateway project.',
        'Include reproducible load test benchmark commands.',
      ],
      portfolioSuggestions: ['Publish Redis benchmark repo'],
      linkedinGuidance: {
        headlineSuggestion: 'CSE Undergrad | Backend & Distributed Systems',
        aboutSummaryChecklist: ['State target engineering focus', 'Link flagship benchmark repo'],
      },
      analyzedAt: '2026-12-03T12:00:00.000Z',
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    generateInterviewQuestions: vi.fn(async () => ({
      questions: [
        {
          id: 'iq-1',
          type: 'technical' as const,
          question: 'Explain cache stampede mitigation.',
          focusSkill: 'Caching',
        },
        {
          id: 'iq-2',
          type: 'system_design' as const,
          question: 'Design a rate limiter.',
          focusSkill: 'Distributed Systems',
        },
        {
          id: 'iq-3',
          type: 'behavioral' as const,
          question: 'Describe handling an outage.',
          focusSkill: 'Reliability',
        },
      ],
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
    evaluateInterviewAnswer: vi.fn(async () => ({
      feedback: {
        id: 'fb-1',
        question: 'Explain caching',
        heuristicClarityScore: 84,
        strengths: ['Clear locking explanation'],
        improvements: ['Mention jittered TTL'],
        modelOutline: 'Problem -> Request coalescing -> Jittered TTL -> Monitoring.',
        evaluatedAt: '2026-12-03T12:00:00.000Z',
        metrics: {
          provider: 'gemini' as const,
          model: 'g',
          latencyMs: 10,
          cacheHit: false,
          fallbackUsed: false,
        },
      },
    })),
    analyzeJobDescription: vi.fn(async () => ({
      roleTitle: 'Backend Intern',
      companyOrOrg: 'Acme Systems',
      heuristicMatchScore: 76,
      heuristicDisclaimer: 'Heuristic keyword fit only.',
      extractedRequiredSkills: ['SQL', 'Docker', 'Caching'],
      matchedSkills: ['SQL'],
      missingSkills: ['Docker', 'Caching'],
      eligibilityAssessment: 'Aligned with junior year backend coursework.',
      preparationPlan: ['Build Redis cache demo', 'Add Docker compose setup'],
      interviewPrepFocus: ['SQL indexing', 'Rate limiting'],
      analyzedAt: '2026-12-03T12:00:00.000Z',
      metrics: {
        provider: 'gemini' as const,
        model: 'g',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    })),
  };
});

import { App } from '../App';
import { useCareerOsHandlers } from '../hooks/useCareerOsHandlers';
import { useWorkspaceSession } from '../hooks/useWorkspaceSession';

describe('App, Hooks & End-to-End Handler Flows', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((q: string) => ({
        matches: true,
        media: q,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
    });

    mockState.sessionMode = 'firebase';
    mockState.failedSlices = [];
    mockState.pendingSyncSlices = [];
    mockState.throwOnGenerateRoadmap = false;
    mockState.throwCloudPendingOnProfileSave = false;
    mockState.remoteProfile = BASE_PROFILE;
    mockState.remoteRoadmap = BASE_ROADMAP;
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders <App /> across all 10 CareerOS navigation modules cleanly', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Open Interactive Skill Tree/i)).toBeInTheDocument();
    });

    const navLabels = [
      /AI Discovery/i,
      /Career Roadmap/i,
      /Learn & Upskill/i,
      /Build & Showcase/i,
      /Career Digital Twin/i,
      /Opportunity Radar/i,
      /Identity & Interview/i,
      /Internships & Jobs/i,
      /AI Career Agent/i,
      /Command Center/i,
    ];
    for (const label of navLabels) {
      fireEvent.click(screen.getByRole('button', { name: label }));
    }
    expect(screen.getByText(/Open Interactive Skill Tree/i)).toBeInTheDocument();
  });

  it('handles degraded/pending slices and exercises every CareerOS mutation handler', async () => {
    mockState.failedSlices = ['identity'];
    mockState.pendingSyncSlices = ['profile'];
    const setActiveTab = vi.fn();

    const { result } = renderHook(() => {
      const ws = useWorkspaceSession();
      const handlers = useCareerOsHandlers(ws, setActiveTab);
      return { ws, handlers };
    });

    await waitFor(() => expect(result.current.ws.isInitializing).toBe(false));
    expect(result.current.ws.blockedSlices).toEqual(['identity']);

    mockState.failedSlices = [];
    mockState.pendingSyncSlices = [];
    mockState.conflictSlices = [];
    await act(async () => {
      await result.current.handlers.handleRetryCloudSync();
    });
    expect(result.current.ws.blockedSlices).toEqual([]);
    expect(result.current.ws.statusNotice).toMatch(/synchronized cleanly/i);

    // SYNC-01: Retry sync still pushes local pending edits even when remote updatedAt is newer
    mockState.pendingSyncSlices = ['profile', 'roadmap'];
    mockState.conflictSlices = ['profile', 'roadmap'];
    mockState.remoteProfile = {
      ...BASE_PROFILE,
      fullName: 'Remote Newer Name',
      currentSkills: [{ name: 'Kubernetes', level: 'beginner' }],
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    mockState.remoteRoadmap = {
      ...BASE_ROADMAP,
      weeklyHoursBudget: 20,
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    await act(async () => {
      await result.current.ws.hydrateWorkspace({
        uid: 'uid-flow-1',
        isAnonymous: true,
        mode: 'firebase',
        getIdToken: async () => 'tok-flow',
      });
    });
    expect(result.current.ws.statusNotice).toMatch(/reconciled/i);
    await act(async () => {
      await result.current.handlers.handleRetryCloudSync();
    });
    expect(result.current.ws.statusNotice).toMatch(/synchronized cleanly/i);
    const syncedNames = result.current.ws.profile?.currentSkills.map((s) => s.name) ?? [];
    expect(syncedNames).toContain('SQL');
    expect(syncedNames).toContain('Kubernetes');

    // 1. Profile save + offline CloudSyncPendingError fallback + AI analysis + apply recommendation
    mockState.throwCloudPendingOnProfileSave = true;
    await act(async () => {
      await result.current.handlers.handleSaveProfileOnly(BASE_PROFILE_INPUT);
    });
    expect(result.current.ws.pendingSyncSlices).toContain('profile');

    mockState.throwCloudPendingOnProfileSave = false;
    await act(async () => {
      await result.current.handlers.handleAnalyzeAndSave(BASE_PROFILE_INPUT);
      await result.current.handlers.handleApplyRecommendation(BASE_RECOMMENDATION);
    });
    expect(result.current.ws.profile?.targetCareer).toBe('Site Reliability Engineer');

    // 2. Roadmap generation outage -> sets aiGenerationFailed + starter fallback works cleanly
    mockState.throwOnGenerateRoadmap = true;
    await act(async () => {
      await result.current.handlers.handleGenerateRoadmap(90);
    });
    expect(result.current.handlers.aiGenerationFailed).toBe(true);

    await act(async () => {
      await result.current.handlers.handleLoadStarterRoadmap(90);
    });
    expect(result.current.ws.roadmap?.id).toMatch(/^starter-/);

    mockState.throwOnGenerateRoadmap = false;
    await act(async () => {
      await result.current.handlers.handleGenerateRoadmap(90);
    });
    expect(result.current.ws.roadmap?.nodes.length).toBeGreaterThan(0);

    // 3. Roadmap node steps, status, quick recalc, and Digital Twin simulation + discard + commit
    if (FIRST_NODE && FIRST_STEP) {
      await act(async () => {
        await result.current.handlers.handleToggleMissionStep(FIRST_NODE.id, FIRST_STEP.id);
        await result.current.handlers.handleUpdateNodeStatus(FIRST_NODE.id, 'completed');
      });
    }
    await act(async () => {
      await result.current.handlers.handleQuickRecalculate(10, 'Labs exam prep', false);
      await result.current.handlers.handleSimulateTwin(
        {
          weeklyHoursAvailable: 12,
          targetCareer: BASE_PROFILE.targetCareer,
          currentSkills: BASE_PROFILE.currentSkills,
          constraints: ['Semester labs'],
        },
        true,
      );
    });
    expect(result.current.handlers.simulatedRoadmap).not.toBeNull();
    act(() => {
      result.current.handlers.discardSimulation();
    });
    expect(result.current.handlers.simulatedRoadmap).toBeNull();

    await act(async () => {
      await result.current.handlers.handleSimulateTwin(
        {
          weeklyHoursAvailable: 10,
          targetCareer: BASE_PROFILE.targetCareer,
          currentSkills: BASE_PROFILE.currentSkills,
          constraints: ['Exams'],
        },
        false,
      );
    });
    await act(async () => {
      await result.current.handlers.handleCommitSimulation();
    });
    expect(result.current.handlers.simulatedRoadmap).toBeNull();

    // 4. Projects & GitHub portfolio workflows
    await act(async () => {
      await result.current.handlers.handleGenerateProjects();
      await result.current.handlers.handleToggleProjectMilestone('proj-flow-1', 'pm-1');
      await result.current.handlers.handleSaveProjectEvidence(
        'proj-flow-1',
        'https://github.com/octocat/rate-limiter',
        'Benchmark report verified',
      );
      await result.current.handlers.handleAnalyzeGitHub('octocat');
    });
    expect(result.current.ws.githubAnalysis?.username).toBe('octocat');

    // 5. Learn practice, quiz scoring & grounded resources
    await act(async () => {
      await result.current.handlers.handleRequestPractice('Caching', 'intermediate');
      await result.current.handlers.handleRecordQuizAttempt(
        {
          id: 'qa-1',
          skill: 'Caching',
          scorePct: 50,
          correctCount: 1,
          totalQuestions: 2,
          revisionNote: 'Review TTL jitter and stampede locking.',
          completedAt: '2026-12-03T12:00:00.000Z',
        },
        true,
      );
      await result.current.handlers.handleRequestGroundedResources('Caching');
    });
    expect(result.current.ws.learnState.weakSkills).toContain('Caching');

    // 6. Opportunity Radar workflows
    await act(async () => {
      await result.current.handlers.handleDiscoverOpportunities('hackathon');
      await result.current.handlers.handleSaveOpportunity({
        id: 'opp-1',
        title: 'Global Distributed Systems Hackathon',
        category: 'hackathon',
        url: 'https://opensource.org/events',
        retrievedAt: '2026-12-03T12:00:00.000Z',
        eligibility: 'Open to engineering undergraduates.',
        status: 'saved',
        isGrounded: true,
      });
    });
    await act(async () => {
      await result.current.handlers.handleUpdateOpportunityStatus('opp-1', 'applied');
      await result.current.handlers.handleDeleteOpportunity('opp-1');
    });
    expect(result.current.ws.opportunitiesState.items).toEqual([]);

    // 7. Identity & Interview workflows
    await act(async () => {
      await result.current.handlers.handleAnalyzeResume('A'.repeat(65), ['Docker']);
      await result.current.handlers.handleGenerateInterviewQuestions(['Docker']);
      await result.current.handlers.handleEvaluateInterviewAnswer(
        'Explain caching',
        'B'.repeat(25),
      );
    });
    expect(result.current.ws.identityState.interviewFeedbacks).toHaveLength(1);

    // 8. Internships & Jobs workflows
    await act(async () => {
      await result.current.handlers.handleAnalyzeJob({
        roleTitle: 'Backend Intern',
        companyOrOrg: 'Acme Systems',
        jobDescription: 'D'.repeat(55),
      });
      await result.current.handlers.handleSaveApplication({
        id: 'app-1',
        roleTitle: 'Backend Intern',
        companyOrOrg: 'Acme Systems',
        status: 'researching',
        missingSkills: ['Docker'],
        prepPlan: ['Finish caching demo'],
        notes: 'Submitted early draft',
        updatedAt: '2026-12-03T12:00:00.000Z',
      });
    });
    const appId = result.current.ws.jobsState.applications[0]?.id;
    expect(appId).toBeTruthy();
    if (appId) {
      await act(async () => {
        await result.current.handlers.handleUpdateApplicationStatus(appId, 'interviewing');
        await result.current.handlers.handleDeleteApplication(appId);
      });
    }

    // 9. Career Agent advise, patch accept + live trends
    await act(async () => {
      await result.current.handlers.handleRequestAdvice('What should I focus on?', false);
      await result.current.handlers.handleRespondToAgentChange('patch-flow-1', 'accepted');
      await result.current.handlers.handleFetchLiveTrends();
    });
    expect(result.current.handlers.liveTrends?.groundingAvailable).toBe(true);
  });
});
