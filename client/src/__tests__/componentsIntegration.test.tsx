// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdaptiveRoadmap,
  AgentAdviceSession,
  GitHubPortfolioAnalysis,
  IdentityState,
  JobsState,
  LearnState,
  OpportunitiesState,
  OpportunityDiscoverResponse,
  ProjectBlueprint,
  StudentProfile,
} from '@nexus/shared';
import { CareerAgentPanel } from '../components/agent/CareerAgentPanel';
import { CommandCenter } from '../components/command/CommandCenter';
import { SkillGapChart } from '../components/command/SkillGapChart';
import { ProfessionalIdentityModule } from '../components/identity/ProfessionalIdentityModule';
import { InternshipJobModule } from '../components/jobs/InternshipJobModule';
import { AppShell } from '../components/layout/AppShell';
import { ErrorBoundary } from '../components/layout/ErrorBoundary';
import { ModulePrerequisiteGate } from '../components/layout/ModulePrerequisiteGate';
import { WorkspaceNotices } from '../components/layout/WorkspaceNotices';
import { LearnUpskillModule } from '../components/learn/LearnUpskillModule';
import { ProfileIntake } from '../components/profile/ProfileIntake';
import { ProjectIntelligence } from '../components/projects/ProjectIntelligence';
import { OpportunityRadarModule } from '../components/radar/OpportunityRadarModule';
import { SkillTreeView } from '../components/roadmap/SkillTreeView';
import { CareerDigitalTwin } from '../components/twin/CareerDigitalTwin';
import { buildDeterministicStarterRoadmap } from '../utils/starterRoadmap';

const SAMPLE_PROFILE: StudentProfile = {
  uid: 'u-rtl',
  fullName: 'Priya Sharma',
  institution: 'NIT Warangal',
  branch: 'CSE',
  yearOfStudy: 3,
  cgpa: 8.6,
  currentSkills: [
    { name: 'SQL', level: 'intermediate' },
    { name: 'TypeScript', level: 'intermediate' },
  ],
  interests: ['Backend Systems', 'Distributed Caches'],
  targetCareer: 'Backend & Distributed Systems Engineer',
  secondaryGoals: ['GSoC'],
  weeklyHoursAvailable: 14,
  constraints: ['Semester labs'],
  githubUsername: 'priya-dev',
  aptitudeProfile: {
    systemsThinking: 4,
    analyticalModeling: 3,
    productDesign: 3,
    infrastructureSecurity: 4,
    preferredWorkStyle: 'architect',
  },
  careerRecommendations: [
    {
      role: 'Cloud Platform & DevOps Engineer',
      fitScore: 81,
      rationale: 'Strong systems fundamentals match cloud infrastructure roles.',
      missingCoreSkills: ['Kubernetes', 'Terraform'],
      timelineEstimateWeeks: 10,
      strengthsMatched: ['TypeScript'],
      alternativePathways: ['SRE'],
    },
  ],
  requiredSkillsForTarget: [
    { name: 'SQL & Database Design', level: 'intermediate' },
    { name: 'Docker & Cloud Deployment', level: 'beginner' },
  ],
  updatedAt: '2026-12-03T12:00:00.000Z',
};

const SAMPLE_ROADMAP: AdaptiveRoadmap = buildDeterministicStarterRoadmap(SAMPLE_PROFILE, 90);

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
    beginPath: vi.fn(),
    arc: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    createRadialGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Component Behavior, Accessibility & Defect Regression Integration', () => {
  it('WEBSITE-04 & LIVE-02: hydrates delayed profile asynchronously without clobbering manual drafts, and supports Retry Sync', async () => {
    const onSaveOnly = vi.fn().mockResolvedValue(undefined);
    const onAnalyze = vi.fn().mockResolvedValue(undefined);
    const onApplyRec = vi.fn().mockResolvedValue(undefined);
    const onRetry = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProfileIntake
        uid="u-hyd"
        existingProfile={null}
        syncStatus="unsaved_draft"
        isBusy={false}
        onSaveProfileOnly={onSaveOnly}
        onAnalyzeAndSave={onAnalyze}
        onApplyRecommendation={onApplyRec}
        onRetryCloudSync={onRetry}
      />,
    );

    // Delayed workspace profile resolves cleanly when user has not edited fields
    rerender(
      <ProfileIntake
        uid="u-hyd"
        existingProfile={SAMPLE_PROFILE}
        syncStatus="sync_pending"
        isBusy={false}
        onSaveProfileOnly={onSaveOnly}
        onAnalyzeAndSave={onAnalyze}
        onApplyRecommendation={onApplyRec}
        onRetryCloudSync={onRetry}
      />,
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Priya Sharma');
      expect(screen.getByLabelText(/College \/ University/i)).toHaveValue('NIT Warangal');
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry Sync/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile Locally \/ Cloud/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 2 characters/i);
    expect(onSaveOnly).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Priya Updated' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Profile Locally \/ Cloud/i }));
    await waitFor(() => expect(onSaveOnly).toHaveBeenCalledTimes(1));
  });

  it('LIVE-03: SkillGapChart labels fractional overlap as Partial (~XX%) and exact zero as None', () => {
    render(
      <SkillGapChart
        gaps={[
          {
            skill: 'SQL & Database Design',
            currentLevel: 1,
            targetLevel: 2,
            gap: 1,
            priority: 'moderate',
            matchType: 'partial',
            matchedFrom: 'SQL (intermediate)',
          },
          {
            skill: 'Kubernetes',
            currentLevel: 0,
            targetLevel: 2,
            gap: 2,
            priority: 'critical',
            matchType: 'none',
          },
        ]}
      />,
    );

    expect(screen.getByText(/Partial \(~33%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Partial keyword overlap from confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/SQL \(intermediate\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Missing\s*→\s*Intermediate/i)).toBeInTheDocument();
  });

  it('NAV-01: AppShell keeps all 10 nav tabs enabled/clickable pre-onboarding and ModulePrerequisiteGate directs setup', () => {
    const onSelectTab = vi.fn();
    render(
      <AppShell
        activeTab="command"
        onSelectTab={onSelectTab}
        sessionMode="firebase"
        uid="uid-nav-1"
        health={null}
        lastMetrics={null}
        hasProfile={false}
        hasRoadmap={false}
      >
        <div>Body</div>
      </AppShell>,
    );

    const nav = screen.getByRole('navigation', { name: 'Career OS modules' });
    const buttons = nav.querySelectorAll('button');
    expect(buttons).toHaveLength(10);
    buttons.forEach((btn) => expect(btn).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: /Career Roadmap/i }));
    expect(onSelectTab).toHaveBeenCalledWith('roadmap');

    const onNavGate = vi.fn();
    const onGen = vi.fn().mockResolvedValue(undefined);
    render(
      <ModulePrerequisiteGate
        moduleId="twin"
        moduleTitle="Career Digital Twin"
        blockLabel="BLOCK 04"
        description="Simulate schedules."
        requiresProfile
        requiresRoadmap
        hasProfile
        hasRoadmap={false}
        isBusy={false}
        onNavigate={onNavGate}
        onGenerateRoadmap={onGen}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Generate 90-Day AI Roadmap/i }));
    expect(onGen).toHaveBeenCalledWith(90);
  });

  it('LIVE-01 & Twin: CommandCenter/SkillTreeView expose explicit Non-AI starter fallback and Digital Twin guards edits', () => {
    const onStarter = vi.fn().mockResolvedValue(undefined);
    render(
      <CommandCenter
        profile={SAMPLE_PROFILE}
        roadmap={null}
        projects={[]}
        liveTrends={null}
        isBusy={false}
        aiGenerationFailed
        onNavigate={vi.fn()}
        onGenerateRoadmap={vi.fn().mockResolvedValue(undefined)}
        onLoadStarterTemplate={onStarter}
        onToggleMissionStep={vi.fn().mockResolvedValue(undefined)}
        onFetchLiveTrends={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Load Offline Starter Plan \(Non-AI\)/i }));
    expect(onStarter).toHaveBeenCalledWith(90);

    render(
      <SkillTreeView
        roadmap={SAMPLE_ROADMAP}
        weeklyHoursAvailable={14}
        isBusy={false}
        onGenerateRoadmap={vi.fn().mockResolvedValue(undefined)}
        onUpdateNodeStatus={vi.fn().mockResolvedValue(undefined)}
        onToggleMissionStep={vi.fn().mockResolvedValue(undefined)}
        onQuickRecalculate={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByText(/DETERMINISTIC STARTER TEMPLATE · NOT LIVE AI/i)).toBeInTheDocument();

    const onSim = vi.fn().mockResolvedValue(undefined);
    const onCommit = vi.fn().mockResolvedValue(undefined);
    render(
      <CareerDigitalTwin
        profile={SAMPLE_PROFILE}
        roadmap={SAMPLE_ROADMAP}
        projects={[]}
        simulatedRoadmap={SAMPLE_ROADMAP}
        simulatedScenario={{
          weeklyHoursAvailable: 7,
          targetCareer: SAMPLE_PROFILE.targetCareer,
          currentSkills: SAMPLE_PROFILE.currentSkills,
          constraints: SAMPLE_PROFILE.constraints,
        }}
        isBusy={false}
        onSimulate={onSim}
        onCommitSimulation={onCommit}
        onDiscardSimulation={vi.fn()}
      />,
    );
    // Input weeklyHours (14) != scenario (7) -> Commit must be disabled & warning displayed
    expect(screen.getByRole('button', { name: /Commit Revised Roadmap/i })).toBeDisabled();
    expect(screen.getByText(/Simulation inputs changed/i)).toBeInTheDocument();
  });

  it('exercises Learn, Projects, Opportunity Radar, Identity, Jobs, Agent, WorkspaceNotices, and ErrorBoundary workflows', async () => {
    const onRecordQuiz = vi.fn().mockResolvedValue(undefined);
    const onRespondAgent = vi.fn().mockResolvedValue(undefined);
    const onSaveApp = vi.fn().mockResolvedValue(undefined);
    const onAnalyzeResume = vi.fn().mockResolvedValue(undefined);
    const onToggleMilestone = vi.fn().mockResolvedValue(undefined);
    const onSaveOpp = vi.fn().mockResolvedValue(undefined);

    const learnState: LearnState = {
      quizAttempts: [],
      weakSkills: ['Caching'],
      updatedAt: '2026-12-03T12:00:00Z',
    };
    render(
      <LearnUpskillModule
        profile={SAMPLE_PROFILE}
        roadmap={SAMPLE_ROADMAP}
        learnState={learnState}
        practiceSession={{
          skill: 'SQL',
          questions: [
            {
              id: 'q1',
              question: 'Q1?',
              options: ['A', 'B', 'C', 'D'],
              correctIndex: 0,
              explanation: 'Exp',
            },
          ],
          revisionTip: 'Review indexing basics.',
          metrics: {
            provider: 'gemini',
            model: 'm',
            latencyMs: 1,
            cacheHit: false,
            fallbackUsed: false,
          },
        }}
        resourcesSession={null}
        isBusy={false}
        onToggleMissionStep={vi.fn().mockResolvedValue(undefined)}
        onRequestPractice={vi.fn().mockResolvedValue(undefined)}
        onRecordQuizAttempt={onRecordQuiz}
        onRequestGroundedResources={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Quiz & Save Score/i }));
    await waitFor(() => expect(onRecordQuiz).toHaveBeenCalledTimes(1));

    cleanup();
    const projects: ProjectBlueprint[] = [
      {
        id: 'p1',
        title: 'Rate Limiter',
        problemStatement: 'Limit bursts',
        targetSkillsAddressed: ['SQL'],
        techStack: ['Node.js'],
        difficulty: 'intermediate',
        estimatedWeeks: 3,
        milestones: [{ id: 'pm1', title: 'Core', deliverable: 'API', completed: false }],
        githubGuidance: {
          repoStructure: ['src/'],
          readmeChecklist: ['Bench'],
          deploymentTarget: 'Docker',
        },
      },
    ];
    render(
      <ProjectIntelligence
        profile={SAMPLE_PROFILE}
        projects={projects}
        githubAnalysis={null}
        missingSkills={['Docker']}
        isBusy={false}
        onGenerateProjects={vi.fn().mockResolvedValue(undefined)}
        onToggleMilestone={onToggleMilestone}
        onSaveProjectEvidence={vi.fn().mockResolvedValue(undefined)}
        onAnalyzeGitHub={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Core/i }));
    expect(onToggleMilestone).toHaveBeenCalledWith('p1', 'pm1');

    cleanup();
    const oppState: OpportunitiesState = { items: [], updatedAt: '2026-12-03T12:00:00Z' };
    render(
      <OpportunityRadarModule
        profile={SAMPLE_PROFILE}
        opportunitiesState={oppState}
        latestDiscovery={null}
        isBusy={false}
        onDiscover={vi.fn().mockResolvedValue(undefined)}
        onSaveOpportunity={onSaveOpp}
        onUpdateStatus={vi.fn().mockResolvedValue(undefined)}
        onDeleteOpportunity={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByText(/Opportunity Radar/i)).toBeInTheDocument();

    cleanup();
    const idState: IdentityState = {
      interviewQuestions: [],
      interviewFeedbacks: [],
      updatedAt: '2026-12-03T12:00:00Z',
    };
    render(
      <ProfessionalIdentityModule
        profile={SAMPLE_PROFILE}
        identityState={idState}
        missingSkills={['Docker']}
        isBusy={false}
        onAnalyzeResume={onAnalyzeResume}
        onGenerateInterviewQuestions={vi.fn().mockResolvedValue(undefined)}
        onEvaluateInterviewAnswer={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Analyze Resume & Identity Alignment/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 60 characters/i);

    cleanup();
    const jobsState: JobsState = { applications: [], updatedAt: '2026-12-03T12:00:00Z' };
    render(
      <InternshipJobModule
        profile={SAMPLE_PROFILE}
        jobsState={jobsState}
        isBusy={false}
        onAnalyzeJob={vi.fn().mockResolvedValue(undefined)}
        onSaveApplication={onSaveApp}
        onUpdateApplicationStatus={vi.fn().mockResolvedValue(undefined)}
        onDeleteApplication={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(
      screen.getByText(/Job Description Analyzer & Application Pipeline Tracker/i),
    ).toBeInTheDocument();

    cleanup();
    const advice: AgentAdviceSession = {
      id: 'adv-1',
      generatedAt: '2026-12-03T12:00:00Z',
      weeklyFocusSummary: 'Prioritize backend caching node.',
      topActions: [{ title: 'Ship API', whyNow: 'Unlocks portfolio', estimatedMinutes: 60 }],
      proposedChanges: [
        {
          id: 'patch-1',
          action: 'adjust_hours',
          targetNodeId: 'starter-skill-1',
          rationale: 'Balance lab workload',
          proposedHours: 6,
          status: 'pending',
        },
      ],
      metrics: {
        provider: 'gemini',
        model: 'm',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    };
    render(
      <CareerAgentPanel
        profile={SAMPLE_PROFILE}
        roadmap={SAMPLE_ROADMAP}
        advice={advice}
        isBusy={false}
        onRequestAdvice={vi.fn().mockResolvedValue(undefined)}
        onRespondToChange={onRespondAgent}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Accept & Apply/i }));
    expect(onRespondAgent).toHaveBeenCalledWith('patch-1', 'accepted');

    cleanup();
    render(
      <WorkspaceNotices
        hasSession
        blockedSlices={['profile']}
        pendingSyncSlices={['roadmap']}
        errorBanner="Network err"
        statusNotice="Saved OK"
        isBusy={false}
        onRetryCloudSync={vi.fn().mockResolvedValue(undefined)}
        onDismissError={vi.fn()}
        onDismissStatus={vi.fn()}
      />,
    );
    expect(screen.getByText(/Saved locally \(cloud sync pending\)/i)).toBeInTheDocument();

    cleanup();
    const spyErr = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Bomb = () => {
      throw new Error('boom');
    };
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Module Render Error/i);
    spyErr.mockRestore();
  });

  it('exercises deep interactive form submissions across Twin, Projects/GitHub, Radar, Identity, and Jobs', async () => {
    // 1. CareerDigitalTwin simulation form & comparison diffing
    const onSimulate = vi.fn().mockResolvedValue(undefined);
    const onCommit = vi.fn().mockResolvedValue(undefined);
    const onDiscard = vi.fn();
    render(
      <CareerDigitalTwin
        profile={SAMPLE_PROFILE}
        roadmap={SAMPLE_ROADMAP}
        projects={[]}
        simulatedRoadmap={{
          ...SAMPLE_ROADMAP,
          weeklyHoursBudget: 10,
          updatedAt: '2026-12-03T13:00:00.000Z',
        }}
        simulatedScenario={{
          weeklyHoursAvailable: 10,
          targetCareer: SAMPLE_PROFILE.targetCareer,
          currentSkills: SAMPLE_PROFILE.currentSkills,
          constraints: ['Semester labs', 'End-semester exam preparation buffer'],
        }}
        simulatedVerificationNotes="Nemotron approved weekly pacing."
        isBusy={false}
        onSimulate={onSimulate}
        onCommitSimulation={onCommit}
        onDiscardSimulation={onDiscard}
        onNavigate={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Run Digital Twin Simulation/i }));
    await waitFor(() => expect(onSimulate).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    expect(onDiscard).toHaveBeenCalledTimes(1);

    // 2. ProjectIntelligence evidence + GitHub inspection form
    cleanup();
    const onSaveEvidence = vi.fn().mockResolvedValue(undefined);
    const onAnalyzeGitHub = vi.fn().mockResolvedValue(undefined);
    const ghAnalysis: GitHubPortfolioAnalysis = {
      username: 'priya-dev',
      profileUrl: 'https://github.com/priya-dev',
      analyzedAt: '2026-12-03T12:00:00.000Z',
      publicRepoCount: 4,
      topLanguages: [{ language: 'TypeScript', count: 3 }],
      documentationScore: 88,
      observedRepos: [
        {
          name: 'cache-proxy',
          url: 'https://github.com/priya-dev/cache-proxy',
          description: 'Edge proxy',
          primaryLanguage: 'TypeScript',
          stars: 5,
          hasDescription: true,
          topics: ['proxy'],
          updatedAt: '2026-12-01T00:00:00Z',
        },
      ],
      roadmapConnections: ['TypeScript verified via cache-proxy'],
      portfolioGaps: ['Add Dockerfile healthcheck'],
      disclaimer: 'Observed public metadata only.',
    };
    const projectItem: ProjectBlueprint = {
      id: 'p-ev',
      title: 'Edge Proxy',
      problemStatement: 'Route traffic with low tail latency.',
      targetSkillsAddressed: ['Docker'],
      techStack: ['TypeScript'],
      difficulty: 'intermediate',
      estimatedWeeks: 3,
      milestones: [
        { id: 'm1', title: 'Setup', deliverable: 'Repo', completed: true },
        { id: 'm2', title: 'Bench', deliverable: 'Load', completed: false },
      ],
      githubGuidance: {
        repoStructure: ['src/', 'tests/'],
        readmeChecklist: ['Benchmarks', 'Architecture'],
        deploymentTarget: 'Docker',
      },
    };
    render(
      <ProjectIntelligence
        profile={SAMPLE_PROFILE}
        projects={[projectItem]}
        githubAnalysis={ghAnalysis}
        missingSkills={['Docker']}
        isBusy={false}
        onGenerateProjects={vi.fn().mockResolvedValue(undefined)}
        onToggleMilestone={vi.fn().mockResolvedValue(undefined)}
        onSaveProjectEvidence={onSaveEvidence}
        onAnalyzeGitHub={onAnalyzeGitHub}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Repo or Demo URL for Edge Proxy/i), {
      target: { value: 'https://github.com/priya-dev/edge-proxy' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Evidence/i }));
    await waitFor(() =>
      expect(onSaveEvidence).toHaveBeenCalledWith(
        'p-ev',
        'https://github.com/priya-dev/edge-proxy',
        '',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /Inspect Public Repos/i }));
    await waitFor(() => expect(onAnalyzeGitHub).toHaveBeenCalledWith('priya-dev'));

    // 3. OpportunityRadarModule discovery + manual save form
    cleanup();
    const onDiscover = vi.fn().mockResolvedValue(undefined);
    const onSaveOpp = vi.fn().mockResolvedValue(undefined);
    const discovery: OpportunityDiscoverResponse = {
      category: 'hackathon',
      summary: 'Active systems hackathons.',
      groundingAvailable: true,
      retrievedAt: '2026-12-03T12:00:00.000Z',
      leads: [
        {
          title: 'Systems Hack 2027',
          url: 'https://opensource.org/hack',
          eligibilityNote: 'Open to undergrads.',
          retrievedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      metrics: {
        provider: 'gemini',
        model: 'm',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      },
    };
    render(
      <OpportunityRadarModule
        profile={SAMPLE_PROFILE}
        opportunitiesState={{ items: [], updatedAt: '2026-12-03T12:00:00.000Z' }}
        latestDiscovery={discovery}
        isBusy={false}
        onDiscover={onDiscover}
        onSaveOpportunity={onSaveOpp}
        onUpdateStatus={vi.fn().mockResolvedValue(undefined)}
        onDeleteOpportunity={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Discover via Search Grounding/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save Opportunity/i }));
    fireEvent.change(screen.getByLabelText(/Program \/ Hackathon Name/i), {
      target: { value: 'Campus Build' },
    });
    fireEvent.change(screen.getByLabelText(/Official Source URL/i), {
      target: { value: 'https://example.org/build' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & Track Deadline/i }));
    await waitFor(() => expect(onSaveOpp).toHaveBeenCalledTimes(2));

    // 4. InternshipJobModule JD analyzer + application tracking
    cleanup();
    const onAnalyzeJob = vi.fn().mockResolvedValue(undefined);
    const onSaveApp = vi.fn().mockResolvedValue(undefined);
    const jobsStateWithAnalysis: JobsState = {
      lastAnalysis: {
        roleTitle: 'Backend Intern',
        companyOrOrg: 'Acme Cloud',
        heuristicMatchScore: 80,
        heuristicDisclaimer: 'Heuristic match only.',
        extractedRequiredSkills: ['SQL', 'Docker'],
        matchedSkills: ['SQL'],
        missingSkills: ['Docker'],
        eligibilityAssessment: 'Strong fit for 3rd year CSE.',
        preparationPlan: ['Containerize REST service', 'Practice SQL joins'],
        interviewPrepFocus: ['Query tuning', 'Dockerfiles'],
        analyzedAt: '2026-12-03T12:00:00.000Z',
        metrics: {
          provider: 'gemini',
          model: 'm',
          latencyMs: 10,
          cacheHit: false,
          fallbackUsed: false,
        },
      },
      applications: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };
    render(
      <InternshipJobModule
        profile={SAMPLE_PROFILE}
        jobsState={jobsStateWithAnalysis}
        isBusy={false}
        onAnalyzeJob={onAnalyzeJob}
        onSaveApplication={onSaveApp}
        onUpdateApplicationStatus={vi.fn().mockResolvedValue(undefined)}
        onDeleteApplication={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Company \/ Organization/i), {
      target: { value: 'Acme Cloud' },
    });
    fireEvent.change(screen.getByLabelText(/Real Job Description Text/i), {
      target: { value: 'Looking for backend intern skilled in SQL, Redis, Docker, and Node APIs.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyze JD & Preparation Plan/i }));
    await waitFor(() => expect(onAnalyzeJob).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /Track This Application/i }));
    await waitFor(() => expect(onSaveApp).toHaveBeenCalledTimes(1));

    // 5. ProfessionalIdentityModule resume + interview evaluation flow
    cleanup();
    const onEvalAnswer = vi.fn().mockResolvedValue(undefined);
    const idStatePopulated: IdentityState = {
      interviewQuestions: [
        {
          id: 'iq1',
          type: 'technical',
          question: 'Explain write-through caching.',
          focusSkill: 'Caching',
        },
      ],
      interviewFeedbacks: [],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };
    render(
      <ProfessionalIdentityModule
        profile={SAMPLE_PROFILE}
        identityState={idStatePopulated}
        missingSkills={['Docker']}
        isBusy={false}
        onAnalyzeResume={vi.fn().mockResolvedValue(undefined)}
        onGenerateInterviewQuestions={vi.fn().mockResolvedValue(undefined)}
        onEvaluateInterviewAnswer={onEvalAnswer}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Draft Your Answer/i), {
      target: {
        value: 'Write-through updates cache and backing database synchronously per write request.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Evaluate Interview Answer/i }));
    await waitFor(() => expect(onEvalAnswer).toHaveBeenCalledTimes(1));
  });
});
