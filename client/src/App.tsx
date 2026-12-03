import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  calculateReadiness,
  normalizeAndValidateRoadmapGraph,
  type AdaptiveRoadmap,
  type AgentAdviceSession,
  type AIMetrics,
  type ApplicationStatus,
  type CareerRecommendation,
  type DigitalTwinScenarioInput,
  type GitHubPortfolioAnalysis,
  type IdentityState,
  type JobsState,
  type LearnPracticeResponse,
  type LearnResourcesResponse,
  type LearnState,
  type LiveCareerIntelligence,
  type OpportunitiesState,
  type OpportunityCategory,
  type OpportunityDiscoverResponse,
  type ProjectBlueprint,
  type QuizAttempt,
  type RoadmapNode,
  type RoadmapNodeStatus,
  type SavedOpportunity,
  type SkillLevel,
  type StudentProfile,
  type StudentProfileInput,
  type TrackedApplication,
} from '@nexus/shared';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { AppShell, type ActiveTabId } from './components/layout/AppShell';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { CommandCenter } from './components/command/CommandCenter';
import {
  adviseStudentAgent,
  analyzeGitHubPortfolio,
  analyzeJobDescription,
  analyzeResumeIdentity,
  analyzeStudentProfile,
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
  type SystemHealthStatus,
} from './lib/api';
import { initializeAnonymousSession, type SessionIdentity } from './lib/firebase';
import {
  loadUserWorkspace,
  mergeConcurrentRoadmaps,
  saveActiveRoadmap,
  saveAgentAdvice,
  saveGitHubAnalysis,
  saveIdentityState,
  saveJobsState,
  saveLearnState,
  saveOpportunitiesState,
  saveProjects,
  saveStudentProfile,
  type WorkspaceSlice,
} from './lib/storage';

const ProfileIntake = lazy(() =>
  import('./components/profile/ProfileIntake').then((m) => ({ default: m.ProfileIntake })),
);
const SkillTreeView = lazy(() =>
  import('./components/roadmap/SkillTreeView').then((m) => ({ default: m.SkillTreeView })),
);
const LearnUpskillModule = lazy(() =>
  import('./components/learn/LearnUpskillModule').then((m) => ({ default: m.LearnUpskillModule })),
);
const CareerDigitalTwin = lazy(() =>
  import('./components/twin/CareerDigitalTwin').then((m) => ({ default: m.CareerDigitalTwin })),
);
const ProjectIntelligence = lazy(() =>
  import('./components/projects/ProjectIntelligence').then((m) => ({
    default: m.ProjectIntelligence,
  })),
);
const OpportunityRadarModule = lazy(() =>
  import('./components/radar/OpportunityRadarModule').then((m) => ({
    default: m.OpportunityRadarModule,
  })),
);
const ProfessionalIdentityModule = lazy(() =>
  import('./components/identity/ProfessionalIdentityModule').then((m) => ({
    default: m.ProfessionalIdentityModule,
  })),
);
const InternshipJobModule = lazy(() =>
  import('./components/jobs/InternshipJobModule').then((m) => ({
    default: m.InternshipJobModule,
  })),
);
const CareerAgentPanel = lazy(() =>
  import('./components/agent/CareerAgentPanel').then((m) => ({ default: m.CareerAgentPanel })),
);

function toProfileInput(p: StudentProfile): StudentProfileInput {
  return {
    fullName: p.fullName,
    ...(p.institution ? { institution: p.institution } : {}),
    branch: p.branch,
    yearOfStudy: p.yearOfStudy,
    ...(p.cgpa !== undefined ? { cgpa: p.cgpa } : {}),
    currentSkills: p.currentSkills,
    interests: p.interests,
    targetCareer: p.targetCareer,
    secondaryGoals: p.secondaryGoals,
    weeklyHoursAvailable: p.weeklyHoursAvailable,
    ...(p.targetCompletionDate ? { targetCompletionDate: p.targetCompletionDate } : {}),
    constraints: p.constraints,
    ...(p.githubUsername ? { githubUsername: p.githubUsername } : {}),
    ...(p.aptitudeProfile ? { aptitudeProfile: p.aptitudeProfile } : {}),
  };
}

const DEFAULT_LEARN_STATE: LearnState = {
  quizAttempts: [],
  weakSkills: [],
  updatedAt: new Date(0).toISOString(),
};
const DEFAULT_OPPORTUNITIES_STATE: OpportunitiesState = {
  items: [],
  updatedAt: new Date(0).toISOString(),
};
const DEFAULT_IDENTITY_STATE: IdentityState = {
  interviewQuestions: [],
  interviewFeedbacks: [],
  updatedAt: new Date(0).toISOString(),
};
const DEFAULT_JOBS_STATE: JobsState = {
  applications: [],
  updatedAt: new Date(0).toISOString(),
};

export function App() {
  const [session, setSession] = useState<SessionIdentity | null>(null);
  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTabId>('command');

  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [roadmap, setRoadmap] = useState<AdaptiveRoadmap | null>(null);
  const [projects, setProjects] = useState<ProjectBlueprint[]>([]);
  const [agentAdvice, setAgentAdvice] = useState<AgentAdviceSession | null>(null);
  const [liveTrends, setLiveTrends] = useState<LiveCareerIntelligence | null>(null);
  const [githubAnalysis, setGithubAnalysis] = useState<GitHubPortfolioAnalysis | null>(null);
  const [learnState, setLearnState] = useState<LearnState>(DEFAULT_LEARN_STATE);
  const [practiceSession, setPracticeSession] = useState<LearnPracticeResponse | null>(null);
  const [resourcesSession, setResourcesSession] = useState<LearnResourcesResponse | null>(null);
  const [opportunitiesState, setOpportunitiesState] = useState<OpportunitiesState>(
    DEFAULT_OPPORTUNITIES_STATE,
  );
  const [latestDiscovery, setLatestDiscovery] = useState<OpportunityDiscoverResponse | null>(null);
  const [identityState, setIdentityState] = useState<IdentityState>(DEFAULT_IDENTITY_STATE);
  const [jobsState, setJobsState] = useState<JobsState>(DEFAULT_JOBS_STATE);

  const [simulatedRoadmap, setSimulatedRoadmap] = useState<AdaptiveRoadmap | null>(null);
  const [simScenario, setSimScenario] = useState<DigitalTwinScenarioInput | null>(null);
  const [simVerificationNotes, setSimVerificationNotes] = useState<string | undefined>(undefined);

  const [lastMetrics, setLastMetrics] = useState<AIMetrics | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [blockedSlices, setBlockedSlices] = useState<WorkspaceSlice[]>([]);

  const roadmapRef = useRef<AdaptiveRoadmap | null>(null);
  roadmapRef.current = roadmap;

  const hydrateWorkspace = useCallback(async (identity: SessionIdentity) => {
    const result = await loadUserWorkspace(identity.uid, identity.mode);
    setProfile(result.state.profile);
    setRoadmap(result.state.roadmap);
    setProjects(result.state.projects);
    setAgentAdvice(result.state.agentAdvice);
    setGithubAnalysis(result.state.githubAnalysis);
    setLearnState(result.state.learnState ?? DEFAULT_LEARN_STATE);
    setOpportunitiesState(result.state.opportunitiesState ?? DEFAULT_OPPORTUNITIES_STATE);
    setIdentityState(result.state.identityState ?? DEFAULT_IDENTITY_STATE);
    setJobsState(result.state.jobsState ?? DEFAULT_JOBS_STATE);

    const blocked = Array.from(new Set([...result.failedSlices, ...result.corruptedSlices]));
    setBlockedSlices(blocked);
    if (blocked.length > 0) {
      setErrorBanner(
        `Cloud sync could not safely read (${blocked.join(', ')}). Destructive writes to those sections are paused to protect existing cloud progress.`,
      );
    }
    return result;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const isCancelled = () => controller.signal.aborted;

    async function bootstrap() {
      try {
        const [identity, sysHealth] = await Promise.all([
          initializeAnonymousSession(),
          fetchSystemHealth().catch(() => null),
        ]);
        if (isCancelled()) return;
        setSession(identity);
        setHealth(sysHealth);

        const result = await loadUserWorkspace(identity.uid, identity.mode);
        if (isCancelled()) return;
        setProfile(result.state.profile);
        setRoadmap(result.state.roadmap);
        setProjects(result.state.projects);
        setAgentAdvice(result.state.agentAdvice);
        setGithubAnalysis(result.state.githubAnalysis);
        setLearnState(result.state.learnState ?? DEFAULT_LEARN_STATE);
        setOpportunitiesState(result.state.opportunitiesState ?? DEFAULT_OPPORTUNITIES_STATE);
        setIdentityState(result.state.identityState ?? DEFAULT_IDENTITY_STATE);
        setJobsState(result.state.jobsState ?? DEFAULT_JOBS_STATE);

        const blocked = Array.from(new Set([...result.failedSlices, ...result.corruptedSlices]));
        setBlockedSlices(blocked);
        if (blocked.length > 0) {
          setErrorBanner(
            `Cloud sync could not safely read (${blocked.join(', ')}). Destructive writes to those sections are paused to protect existing cloud progress.`,
          );
        } else if (identity.mode === 'local-session') {
          setStatusNotice(
            'Running in offline local-session demo mode (Firebase config absent). Profile data persists locally; server AI endpoints require Firebase authentication.',
          );
        }
      } catch (err) {
        if (!isCancelled()) {
          setErrorBanner(
            err instanceof Error ? err.message : 'Failed to initialize Career OS session.',
          );
        }
      } finally {
        if (!isCancelled()) setIsInitializing(false);
      }
    }
    void bootstrap();
    return () => {
      controller.abort();
    };
  }, []);

  const assertSliceWritable = useCallback(
    (slice: WorkspaceSlice) => {
      if (blockedSlices.includes(slice)) {
        throw new Error(
          `Cannot save ${slice} while cloud sync is degraded. Retry Cloud Sync first to prevent overwriting existing data.`,
        );
      }
    },
    [blockedSlices],
  );

  const persistProfile = useCallback(
    async (next: StudentProfile) => {
      if (!session) return;
      assertSliceWritable('profile');
      await saveStudentProfile(session.uid, session.mode, next);
      setProfile(next);
    },
    [session, assertSliceWritable],
  );

  const persistRoadmap = useCallback(
    async (next: AdaptiveRoadmap, expectedUpdatedAt?: string) => {
      if (!session) return;
      assertSliceWritable('roadmap');
      const saved = await saveActiveRoadmap(
        session.uid,
        session.mode,
        next,
        expectedUpdatedAt,
      );
      setRoadmap(saved);
      return saved;
    },
    [session, assertSliceWritable],
  );

  const handleSaveProfileOnly = async (input: StudentProfileInput) => {
    if (!session) return;
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const careerChanged = profile ? profile.targetCareer !== input.targetCareer : true;
      const next: StudentProfile = {
        ...input,
        uid: session.uid,
        careerRecommendations: profile?.careerRecommendations ?? [],
        requiredSkillsForTarget: careerChanged ? [] : (profile?.requiredSkillsForTarget ?? []),
        updatedAt: new Date().toISOString(),
      };
      await persistProfile(next);
      setStatusNotice('Student profile saved.');
      setActiveTab('command');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save student profile.');
    }
  };

  const handleAnalyzeAndSave = async (input: StudentProfileInput) => {
    if (!session) return;
    setIsBusy(true);
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const analysis = await analyzeStudentProfile(input, session.getIdToken);
      setLastMetrics(analysis.metrics);
      const next: StudentProfile = {
        ...input,
        uid: session.uid,
        careerRecommendations: analysis.careerRecommendations,
        requiredSkillsForTarget: analysis.requiredSkillsForTarget,
        updatedAt: new Date().toISOString(),
      };
      await persistProfile(next);
      setStatusNotice('Profile saved and career fit recommendations updated by Gemini.');
    } catch (err) {
      // Save profile locally/cloud even if AI endpoint is unavailable so user work is never lost
      try {
        const careerChanged = profile ? profile.targetCareer !== input.targetCareer : true;
        const fallbackSave: StudentProfile = {
          ...input,
          uid: session.uid,
          careerRecommendations: profile?.careerRecommendations ?? [],
          requiredSkillsForTarget: careerChanged ? [] : (profile?.requiredSkillsForTarget ?? []),
          updatedAt: new Date().toISOString(),
        };
        await persistProfile(fallbackSave);
        setErrorBanner(
          err instanceof Error
            ? `Profile saved, but Gemini career analysis failed: ${err.message}`
            : 'Profile saved, but AI career analysis failed.',
        );
      } catch (saveErr) {
        setErrorBanner(saveErr instanceof Error ? saveErr.message : 'Failed to save student profile.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyRecommendation = async (rec: CareerRecommendation) => {
    if (!profile) return;
    setErrorBanner(null);
    try {
      await persistProfile({
        ...profile,
        targetCareer: rec.role,
        requiredSkillsForTarget: [],
        updatedAt: new Date().toISOString(),
      });
      setStatusNotice(`Target track updated to ${rec.role}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update target career track.');
    }
  };

  const handleGenerateRoadmap = async (horizonDays: 30 | 90) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const existing = roadmapRef.current;
      const res = await generateAdaptiveRoadmap(
        {
          profile: toProfileInput(profile),
          horizonDays,
          ...(existing ? { forceRefresh: true } : {}),
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      const nextRoadmap = existing
        ? mergeConcurrentRoadmaps(res.roadmap, existing)
        : res.roadmap;
      await persistRoadmap(nextRoadmap, existing?.updatedAt);
      setStatusNotice(`Generated ${String(horizonDays)}-day adaptive skill tree.`);
      setActiveTab('roadmap');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate roadmap.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleMissionStep = async (nodeId: string, stepId: string) => {
    const current = roadmapRef.current;
    if (!current) return;
    try {
      const updatedNodes = current.nodes.map((node) => {
        if (node.id !== nodeId || node.status === 'locked') return node;
        const steps = node.dailyMissionSteps.map((s) =>
          s.id === stepId ? { ...s, done: !s.done } : s,
        );
        const allDone = steps.every((s) => s.done);
        const anyDone = steps.some((s) => s.done);
        const nextStatus: RoadmapNodeStatus = allDone
          ? 'completed'
          : anyDone
            ? 'in_progress'
            : 'available';

        const { completedAt: existingCompletedAt, ...baseNode } = node;
        return {
          ...baseNode,
          dailyMissionSteps: steps,
          status: nextStatus,
          ...(nextStatus === 'completed'
            ? { completedAt: existingCompletedAt ?? new Date().toISOString() }
            : {}),
        };
      });

      const normalized = normalizeAndValidateRoadmapGraph(
        updatedNodes,
        current.weeklyHoursBudget,
      );
      await persistRoadmap(
        {
          ...current,
          nodes: normalized.nodes,
          updatedAt: new Date().toISOString(),
        },
        current.updatedAt,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update mission progress.');
    }
  };

  const handleUpdateNodeStatus = async (nodeId: string, status: RoadmapNodeStatus) => {
    const current = roadmapRef.current;
    if (!current) return;
    try {
      const updatedNodes = current.nodes.map((node) => {
        if (node.id !== nodeId || node.status === 'locked') return node;
        const { completedAt: _removed, ...baseNode } = node;
        return {
          ...baseNode,
          status,
          ...(status === 'completed'
            ? {
                completedAt: new Date().toISOString(),
                dailyMissionSteps: node.dailyMissionSteps.map((s) => ({ ...s, done: true })),
              }
            : {}),
        };
      });

      const normalized = normalizeAndValidateRoadmapGraph(
        updatedNodes,
        current.weeklyHoursBudget,
      );
      await persistRoadmap(
        {
          ...current,
          nodes: normalized.nodes,
          updatedAt: new Date().toISOString(),
        },
        current.updatedAt,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update milestone status.');
    }
  };

  const handleQuickRecalculate = async (
    newHours: number,
    reason: string,
    useNemotron: boolean,
  ) => {
    if (!session || !profile || !roadmap) return;
    setIsBusy(true);
    setErrorBanner(null);
    setStatusNotice(null);
    try {
      const updatedProfile: StudentProfile = {
        ...profile,
        weeklyHoursAvailable: newHours,
        updatedAt: new Date().toISOString(),
      };
      const res = await recalculateAdaptiveRoadmap(
        {
          profile: toProfileInput(updatedProfile),
          existingRoadmap: roadmap,
          trigger: 'availability_change',
          changeReason: reason,
          useVerificationAgent: useNemotron,
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      await persistProfile(updatedProfile);
      await persistRoadmap(res.roadmap);
      setStatusNotice(
        `Roadmap recalculated (${String(res.adaptationRecord.preservedCompletedCount)} completed milestones preserved).`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Roadmap recalculation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSimulateTwin = async (
    scenario: DigitalTwinScenarioInput,
    useNemotron: boolean,
  ) => {
    if (!session || !profile || !roadmap) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const baseInput = toProfileInput(profile);
      if (!scenario.targetCompletionDate) {
        delete baseInput.targetCompletionDate;
      }
      const simInput: StudentProfileInput = {
        ...baseInput,
        weeklyHoursAvailable: scenario.weeklyHoursAvailable,
        targetCareer: scenario.targetCareer,
        currentSkills: scenario.currentSkills,
        constraints: scenario.constraints,
        ...(scenario.targetCompletionDate
          ? { targetCompletionDate: scenario.targetCompletionDate }
          : {}),
      };
      const res = await recalculateAdaptiveRoadmap(
        {
          profile: simInput,
          existingRoadmap: roadmap,
          trigger: 'digital_twin_commit',
          changeReason: `Digital Twin simulation: ${String(scenario.weeklyHoursAvailable)}h/wk for ${scenario.targetCareer}`,
          useVerificationAgent: useNemotron,
        },
        session.getIdToken,
      );
      const nextSimulatedRoadmap: AdaptiveRoadmap = { ...res.roadmap };
      if (!scenario.targetCompletionDate) {
        delete nextSimulatedRoadmap.targetCompletionDate;
      } else {
        nextSimulatedRoadmap.targetCompletionDate = scenario.targetCompletionDate;
      }
      setLastMetrics(res.metrics);
      setSimScenario(scenario);
      setSimulatedRoadmap(nextSimulatedRoadmap);
      setSimVerificationNotes(res.verificationNotes);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Digital Twin simulation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCommitSimulation = async () => {
    if (!profile || !simulatedRoadmap || !simScenario) return;
    setErrorBanner(null);
    try {
      const careerChanged = profile.targetCareer !== simScenario.targetCareer;
      const nextProfile: StudentProfile = {
        ...profile,
        weeklyHoursAvailable: simScenario.weeklyHoursAvailable,
        targetCareer: simScenario.targetCareer,
        requiredSkillsForTarget: careerChanged ? [] : profile.requiredSkillsForTarget,
        constraints: simScenario.constraints,
        updatedAt: new Date().toISOString(),
      };
      if (simScenario.targetCompletionDate) {
        nextProfile.targetCompletionDate = simScenario.targetCompletionDate;
      } else {
        delete nextProfile.targetCompletionDate;
      }

      const nextRoadmap: AdaptiveRoadmap = {
        ...simulatedRoadmap,
        updatedAt: new Date().toISOString(),
      };
      if (simScenario.targetCompletionDate) {
        nextRoadmap.targetCompletionDate = simScenario.targetCompletionDate;
      } else {
        delete nextRoadmap.targetCompletionDate;
      }

      await persistRoadmap(nextRoadmap, roadmap?.updatedAt);
      await persistProfile(nextProfile);
      setSimulatedRoadmap(null);
      setSimScenario(null);
      setSimVerificationNotes(undefined);
      setStatusNotice('Digital Twin simulation committed to your active roadmap.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to commit simulation.');
    }
  };

  const handleGenerateProjects = async () => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('projects');
      const readiness = calculateReadiness({ profile, roadmap, projects });
      const res = await recommendProjects(
        {
          profile: toProfileInput(profile),
          missingSkills: readiness.skillGaps.map((g) => g.skill),
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      await saveProjects(session.uid, session.mode, res.projects);
      setProjects(res.projects);
      setStatusNotice('Project blueprints updated for your skill gaps.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to recommend projects.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleProjectMilestone = async (projectId: string, milestoneId: string) => {
    if (!session) return;
    try {
      assertSliceWritable('projects');
      const nextProjects = projects.map((proj) => {
        if (proj.id !== projectId) return proj;
        return {
          ...proj,
          milestones: proj.milestones.map((m) =>
            m.id === milestoneId ? { ...m, completed: !m.completed } : m,
          ),
        };
      });
      await saveProjects(session.uid, session.mode, nextProjects);
      setProjects(nextProjects);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save project milestone.');
    }
  };

  const handleAnalyzeGitHub = async (username: string) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('github');
      const readiness = calculateReadiness({ profile, roadmap, projects });
      const res = await analyzeGitHubPortfolio(
        {
          username,
          targetCareer: profile.targetCareer,
          missingSkills: readiness.skillGaps.map((g) => g.skill),
        },
        session.getIdToken,
      );
      await saveGitHubAnalysis(session.uid, session.mode, res);
      setGithubAnalysis(res);
      setStatusNotice(`Inspected public GitHub repositories for @${res.username}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'GitHub analysis failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRequestAdvice = async (question: string, useNemotron: boolean) => {
    if (!session || !profile || !roadmap) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('agent');
      const avgQuizScore =
        learnState.quizAttempts.length > 0
          ? Math.round(
              learnState.quizAttempts.reduce((s, a) => s + a.scorePct, 0) /
                learnState.quizAttempts.length,
            )
          : 0;
      const savedDeadlines = opportunitiesState.items
        .map((i) => i.deadline)
        .filter((d): d is string => Boolean(d))
        .sort();

      const res = await adviseStudentAgent(
        {
          profile: toProfileInput(profile),
          roadmap,
          studentQuestion: question,
          crossOsContext: {
            projectsSummary: {
              total: projects.length,
              completedMilestones: projects.reduce(
                (sum, p) => sum + p.milestones.filter((m) => m.completed).length,
                0,
              ),
              ...(githubAnalysis?.username ? { githubUsername: githubAnalysis.username } : {}),
              topLanguages: (githubAnalysis?.topLanguages ?? []).slice(0, 4).map((l) => l.language),
            },
            learningSummary: {
              quizAttemptsCount: learnState.quizAttempts.length,
              averageQuizScore: avgQuizScore,
              weakSkills: learnState.weakSkills.slice(0, 6),
            },
            opportunitiesSummary: {
              savedCount: opportunitiesState.items.length,
              ...(savedDeadlines[0] ? { nearestDeadline: savedDeadlines[0] } : {}),
              titles: opportunitiesState.items.slice(0, 4).map((i) => i.title),
            },
            identitySummary: {
              ...(identityState.resumeAnalysis
                ? {
                    heuristicResumeScore:
                      identityState.resumeAnalysis.heuristicCompatibilityScore,
                    topGap: identityState.resumeAnalysis.skillAndExperienceGaps[0],
                  }
                : {}),
              interviewFeedbackCount: identityState.interviewFeedbacks.length,
            },
            applicationsSummary: {
              total: jobsState.applications.length,
              interviewingCount: jobsState.applications.filter(
                (a) => a.status === 'interviewing',
              ).length,
              targetRoles: jobsState.applications.slice(0, 4).map((a) => a.roleTitle),
            },
          },
          useVerificationAgent: useNemotron,
        },
        session.getIdToken,
      );
      if (res.session.metrics) setLastMetrics(res.session.metrics);
      await saveAgentAdvice(session.uid, session.mode, res.session);
      setAgentAdvice(res.session);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Career agent request failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // --- Block 4 Portfolio Evidence ---
  const handleSaveProjectEvidence = async (
    projectId: string,
    evidenceUrl: string,
    evidenceNote: string,
  ) => {
    if (!session) return;
    setErrorBanner(null);
    try {
      assertSliceWritable('projects');
      if (evidenceUrl && !/^https:\/\//i.test(evidenceUrl)) {
        setErrorBanner('Portfolio evidence URL must start with https://');
        return;
      }
      const nextProjects = projects.map((proj) => {
        if (proj.id !== projectId) return proj;
        const next = { ...proj };
        if (evidenceUrl) next.evidenceUrl = evidenceUrl;
        else delete next.evidenceUrl;
        if (evidenceNote) next.evidenceNote = evidenceNote;
        else delete next.evidenceNote;
        return next;
      });
      await saveProjects(session.uid, session.mode, nextProjects);
      setProjects(nextProjects);
      setStatusNotice('Saved portfolio evidence to project blueprint.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save portfolio evidence.');
    }
  };

  // --- Block 3 Learn & Upskill Handlers ---
  const handleRequestPractice = async (skill: string, level: SkillLevel) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetchLearnPractice(
        { skill, level, targetCareer: profile.targetCareer },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setPracticeSession(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate skill quiz.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRecordQuizAttempt = async (attempt: QuizAttempt, markWeakSkill: boolean) => {
    if (!session) return;
    try {
      assertSliceWritable('learn');
      const nextWeak = markWeakSkill
        ? Array.from(new Set([attempt.skill, ...learnState.weakSkills])).slice(0, 12)
        : learnState.weakSkills.filter((s) => s !== attempt.skill);
      const nextLearn: LearnState = {
        quizAttempts: [attempt, ...learnState.quizAttempts].slice(0, 25),
        weakSkills: nextWeak,
        updatedAt: new Date().toISOString(),
      };
      await saveLearnState(session.uid, session.mode, nextLearn);
      setLearnState(nextLearn);
      setStatusNotice(`Saved ${attempt.skill} diagnostic score (${String(attempt.scorePct)}%).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save learning quiz score.');
    }
  };

  const handleRequestGroundedResources = async (skill: string) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await fetchLearnResources(
        { skill, targetCareer: profile.targetCareer },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setResourcesSession(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to fetch grounded resources.');
    } finally {
      setIsBusy(false);
    }
  };

  // --- Block 5 Opportunity Radar Handlers ---
  const handleDiscoverOpportunities = async (category: OpportunityCategory) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await discoverOpportunities(
        { category, targetCareer: profile.targetCareer, branch: profile.branch },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setLatestDiscovery(res);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Opportunity discovery failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveOpportunity = async (item: SavedOpportunity) => {
    if (!session) return;
    try {
      assertSliceWritable('opportunities');
      const nextState: OpportunitiesState = {
        items: [item, ...opportunitiesState.items.filter((i) => i.url !== item.url)].slice(0, 30),
        updatedAt: new Date().toISOString(),
      };
      await saveOpportunitiesState(session.uid, session.mode, nextState);
      setOpportunitiesState(nextState);
      setStatusNotice(`Saved opportunity: ${item.title}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save opportunity.');
    }
  };

  const handleUpdateOpportunityStatus = async (
    id: string,
    status: SavedOpportunity['status'],
  ) => {
    if (!session) return;
    try {
      assertSliceWritable('opportunities');
      const nextState: OpportunitiesState = {
        items: opportunitiesState.items.map((i) => (i.id === id ? { ...i, status } : i)),
        updatedAt: new Date().toISOString(),
      };
      await saveOpportunitiesState(session.uid, session.mode, nextState);
      setOpportunitiesState(nextState);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update opportunity status.');
    }
  };

  const handleDeleteOpportunity = async (id: string) => {
    if (!session) return;
    try {
      assertSliceWritable('opportunities');
      const nextState: OpportunitiesState = {
        items: opportunitiesState.items.filter((i) => i.id !== id),
        updatedAt: new Date().toISOString(),
      };
      await saveOpportunitiesState(session.uid, session.mode, nextState);
      setOpportunitiesState(nextState);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to remove opportunity.');
    }
  };

  // --- Block 6 Professional Identity Handlers ---
  const handleAnalyzeResume = async (resumeText: string) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('identity');
      const res = await analyzeResumeIdentity(
        {
          resumeText,
          targetCareer: profile.targetCareer,
          currentSkills: profile.currentSkills.map((s) => s.name),
          missingSkills,
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      const nextIdentity: IdentityState = {
        ...identityState,
        resumeAnalysis: res,
        updatedAt: new Date().toISOString(),
      };
      await saveIdentityState(session.uid, session.mode, nextIdentity);
      setIdentityState(nextIdentity);
      setStatusNotice('Completed heuristic resume & LinkedIn identity audit.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Resume analysis failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleGenerateInterviewQuestions = async () => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('identity');
      const res = await generateInterviewQuestions(
        { targetCareer: profile.targetCareer, missingSkills },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      const nextIdentity: IdentityState = {
        ...identityState,
        interviewQuestions: res.questions,
        updatedAt: new Date().toISOString(),
      };
      await saveIdentityState(session.uid, session.mode, nextIdentity);
      setIdentityState(nextIdentity);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate interview questions.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleEvaluateInterviewAnswer = async (question: string, studentAnswer: string) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('identity');
      const res = await evaluateInterviewAnswer(
        { targetCareer: profile.targetCareer, question, studentAnswer },
        session.getIdToken,
      );
      setLastMetrics(res.feedback.metrics);
      const nextIdentity: IdentityState = {
        ...identityState,
        interviewFeedbacks: [res.feedback, ...identityState.interviewFeedbacks].slice(0, 10),
        updatedAt: new Date().toISOString(),
      };
      await saveIdentityState(session.uid, session.mode, nextIdentity);
      setIdentityState(nextIdentity);
      setStatusNotice('Evaluated mock interview response.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Interview evaluation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // --- Block 7 Internship & Job Handlers ---
  const handleAnalyzeJob = async (payload: {
    roleTitle: string;
    companyOrOrg: string;
    jobDescription: string;
    postingUrl?: string;
  }) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      assertSliceWritable('jobs');
      const res = await analyzeJobDescription(
        { ...payload, profile: toProfileInput(profile) },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      const nextJobs: JobsState = {
        ...jobsState,
        lastAnalysis: res,
        updatedAt: new Date().toISOString(),
      };
      await saveJobsState(session.uid, session.mode, nextJobs);
      setJobsState(nextJobs);
      setStatusNotice('Analyzed job description & generated preparation plan.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Job description analysis failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveApplication = async (app: TrackedApplication) => {
    if (!session) return;
    try {
      assertSliceWritable('jobs');
      const nextJobs: JobsState = {
        ...jobsState,
        applications: [app, ...jobsState.applications].slice(0, 30),
        updatedAt: new Date().toISOString(),
      };
      await saveJobsState(session.uid, session.mode, nextJobs);
      setJobsState(nextJobs);
      setStatusNotice(`Tracking application: ${app.roleTitle} at ${app.companyOrOrg}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save application.');
    }
  };

  const handleUpdateApplicationStatus = async (id: string, status: ApplicationStatus) => {
    if (!session) return;
    try {
      assertSliceWritable('jobs');
      const nextJobs: JobsState = {
        ...jobsState,
        applications: jobsState.applications.map((a) =>
          a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a,
        ),
        updatedAt: new Date().toISOString(),
      };
      await saveJobsState(session.uid, session.mode, nextJobs);
      setJobsState(nextJobs);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update application status.');
    }
  };

  const handleDeleteApplication = async (id: string) => {
    if (!session) return;
    try {
      assertSliceWritable('jobs');
      const nextJobs: JobsState = {
        ...jobsState,
        applications: jobsState.applications.filter((a) => a.id !== id),
        updatedAt: new Date().toISOString(),
      };
      await saveJobsState(session.uid, session.mode, nextJobs);
      setJobsState(nextJobs);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete application.');
    }
  };

  const handleRespondToAgentChange = async (
    changeId: string,
    decision: 'accepted' | 'rejected',
  ) => {
    if (!session || !agentAdvice || !roadmap) return;
    setErrorBanner(null);

    try {
      const targetChange = agentAdvice.proposedChanges.find((c) => c.id === changeId);
      const updatedAdvice: AgentAdviceSession = {
        ...agentAdvice,
        proposedChanges: agentAdvice.proposedChanges.map((c) =>
          c.id === changeId ? { ...c, status: decision } : c,
        ),
      };

      if (decision === 'accepted' && targetChange) {
        let nextNodes: RoadmapNode[] = [...roadmap.nodes];
        const existingIds = new Set(nextNodes.map((n) => n.id));
        const removedTitles: string[] = [];

        if (targetChange.action === 'add_node' && targetChange.proposedNode?.title) {
          const deterministicSuffix = changeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
          const baseId = targetChange.proposedNode.id ?? `agent-node-${deterministicSuffix}`;
          const uniqueId = existingIds.has(baseId) ? `${baseId}-${deterministicSuffix}` : baseId;
          const added: RoadmapNode = {
            id: uniqueId,
            title: targetChange.proposedNode.title,
            description:
              targetChange.proposedNode.description ?? targetChange.rationale,
            horizon: roadmap.horizonDays === 30 ? '30_day' : '90_day',
            weekNumber: targetChange.proposedWeek ?? targetChange.proposedNode.weekNumber ?? 1,
            category: targetChange.proposedNode.category ?? 'core_skill',
            skillsTargeted: targetChange.proposedNode.skillsTargeted ?? [profile?.targetCareer ?? 'Core Skill'],
            estimatedHours: targetChange.proposedHours ?? targetChange.proposedNode.estimatedHours ?? 4,
            dependencies: targetChange.proposedNode.dependencies ?? [],
            status: 'available',
            dailyMissionSteps:
              targetChange.proposedNode.dailyMissionSteps ?? [
                { id: 'step-1', label: `Complete ${targetChange.proposedNode.title}`, done: false },
              ],
          };
          nextNodes.push(added);
        } else if (targetChange.action === 'replace_node' && targetChange.targetNodeId) {
          nextNodes = nextNodes.map((n) => {
            if (n.id !== targetChange.targetNodeId || n.status === 'completed') return n;
            removedTitles.push(n.title);
            return {
              ...n,
              title: targetChange.proposedNode?.title ?? n.title,
              description: targetChange.proposedNode?.description ?? targetChange.rationale,
              estimatedHours: targetChange.proposedHours ?? targetChange.proposedNode?.estimatedHours ?? n.estimatedHours,
              weekNumber: targetChange.proposedWeek ?? targetChange.proposedNode?.weekNumber ?? n.weekNumber,
              skillsTargeted: targetChange.proposedNode?.skillsTargeted ?? n.skillsTargeted,
              dailyMissionSteps: targetChange.proposedNode?.dailyMissionSteps ?? n.dailyMissionSteps,
            };
          });
        } else if (targetChange.targetNodeId) {
          nextNodes = nextNodes.map((n) => {
            if (n.id !== targetChange.targetNodeId || n.status === 'completed') return n;
            return {
              ...n,
              ...(targetChange.proposedHours ? { estimatedHours: targetChange.proposedHours } : {}),
              ...(targetChange.proposedWeek ? { weekNumber: targetChange.proposedWeek } : {}),
              ...(targetChange.proposedNode?.title ? { title: targetChange.proposedNode.title } : {}),
            };
          });
        }

        const normalized = normalizeAndValidateRoadmapGraph(
          nextNodes,
          roadmap.weeklyHoursBudget,
        );
        await persistRoadmap(
          {
            ...roadmap,
            nodes: normalized.nodes,
            adaptationHistory: [
              {
                id: `adapt-${String(Date.now())}`,
                timestamp: new Date().toISOString(),
                trigger: 'agent_patch' as const,
                explanation: `Student accepted AI Agent proposal: ${targetChange.rationale}`,
                preservedCompletedCount: normalized.nodes.filter((n) => n.status === 'completed')
                  .length,
                addedNodeTitles:
                  targetChange.action === 'add_node' && targetChange.proposedNode?.title
                    ? [targetChange.proposedNode.title]
                    : [],
                modifiedNodeTitles: targetChange.targetNodeId ? [targetChange.targetNodeId] : [],
                removedNodeTitles: removedTitles,
              },
              ...roadmap.adaptationHistory,
            ].slice(0, 30),
            updatedAt: new Date().toISOString(),
          },
          roadmap.updatedAt,
        );

        assertSliceWritable('agent');
        await saveAgentAdvice(session.uid, session.mode, updatedAdvice);
        setAgentAdvice(updatedAdvice);
        setStatusNotice('Accepted AI Agent patch and updated your roadmap.');
      } else if (decision === 'rejected') {
        assertSliceWritable('agent');
        await saveAgentAdvice(session.uid, session.mode, updatedAdvice);
        setAgentAdvice(updatedAdvice);
        setStatusNotice('Rejected proposed roadmap patch.');
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to apply AI agent decision.');
    }
  };

  const handleFetchLiveTrends = async () => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const trends = await fetchLiveCareerTrends(
        { targetCareer: profile.targetCareer, branch: profile.branch },
        session.getIdToken,
      );
      setLastMetrics(trends.metrics);
      setLiveTrends(trends);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to fetch grounded career trends.',
      );
    } finally {
      setIsBusy(false);
    }
  };

  const missingSkills = useMemo(
    () =>
      profile
        ? calculateReadiness({ profile, roadmap, projects }).skillGaps.map((g) => g.skill)
        : [],
    [profile, roadmap, projects],
  );

  if (!isInitializing && !session) {
    return (
      <main
        id="main-content"
        className="min-h-screen bg-[#090A0D] text-[#EDF0F5] flex items-center justify-center p-6"
      >
        <div
          role="alert"
          className="max-w-lg w-full rounded-xl border border-[#E04F67] bg-[#12141A] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 text-[#FF99AA] font-display text-lg font-bold">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Firebase Session Initialization Blocked
          </div>
          <p className="text-sm text-[#A6B0C0] leading-relaxed">
            {errorBanner ??
              'Unable to establish an anonymous Firebase session. Ensure Anonymous Authentication is enabled in Firebase Console (Authentication -> Sign-in method -> Anonymous).'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-medium"
          >
            Retry Session Connection
          </button>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      sessionMode={session?.mode ?? 'firebase'}
      uid={session?.uid ?? 'initializing'}
      health={health}
      lastMetrics={lastMetrics}
      hasProfile={Boolean(profile)}
    >
      {blockedSlices.length > 0 && session && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-lg border border-amber-500/70 bg-amber-950/30 text-xs sm:text-sm text-amber-100 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            Cloud read error protected sections: <strong>{blockedSlices.join(', ')}</strong>.
            Retry sync before saving new changes.
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setIsBusy(true);
              void hydrateWorkspace(session)
                .then((res) => {
                  if (res.failedSlices.length === 0 && res.corruptedSlices.length === 0) {
                    setErrorBanner(null);
                    setStatusNotice('Cloud workspace synchronized cleanly.');
                  }
                })
                .catch((err: unknown) => {
                  setErrorBanner(err instanceof Error ? err.message : 'Retry sync failed.');
                })
                .finally(() => setIsBusy(false));
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-300 hover:bg-amber-200 text-[#090A0D] text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Cloud Sync
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-lg border border-[#E04F67] bg-[#9E1B32]/20 text-xs sm:text-sm text-[#FFD6DD] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-[#FF99AA] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 p-3 rounded-lg border border-emerald-700/60 bg-emerald-950/30 text-xs sm:text-sm text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {isBusy && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 px-3.5 py-2 rounded-lg border border-[#2A2F3D] bg-[#12141A] text-xs font-mono-tech text-[#A6B0C0] inline-flex items-center gap-2"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E04F67]" aria-hidden="true" />
          Executing AI intelligence request…
        </div>
      )}

      {activeTab === 'command' && (
        <CommandCenter
          profile={profile}
          roadmap={roadmap}
          projects={projects}
          liveTrends={liveTrends}
          learnAttemptsCount={learnState.quizAttempts.length}
          savedOpportunitiesCount={opportunitiesState.items.length}
          resumeScore={identityState.resumeAnalysis?.heuristicCompatibilityScore}
          applicationsCount={jobsState.applications.length}
          isBusy={isBusy || isInitializing}
          onNavigate={setActiveTab}
          onGenerateRoadmap={handleGenerateRoadmap}
          onToggleMissionStep={handleToggleMissionStep}
          onFetchLiveTrends={handleFetchLiveTrends}
        />
      )}

      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="p-8 rounded-xl border border-[#2A2F3D] bg-[#12141A] text-sm font-mono-tech text-[#A6B0C0] flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#E04F67]" aria-hidden="true" />
              Loading module…
            </div>
          }
        >
          {activeTab === 'profile' && (
            <ProfileIntake
              existingProfile={profile}
              isBusy={isBusy}
              onSaveProfileOnly={handleSaveProfileOnly}
              onAnalyzeAndSave={handleAnalyzeAndSave}
              onApplyRecommendation={handleApplyRecommendation}
            />
          )}

          {activeTab === 'roadmap' && profile && (
            <SkillTreeView
              roadmap={roadmap}
              weeklyHoursAvailable={profile.weeklyHoursAvailable}
              isBusy={isBusy}
              onGenerateRoadmap={handleGenerateRoadmap}
              onUpdateNodeStatus={handleUpdateNodeStatus}
              onToggleMissionStep={handleToggleMissionStep}
              onQuickRecalculate={handleQuickRecalculate}
            />
          )}

          {activeTab === 'learn' && profile && (
            <LearnUpskillModule
              profile={profile}
              roadmap={roadmap}
              learnState={learnState}
              practiceSession={practiceSession}
              resourcesSession={resourcesSession}
              isBusy={isBusy}
              onToggleMissionStep={handleToggleMissionStep}
              onRequestPractice={handleRequestPractice}
              onRecordQuizAttempt={handleRecordQuizAttempt}
              onRequestGroundedResources={handleRequestGroundedResources}
            />
          )}

          {activeTab === 'twin' && profile && (
            <CareerDigitalTwin
              profile={profile}
              roadmap={roadmap}
              projects={projects}
              simulatedRoadmap={simulatedRoadmap}
              simulatedScenario={simScenario}
              simulatedVerificationNotes={simVerificationNotes}
              isBusy={isBusy}
              onSimulate={handleSimulateTwin}
              onCommitSimulation={handleCommitSimulation}
              onDiscardSimulation={() => {
                setSimulatedRoadmap(null);
                setSimScenario(null);
                setSimVerificationNotes(undefined);
              }}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'projects' && profile && (
            <ProjectIntelligence
              profile={profile}
              projects={projects}
              githubAnalysis={githubAnalysis}
              missingSkills={missingSkills}
              isBusy={isBusy}
              onGenerateProjects={handleGenerateProjects}
              onToggleMilestone={handleToggleProjectMilestone}
              onSaveProjectEvidence={handleSaveProjectEvidence}
              onAnalyzeGitHub={handleAnalyzeGitHub}
            />
          )}

          {activeTab === 'radar' && profile && (
            <OpportunityRadarModule
              profile={profile}
              opportunitiesState={opportunitiesState}
              latestDiscovery={latestDiscovery}
              isBusy={isBusy}
              onDiscover={handleDiscoverOpportunities}
              onSaveOpportunity={handleSaveOpportunity}
              onUpdateStatus={handleUpdateOpportunityStatus}
              onDeleteOpportunity={handleDeleteOpportunity}
            />
          )}

          {activeTab === 'identity' && profile && (
            <ProfessionalIdentityModule
              profile={profile}
              identityState={identityState}
              missingSkills={missingSkills}
              isBusy={isBusy}
              onAnalyzeResume={handleAnalyzeResume}
              onGenerateInterviewQuestions={handleGenerateInterviewQuestions}
              onEvaluateInterviewAnswer={handleEvaluateInterviewAnswer}
            />
          )}

          {activeTab === 'jobs' && profile && (
            <InternshipJobModule
              profile={profile}
              jobsState={jobsState}
              isBusy={isBusy}
              onAnalyzeJob={handleAnalyzeJob}
              onSaveApplication={handleSaveApplication}
              onUpdateApplicationStatus={handleUpdateApplicationStatus}
              onDeleteApplication={handleDeleteApplication}
            />
          )}

          {activeTab === 'agent' && profile && (
            <CareerAgentPanel
              profile={profile}
              roadmap={roadmap}
              advice={agentAdvice}
              connectedSummary={[
                `Skills: ${String(profile.currentSkills.length)}`,
                `Quizzes: ${String(learnState.quizAttempts.length)}`,
                `Projects: ${String(projects.length)}`,
                `Opportunities: ${String(opportunitiesState.items.length)}`,
                `Applications: ${String(jobsState.applications.length)}`,
              ]}
              isBusy={isBusy}
              onRequestAdvice={handleRequestAdvice}
              onRespondToChange={handleRespondToAgentChange}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}
