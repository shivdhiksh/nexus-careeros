// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdaptiveRoadmap,
  AgentAdviceSession,
  DigitalTwinScenarioInput,
  IdentityState,
  JobsState,
  LearnPracticeResponse,
  LearnResourcesResponse,
  LearnState,
  LiveCareerIntelligence,
  OpportunitiesState,
  StudentProfile,
} from '@nexus/shared';
import { CareerAgentPanel } from '../components/agent/CareerAgentPanel';
import { CommandCenter } from '../components/command/CommandCenter';
import { ProfessionalIdentityModule } from '../components/identity/ProfessionalIdentityModule';
import { InternshipJobModule } from '../components/jobs/InternshipJobModule';
import { ModulePrerequisiteGate } from '../components/layout/ModulePrerequisiteGate';
import { WorkspaceNotices } from '../components/layout/WorkspaceNotices';
import { LearnUpskillModule } from '../components/learn/LearnUpskillModule';
import { ProfileIntake } from '../components/profile/ProfileIntake';
import { OpportunityRadarModule } from '../components/radar/OpportunityRadarModule';
import { SkillTreeView } from '../components/roadmap/SkillTreeView';
import { CareerDigitalTwin } from '../components/twin/CareerDigitalTwin';
import { buildDeterministicStarterRoadmap } from '../utils/starterRoadmap';

const BASE_PROFILE: StudentProfile = {
  uid: 'u-deep-1',
  fullName: 'Priya Sharma',
  institution: 'NIT Warangal',
  branch: 'CSE',
  yearOfStudy: 3,
  cgpa: 8.7,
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
      role: 'Backend & Distributed Systems Engineer',
      fitScore: 88,
      rationale: 'Strong match with systems and SQL.',
      missingCoreSkills: ['Docker', 'Redis'],
      timelineEstimateWeeks: 8,
      strengthsMatched: ['TypeScript'],
      alternativePathways: ['Platform Engineer'],
    },
    {
      role: 'Cloud Platform & DevOps Engineer',
      fitScore: 81,
      rationale: 'Matches cloud reliability fundamentals.',
      missingCoreSkills: ['Kubernetes', 'Terraform'],
      timelineEstimateWeeks: 10,
      strengthsMatched: ['SQL'],
      alternativePathways: ['SRE'],
    },
  ],
  requiredSkillsForTarget: [
    { name: 'SQL & Database Design', level: 'intermediate' },
    { name: 'Docker & Cloud Deployment', level: 'beginner' },
  ],
  updatedAt: '2026-12-03T12:00:00.000Z',
};

const BASE_ROADMAP: AdaptiveRoadmap = buildDeterministicStarterRoadmap(BASE_PROFILE, 90);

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

describe('Deep UI Branch, Transition, Notice & Gate Coverage', () => {
  it('renders App blocked session fallback and WorkspaceNotices retry/dismiss controls', async () => {
    vi.resetModules();
    const retrySpy = vi.fn(async () => undefined);
    const setErrSpy = vi.fn();
    const setStatusSpy = vi.fn();

    vi.doMock('../hooks/useWorkspaceSession', () => ({
      useWorkspaceSession: () => ({
        isInitializing: false,
        session: null,
        errorBanner: 'Anonymous auth disabled in test project',
        statusNotice: null,
        blockedSlices: [],
        pendingSyncSlices: [],
        profile: null,
        roadmap: null,
        projects: [],
        githubAnalysis: null,
        learnState: null,
        opportunitiesState: null,
        identityState: null,
        jobsState: null,
        health: null,
        lastMetrics: null,
        isBusy: false,
        setErrorBanner: setErrSpy,
        setStatusNotice: setStatusSpy,
      }),
    }));
    vi.doMock('../hooks/useCareerOsHandlers', () => ({
      useCareerOsHandlers: () => ({
        handleRetryCloudSync: retrySpy,
      }),
    }));

    const { App } = await import('../App');
    render(<App />);
    expect(screen.getByText(/Firebase Session Initialization Blocked/i)).toBeInTheDocument();
    expect(screen.getByText(/Anonymous auth disabled in test project/i)).toBeInTheDocument();

    const { unmount } = render(
      <WorkspaceNotices
        hasSession
        blockedSlices={['roadmap']}
        pendingSyncSlices={['profile', 'learn']}
        errorBanner="Request timed out"
        statusNotice="Saved profile draft"
        isBusy={false}
        onRetryCloudSync={retrySpy}
        onDismissError={setErrSpy}
        onDismissStatus={setStatusSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Retry Cloud Sync/i }));
    const dismissBtns = screen.getAllByRole('button', { name: /^Dismiss$/i });
    const firstDismiss = dismissBtns[0];
    const secondDismiss = dismissBtns[1];
    if (!firstDismiss || !secondDismiss) throw new Error('Expected dismiss buttons');
    fireEvent.click(firstDismiss);
    fireEvent.click(secondDismiss);

    expect(retrySpy).toHaveBeenCalledTimes(1);
    expect(setErrSpy).toHaveBeenCalledTimes(1);
    expect(setStatusSpy).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('exercises ModulePrerequisiteGate navigation and generation triggers', () => {
    const onNavigate = vi.fn();
    const onGenerateRoadmap = vi.fn(async () => undefined);

    const { rerender } = render(
      <ModulePrerequisiteGate
        moduleId="learn"
        moduleTitle="Learn & Upskill"
        blockLabel="Block 03"
        description="Needs profile first."
        requiresProfile
        requiresRoadmap={false}
        hasProfile={false}
        hasRoadmap={false}
        isBusy={false}
        onNavigate={onNavigate}
        onGenerateRoadmap={onGenerateRoadmap}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Configure Student Profile/i }));
    expect(onNavigate).toHaveBeenCalledWith('profile');

    rerender(
      <ModulePrerequisiteGate
        moduleId="twin"
        moduleTitle="Career Digital Twin"
        blockLabel="Module 04"
        description="Needs active roadmap."
        requiresProfile
        requiresRoadmap
        hasProfile
        hasRoadmap={false}
        isBusy={false}
        onNavigate={onNavigate}
        onGenerateRoadmap={onGenerateRoadmap}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Generate 90-Day AI Roadmap/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate 30-Day Sprint/i }));
    fireEvent.click(screen.getByRole('button', { name: /Back to Command Center/i }));

    expect(onGenerateRoadmap).toHaveBeenCalledWith(90);
    expect(onGenerateRoadmap).toHaveBeenCalledWith(30);
    expect(onNavigate).toHaveBeenCalledWith('command');
  });

  it('exercises CommandCenter onboarding starter fallback and populated liveTrends sources', () => {
    const onNavigate = vi.fn();
    const onGenerateRoadmap = vi.fn(async () => undefined);
    const onLoadStarter = vi.fn(async () => undefined);
    const onToggleStep = vi.fn(async () => undefined);
    const onFetchTrends = vi.fn(async () => undefined);

    const { rerender } = render(
      <CommandCenter
        profile={BASE_PROFILE}
        roadmap={null}
        projects={[]}
        learnAttemptsCount={0}
        savedOpportunitiesCount={0}
        applicationsCount={0}
        liveTrends={null}
        isBusy={false}
        aiGenerationFailed
        onNavigate={onNavigate}
        onGenerateRoadmap={onGenerateRoadmap}
        onLoadStarterTemplate={onLoadStarter}
        onToggleMissionStep={onToggleStep}
        onFetchLiveTrends={onFetchTrends}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Load Offline Starter Plan/i }));
    fireEvent.click(screen.getByRole('button', { name: /Fetch Live Trends/i }));
    expect(onLoadStarter).toHaveBeenCalledWith(90);
    expect(onFetchTrends).toHaveBeenCalledTimes(1);

    const trendsWithSources: LiveCareerIntelligence = {
      targetCareer: 'Backend & Distributed Systems Engineer',
      summary: 'Distributed observability and Redis caching remain priority skills.',
      trends: [
        {
          topic: 'OpenTelemetry 2.x',
          relevanceNote: 'Standard tracing telemetry for microservices.',
          recommendedAction: 'Instrument an Express API with trace spans.',
        },
      ],
      sources: [
        {
          title: 'OpenTelemetry Docs',
          url: 'https://opentelemetry.io/docs/',
          retrievedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      retrievedAt: '2026-12-03T12:00:00.000Z',
      groundingAvailable: true,
      metrics: {
        provider: 'gemini',
        model: 'gemini-test',
        latencyMs: 14,
        cacheHit: false,
        fallbackUsed: false,
        groundingUsed: true,
      },
    };

    rerender(
      <CommandCenter
        profile={BASE_PROFILE}
        roadmap={BASE_ROADMAP}
        projects={[]}
        learnAttemptsCount={2}
        savedOpportunitiesCount={1}
        resumeScore={84}
        applicationsCount={2}
        liveTrends={trendsWithSources}
        isBusy={false}
        onNavigate={onNavigate}
        onGenerateRoadmap={onGenerateRoadmap}
        onLoadStarterTemplate={onLoadStarter}
        onToggleMissionStep={onToggleStep}
        onFetchLiveTrends={onFetchTrends}
      />,
    );

    expect(screen.getByText(/OpenTelemetry 2.x/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /OpenTelemetry Docs/i })).toHaveAttribute(
      'href',
      'https://opentelemetry.io/docs/',
    );
    fireEvent.click(screen.getByRole('button', { name: /Refresh Live Trends/i }));
    fireEvent.click(screen.getByRole('button', { name: /Simulate & Adapt Roadmap/i }));
    fireEvent.click(screen.getByRole('button', { name: /Open Interactive Skill Tree/i }));
    fireEvent.click(screen.getByRole('button', { name: /02 · Roadmap/i }));
    expect(onFetchTrends).toHaveBeenCalledTimes(2);
    expect(onNavigate).toHaveBeenCalledWith('twin');
    expect(onNavigate).toHaveBeenCalledWith('roadmap');
  });

  it('exercises ProfileIntake skill edits, constraints, aptitude controls, validation & track switching', () => {
    const onAnalyze = vi.fn(async () => undefined);
    const onSaveOnly = vi.fn(async () => undefined);
    const onApplyRec = vi.fn(async () => undefined);

    render(
      <ProfileIntake
        uid={BASE_PROFILE.uid}
        existingProfile={BASE_PROFILE}
        syncStatus="local_only"
        isBusy={false}
        onAnalyzeAndSave={onAnalyze}
        onSaveProfileOnly={onSaveOnly}
        onApplyRecommendation={onApplyRec}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Add skill name/i), { target: { value: 'Redis' } });
    fireEvent.change(screen.getByLabelText(/New skill proficiency/i), {
      target: { value: 'advanced' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add Skill$/i }));
    expect(screen.getByText('Redis')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Remove SQL/i }));

    fireEvent.change(screen.getByLabelText(/Add custom constraint/i), {
      target: { value: 'Lab TA 4h/wk' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    fireEvent.change(screen.getByLabelText(/Preferred Style/i), {
      target: { value: 'operator' },
    });
    fireEvent.change(screen.getByLabelText(/Cloud & Security/i), { target: { value: '5' } });

    fireEvent.click(screen.getByRole('button', { name: /Set as Target Track/i }));
    expect(onApplyRec).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'Cloud Platform & DevOps Engineer' }),
    );

    // Validation guard on too-short fullName
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & Analyze Career Fit with Gemini/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter your name/i);
    expect(onAnalyze).not.toHaveBeenCalled();
  });

  it('exercises SkillTreeView empty state, node inspection, adaptation log, and recalculate', () => {
    const onGen = vi.fn(async () => undefined);
    const onStarter = vi.fn(async () => undefined);
    const onStatus = vi.fn(async () => undefined);
    const onToggle = vi.fn(async () => undefined);
    const onRecalc = vi.fn(async () => undefined);

    const { rerender } = render(
      <SkillTreeView
        roadmap={null}
        weeklyHoursAvailable={14}
        isBusy={false}
        aiGenerationFailed
        onGenerateRoadmap={onGen}
        onLoadStarterTemplate={onStarter}
        onUpdateNodeStatus={onStatus}
        onToggleMissionStep={onToggle}
        onQuickRecalculate={onRecalc}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Load Offline Starter Plan/i }));
    expect(onStarter).toHaveBeenCalledWith(90);

    const secondNode = BASE_ROADMAP.nodes[1];
    const roadmapWithSecondDep: AdaptiveRoadmap = {
      ...BASE_ROADMAP,
      nodes: BASE_ROADMAP.nodes.map((n, idx) =>
        idx === 1 && secondNode ? { ...n, dependencies: [BASE_ROADMAP.nodes[0]?.id ?? 'n1'] } : n,
      ),
    };

    rerender(
      <SkillTreeView
        roadmap={roadmapWithSecondDep}
        weeklyHoursAvailable={14}
        isBusy={false}
        onGenerateRoadmap={onGen}
        onUpdateNodeStatus={onStatus}
        onToggleMissionStep={onToggle}
        onQuickRecalculate={onRecalc}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Adaptation Log/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Nemotron 3 verify/i }));
    fireEvent.change(screen.getByLabelText(/Adaptation Reason/i), {
      target: { value: 'Midterm schedule reduction' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Recalculate$/i }));
    expect(onRecalc).toHaveBeenCalledWith(14, 'Midterm schedule reduction', true);

    fireEvent.click(screen.getByRole('button', { name: /Mark In Progress/i }));
    expect(onStatus).toHaveBeenCalled();
  });

  it('exercises CareerDigitalTwin presets, skill boosts, validation, and simulation trigger', () => {
    const onSimulate = vi.fn<
      (scenario: DigitalTwinScenarioInput, useNemotron: boolean) => Promise<void>
    >(async () => undefined);
    const onCommit = vi.fn(async () => undefined);
    const onDiscard = vi.fn();
    const onNavigate = vi.fn();

    const { rerender } = render(
      <CareerDigitalTwin
        profile={BASE_PROFILE}
        roadmap={BASE_ROADMAP}
        projects={[]}
        simulatedRoadmap={null}
        simulatedScenario={null}
        isBusy={false}
        onSimulate={onSimulate}
        onCommitSimulation={onCommit}
        onDiscardSimulation={onDiscard}
        onNavigate={onNavigate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Academic Exams/i }));
    fireEvent.click(screen.getByRole('button', { name: /Internship Prep Sprint/i }));
    fireEvent.click(screen.getByRole('button', { name: /Career Switch Track/i }));
    fireEvent.click(screen.getByRole('button', { name: /Acquire Missing Skill/i }));
    const plusGapBtns = screen.getAllByRole('button', { name: /^\+/i });
    if (plusGapBtns[0]) fireEvent.click(plusGapBtns[0]);
    fireEvent.change(screen.getByLabelText(/Simulated Weekly Hours/i), { target: { value: '18' } });
    fireEvent.change(screen.getByLabelText(/Target Completion Date/i), {
      target: { value: '2026-07-15' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Invoke NVIDIA Nemotron 3/i }));

    // Trigger short career error
    fireEvent.change(screen.getByLabelText(/Target Career/i), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: /Run Digital Twin Simulation/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 2 characters/i);

    fireEvent.change(screen.getByLabelText(/Target Career/i), {
      target: { value: 'Cloud Systems Engineer' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Run Digital Twin Simulation/i }));
    expect(onSimulate).toHaveBeenCalledWith(
      expect.objectContaining({ targetCareer: 'Cloud Systems Engineer' }),
      true,
    );
    const matchedScenario = onSimulate.mock.calls.at(-1)?.[0];
    if (!matchedScenario) throw new Error('Expected simulated scenario argument');

    rerender(
      <CareerDigitalTwin
        profile={BASE_PROFILE}
        roadmap={BASE_ROADMAP}
        projects={[]}
        simulatedRoadmap={{
          ...BASE_ROADMAP,
          weeklyHoursBudget: matchedScenario.weeklyHoursAvailable,
          targetCareer: matchedScenario.targetCareer,
        }}
        simulatedScenario={matchedScenario}
        simulatedVerificationNotes="Timeline feasible within simulated schedule."
        isBusy={false}
        onSimulate={onSimulate}
        onCommitSimulation={onCommit}
        onDiscardSimulation={onDiscard}
        onNavigate={onNavigate}
      />,
    );
    expect(screen.getByText(/Verification Agent Notes/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Practice Gap Quizzes/i }));
    fireEvent.click(screen.getByRole('button', { name: /Discard Simulation/i }));
    fireEvent.click(screen.getByRole('button', { name: /Commit Revised Roadmap/i }));
    expect(onNavigate).toHaveBeenCalledWith('learn');
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('exercises CareerAgentPanel prompt submission, Nemotron toggle, and proposal reject/accept', () => {
    const onRequest = vi.fn(async () => undefined);
    const onRespond = vi.fn();

    const { rerender } = render(
      <CareerAgentPanel
        profile={BASE_PROFILE}
        roadmap={null}
        advice={null}
        connectedSummary={[]}
        isBusy={false}
        onRequestAdvice={onRequest}
        onRespondToChange={onRespond}
      />,
    );
    expect(
      screen.getByText(/Personal AI Career Agent Needs an Active Roadmap/i),
    ).toBeInTheDocument();

    const sessionAdvice: AgentAdviceSession = {
      id: 'adv-deep-1',
      generatedAt: '2026-12-03T12:00:00.000Z',
      weeklyFocusSummary: 'Prioritize distributed tracing labs.',
      topActions: [
        { title: 'Trace Lab', whyNow: 'Builds observability depth', estimatedMinutes: 45 },
      ],
      proposedChanges: [
        {
          id: 'chg-deep-1',
          action: 'adjust_hours',
          targetNodeId: BASE_ROADMAP.nodes[0]?.id,
          rationale: 'Balance lab deadlines cleanly.',
          proposedHours: 9,
          status: 'pending',
        },
      ],
      verificationSummary: 'Verified against active roadmap prerequisites.',
    };

    rerender(
      <CareerAgentPanel
        profile={BASE_PROFILE}
        roadmap={BASE_ROADMAP}
        advice={sessionAdvice}
        connectedSummary={['1 active project', '2 quizzes']}
        isBusy={false}
        onRequestAdvice={onRequest}
        onRespondToChange={onRespond}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Ask Your Career Agent/i), {
      target: { value: 'Help me prioritize lab weeks.' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: /Enable NVIDIA Nemotron 3/i }));
    fireEvent.click(screen.getByRole('button', { name: /Generate Weekly Plan & Proposals/i }));
    expect(onRequest).toHaveBeenCalledWith('Help me prioritize lab weeks.', true);

    fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }));
    expect(onRespond).toHaveBeenCalledWith('chg-deep-1', 'rejected');
  });

  it('exercises validation & mutation controls in Radar, Identity, and Jobs modules', async () => {
    const onDiscover = vi.fn(async () => undefined);
    const onSaveOpp = vi.fn(async () => undefined);
    const onUpdateOppStatus = vi.fn(async () => undefined);
    const onDeleteOpp = vi.fn(async () => undefined);

    const oppState: OpportunitiesState = {
      items: [
        {
          id: 'op-1',
          title: 'GSoC 2026 CNCF',
          category: 'open_source',
          url: 'https://cncf.io',
          eligibility: 'Undergrads',
          deadline: '2026-04-01',
          status: 'saved',
          retrievedAt: '2026-12-03T12:00:00.000Z',
          isGrounded: false,
        },
      ],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };

    render(
      <OpportunityRadarModule
        profile={BASE_PROFILE}
        opportunitiesState={oppState}
        latestDiscovery={null}
        isBusy={false}
        onDiscover={onDiscover}
        onSaveOpportunity={onSaveOpp}
        onUpdateStatus={onUpdateOppStatus}
        onDeleteOpportunity={onDeleteOpp}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Program \/ Hackathon Name/i), {
      target: { value: 'HackMit' },
    });
    fireEvent.change(screen.getByLabelText(/Official Source URL/i), {
      target: { value: 'invalid-url' },
    });
    const oppForm = screen.getByLabelText(/Official Source URL/i).closest('form');
    if (!oppForm) throw new Error('Expected form');
    fireEvent.submit(oppForm);
    expect(screen.getByRole('alert')).toHaveTextContent(/official https:\/\//i);

    fireEvent.change(screen.getByLabelText(/Status for GSoC 2026 CNCF/i), {
      target: { value: 'applied' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Remove GSoC 2026 CNCF/i }));
    expect(onUpdateOppStatus).toHaveBeenCalledWith('op-1', 'applied');
    expect(onDeleteOpp).toHaveBeenCalledWith('op-1');
    cleanup();

    // Identity validation + question switching + answer submission
    const onAnalyzeResume = vi.fn(async () => undefined);
    const onGenQ = vi.fn(async () => undefined);
    const onEvalAns = vi.fn(async () => undefined);

    const idState: IdentityState = {
      resumeAnalysis: {
        heuristicCompatibilityScore: 81,
        heuristicDisclaimer: 'Heuristic feedback.',
        strengths: ['TypeScript'],
        skillAndExperienceGaps: ['Kubernetes'],
        roleSpecificImprovements: ['Quantify API throughput'],
        portfolioSuggestions: ['Publish benchmark repository'],
        linkedinGuidance: {
          headlineSuggestion: 'Backend Engineer',
          aboutSummaryChecklist: ['Highlight SQL'],
        },
        analyzedAt: '2026-12-03T12:00:00.000Z',
        metrics: {
          provider: 'gemini',
          model: 'gemini-test',
          latencyMs: 12,
          cacheHit: false,
          fallbackUsed: false,
        },
      },
      interviewQuestions: [
        {
          id: 'iq-1',
          type: 'technical',
          question: 'Explain write-ahead logging in PostgreSQL.',
          focusSkill: 'SQL',
        },
        {
          id: 'iq-2',
          type: 'system_design',
          question: 'Design a rate limiter for 100k RPS.',
          focusSkill: 'Systems',
        },
      ],
      interviewFeedbacks: [
        {
          id: 'fb-1',
          question: 'Explain write-ahead logging in PostgreSQL.',
          heuristicClarityScore: 86,
          strengths: ['Clear crash recovery explanation'],
          improvements: ['Mention checkpoint intervals'],
          modelOutline: 'WAL -> fsync -> checkpoint.',
          evaluatedAt: '2026-12-03T12:00:00.000Z',
          metrics: {
            provider: 'gemini',
            model: 'gemini-test',
            latencyMs: 12,
            cacheHit: false,
            fallbackUsed: false,
          },
        },
      ],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };

    render(
      <ProfessionalIdentityModule
        profile={BASE_PROFILE}
        identityState={idState}
        missingSkills={['Kubernetes']}
        isBusy={false}
        onAnalyzeResume={onAnalyzeResume}
        onGenerateInterviewQuestions={onGenQ}
        onEvaluateInterviewAnswer={onEvalAns}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Analyze Resume & Identity Alignment/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 60 characters/i);

    fireEvent.click(screen.getByRole('button', { name: /Design a rate limiter/i }));
    fireEvent.click(screen.getByRole('button', { name: /Evaluate Interview Answer/i }));
    expect(screen.getByText(/Write at least 20 characters/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Draft Your Answer/i), {
      target: { value: 'Use Redis Lua token bucket for atomic per-tenant counters.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Evaluate Interview Answer/i }));
    await waitFor(() => expect(onEvalAns).toHaveBeenCalledTimes(1));
    cleanup();

    // Jobs validation + application list controls
    const onAnalyzeJob = vi.fn(async () => undefined);
    const onSaveApp = vi.fn(async () => undefined);
    const onUpdateAppStatus = vi.fn(async () => undefined);
    const onDeleteApp = vi.fn(async () => undefined);

    const jobsState: JobsState = {
      applications: [
        {
          id: 'app-1',
          roleTitle: 'Backend Intern',
          companyOrOrg: 'ScaleGrid',
          status: 'applied',
          heuristicMatchScore: 84,
          missingSkills: ['Kubernetes'],
          prepPlan: ['Practice concurrency drills'],
          notes: '',
          updatedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };

    render(
      <InternshipJobModule
        profile={BASE_PROFILE}
        jobsState={jobsState}
        isBusy={false}
        onAnalyzeJob={onAnalyzeJob}
        onSaveApplication={onSaveApp}
        onUpdateApplicationStatus={onUpdateAppStatus}
        onDeleteApplication={onDeleteApp}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Analyze JD & Preparation Plan/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Role Title and Company/i);

    fireEvent.change(screen.getByLabelText(/Company \/ Organization/i), {
      target: { value: 'ScaleGrid' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Analyze JD & Preparation Plan/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 50 characters/i);

    fireEvent.change(screen.getByLabelText(/Application status for Backend Intern/i), {
      target: { value: 'interviewing' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Delete application Backend Intern/i }));
    expect(onUpdateAppStatus).toHaveBeenCalledWith('app-1', 'interviewing');
    expect(onDeleteApp).toHaveBeenCalledWith('app-1');
  });

  it('exercises LearnUpskillModule quiz grading, grounded resources, and mission step toggles', async () => {
    const onToggleStep = vi.fn(async () => undefined);
    const onReqPractice = vi.fn(async () => undefined);
    const onRecordQuiz = vi.fn(async () => undefined);
    const onReqResources = vi.fn(async () => undefined);

    const learnState: LearnState = {
      quizAttempts: [
        {
          id: 'qa-1',
          skill: 'SQL',
          scorePct: 50,
          correctCount: 1,
          totalQuestions: 2,
          revisionNote: 'Review indexing.',
          completedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      weakSkills: ['SQL'],
      updatedAt: '2026-12-03T12:00:00.000Z',
    };

    const practiceSession: LearnPracticeResponse = {
      skill: 'SQL',
      revisionTip: 'Compare clustered vs non-clustered B-Tree index scans.',
      questions: [
        {
          id: 'q1',
          question: 'Which structure speeds up range queries in PostgreSQL?',
          options: ['B-Tree', 'Hash', 'Bloom', 'Heap'],
          correctIndex: 0,
          explanation: 'B-Tree preserves sort order for range scans.',
        },
      ],
      metrics: {
        provider: 'gemini',
        model: 'gemini-test',
        latencyMs: 12,
        cacheHit: false,
        fallbackUsed: false,
      },
    };

    const resourcesSession: LearnResourcesResponse = {
      skill: 'SQL',
      guidanceSummary: 'Study PostgreSQL official planner and index documentation.',
      sources: [
        {
          title: 'PostgreSQL Indexes',
          url: 'https://www.postgresql.org/docs/current/indexes.html',
          retrievedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      groundingAvailable: true,
      metrics: {
        provider: 'gemini',
        model: 'gemini-test',
        latencyMs: 14,
        cacheHit: false,
        fallbackUsed: false,
        groundingUsed: true,
      },
    };

    render(
      <LearnUpskillModule
        profile={BASE_PROFILE}
        roadmap={BASE_ROADMAP}
        learnState={learnState}
        practiceSession={practiceSession}
        resourcesSession={resourcesSession}
        isBusy={false}
        onToggleMissionStep={onToggleStep}
        onRequestPractice={onReqPractice}
        onRecordQuizAttempt={onRecordQuiz}
        onRequestGroundedResources={onReqResources}
      />,
    );

    const missionButtons = screen.getAllByRole('button', { pressed: false });
    if (missionButtons[0]) {
      fireEvent.click(missionButtons[0]);
      expect(onToggleStep).toHaveBeenCalledTimes(1);
    }

    fireEvent.click(screen.getByRole('button', { name: /Start Skill Quiz/i }));
    fireEvent.click(screen.getByRole('button', { name: /Find Grounded Resources/i }));
    expect(onReqPractice).toHaveBeenCalledTimes(1);
    expect(onReqResources).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'B-Tree' }));
    fireEvent.click(screen.getByRole('button', { name: /Submit Quiz & Save Score/i }));
    await waitFor(() =>
      expect(onRecordQuiz).toHaveBeenCalledWith(
        expect.objectContaining({ skill: 'SQL', scorePct: 100 }),
        false,
      ),
    );

    expect(screen.getByRole('link', { name: /PostgreSQL Indexes/i })).toHaveAttribute(
      'href',
      'https://www.postgresql.org/docs/current/indexes.html',
    );
  });
});
