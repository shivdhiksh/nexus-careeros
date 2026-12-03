import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  calculateReadiness,
  normalizeAndValidateRoadmapGraph,
  type AdaptiveRoadmap,
  type AgentAdviceSession,
  type AIMetrics,
  type CareerRecommendation,
  type DigitalTwinScenarioInput,
  type GitHubPortfolioAnalysis,
  type LiveCareerIntelligence,
  type ProjectBlueprint,
  type RoadmapNode,
  type RoadmapNodeStatus,
  type StudentProfile,
  type StudentProfileInput,
} from '@nexus/shared';
import { AlertCircle, Loader2 } from 'lucide-react';
import { AppShell, type ActiveTabId } from './components/layout/AppShell';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { CommandCenter } from './components/command/CommandCenter';
import {
  adviseStudentAgent,
  analyzeGitHubPortfolio,
  analyzeStudentProfile,
  fetchLiveCareerTrends,
  fetchSystemHealth,
  generateAdaptiveRoadmap,
  recalculateAdaptiveRoadmap,
  recommendProjects,
  type SystemHealthStatus,
} from './lib/api';
import { initializeAnonymousSession, type SessionIdentity } from './lib/firebase';
import {
  loadUserWorkspace,
  saveActiveRoadmap,
  saveAgentAdvice,
  saveGitHubAnalysis,
  saveProjects,
  saveStudentProfile,
} from './lib/storage';

const ProfileIntake = lazy(() =>
  import('./components/profile/ProfileIntake').then((m) => ({ default: m.ProfileIntake })),
);
const SkillTreeView = lazy(() =>
  import('./components/roadmap/SkillTreeView').then((m) => ({ default: m.SkillTreeView })),
);
const CareerDigitalTwin = lazy(() =>
  import('./components/twin/CareerDigitalTwin').then((m) => ({ default: m.CareerDigitalTwin })),
);
const ProjectIntelligence = lazy(() =>
  import('./components/projects/ProjectIntelligence').then((m) => ({
    default: m.ProjectIntelligence,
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
  };
}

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

  const [simulatedRoadmap, setSimulatedRoadmap] = useState<AdaptiveRoadmap | null>(null);
  const [simScenario, setSimScenario] = useState<DigitalTwinScenarioInput | null>(null);
  const [simVerificationNotes, setSimVerificationNotes] = useState<string | undefined>(undefined);

  const [lastMetrics, setLastMetrics] = useState<AIMetrics | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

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

        const workspace = await loadUserWorkspace(identity.uid, identity.mode);
        if (isCancelled()) return;
        setProfile(workspace.profile);
        setRoadmap(workspace.roadmap);
        setProjects(workspace.projects);
        setAgentAdvice(workspace.agentAdvice);
        setGithubAnalysis(workspace.githubAnalysis);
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

  const persistProfile = useCallback(
    async (next: StudentProfile) => {
      if (!session) return;
      setProfile(next);
      await saveStudentProfile(session.uid, session.mode, next);
    },
    [session],
  );

  const persistRoadmap = useCallback(
    async (next: AdaptiveRoadmap) => {
      if (!session) return;
      setRoadmap(next);
      await saveActiveRoadmap(session.uid, session.mode, next);
    },
    [session],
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
      const res = await generateAdaptiveRoadmap(
        { profile: toProfileInput(profile), horizonDays },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      await persistRoadmap(res.roadmap);
      setStatusNotice(`Generated ${String(horizonDays)}-day adaptive skill tree.`);
      setActiveTab('roadmap');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to generate roadmap.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleToggleMissionStep = async (nodeId: string, stepId: string) => {
    if (!roadmap) return;
    try {
      const updatedNodes = roadmap.nodes.map((node) => {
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

        return {
          ...node,
          dailyMissionSteps: steps,
          status: nextStatus,
          ...(nextStatus === 'completed'
            ? { completedAt: node.completedAt ?? new Date().toISOString() }
            : { completedAt: undefined }),
        };
      });

      const normalized = normalizeAndValidateRoadmapGraph(
        updatedNodes,
        roadmap.weeklyHoursBudget,
      );
      await persistRoadmap({
        ...roadmap,
        nodes: normalized.nodes,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update mission progress.');
    }
  };

  const handleUpdateNodeStatus = async (nodeId: string, status: RoadmapNodeStatus) => {
    if (!roadmap) return;
    try {
      const updatedNodes = roadmap.nodes.map((node) => {
        if (node.id !== nodeId || node.status === 'locked') return node;
        return {
          ...node,
          status,
          ...(status === 'completed'
            ? {
                completedAt: new Date().toISOString(),
                dailyMissionSteps: node.dailyMissionSteps.map((s) => ({ ...s, done: true })),
              }
            : { completedAt: undefined }),
        };
      });

      const normalized = normalizeAndValidateRoadmapGraph(
        updatedNodes,
        roadmap.weeklyHoursBudget,
      );
      await persistRoadmap({
        ...roadmap,
        nodes: normalized.nodes,
        updatedAt: new Date().toISOString(),
      });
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
      const simInput: StudentProfileInput = {
        ...toProfileInput(profile),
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
      setLastMetrics(res.metrics);
      setSimScenario(scenario);
      setSimulatedRoadmap(res.roadmap);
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
      await persistProfile({
        ...profile,
        weeklyHoursAvailable: simScenario.weeklyHoursAvailable,
        targetCareer: simScenario.targetCareer,
        requiredSkillsForTarget: careerChanged ? [] : profile.requiredSkillsForTarget,
        constraints: simScenario.constraints,
        ...(simScenario.targetCompletionDate
          ? { targetCompletionDate: simScenario.targetCompletionDate }
          : {}),
        updatedAt: new Date().toISOString(),
      });
      await persistRoadmap(simulatedRoadmap);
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
      const readiness = calculateReadiness({ profile, roadmap, projects });
      const res = await recommendProjects(
        {
          profile: toProfileInput(profile),
          missingSkills: readiness.skillGaps.map((g) => g.skill),
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setProjects(res.projects);
      await saveProjects(session.uid, session.mode, res.projects);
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
      const nextProjects = projects.map((proj) => {
        if (proj.id !== projectId) return proj;
        return {
          ...proj,
          milestones: proj.milestones.map((m) =>
            m.id === milestoneId ? { ...m, completed: !m.completed } : m,
          ),
        };
      });
      setProjects(nextProjects);
      await saveProjects(session.uid, session.mode, nextProjects);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save project milestone.');
    }
  };

  const handleAnalyzeGitHub = async (username: string) => {
    if (!session || !profile) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const readiness = calculateReadiness({ profile, roadmap, projects });
      const res = await analyzeGitHubPortfolio(
        {
          username,
          targetCareer: profile.targetCareer,
          missingSkills: readiness.skillGaps.map((g) => g.skill),
        },
        session.getIdToken,
      );
      setGithubAnalysis(res);
      await saveGitHubAnalysis(session.uid, session.mode, res);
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
      const res = await adviseStudentAgent(
        {
          profile: toProfileInput(profile),
          roadmap,
          studentQuestion: question,
          useVerificationAgent: useNemotron,
        },
        session.getIdToken,
      );
      if (res.session.metrics) setLastMetrics(res.session.metrics);
      setAgentAdvice(res.session);
      await saveAgentAdvice(session.uid, session.mode, res.session);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Career agent request failed.');
    } finally {
      setIsBusy(false);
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
      setAgentAdvice(updatedAdvice);
      await saveAgentAdvice(session.uid, session.mode, updatedAdvice);

      if (decision === 'accepted' && targetChange) {
        let nextNodes: RoadmapNode[] = [...roadmap.nodes];
        const existingIds = new Set(nextNodes.map((n) => n.id));
        const removedTitles: string[] = [];

        if (targetChange.action === 'add_node' && targetChange.proposedNode?.title) {
          const baseId = targetChange.proposedNode.id ?? `agent-node-${String(Date.now())}`;
          const uniqueId = existingIds.has(baseId) ? `${baseId}-${String(Date.now())}` : baseId;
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
        await persistRoadmap({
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
        });
        setStatusNotice('Accepted AI Agent patch and updated your roadmap.');
      } else if (decision === 'rejected') {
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

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-[#090A0D] text-[#EDF0F5] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 font-mono-tech text-sm text-[#A6B0C0]">
          <Loader2 className="h-5 w-5 animate-spin text-[#E04F67]" aria-hidden="true" />
          Initializing NEXUS AI Autonomous Session…
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#090A0D] text-[#EDF0F5] flex items-center justify-center p-6">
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
      </div>
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      sessionMode={session.mode}
      uid={session.uid}
      health={health}
      lastMetrics={lastMetrics}
      hasProfile={Boolean(profile)}
    >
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
          isBusy={isBusy}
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

          {activeTab === 'twin' && profile && (
            <CareerDigitalTwin
              profile={profile}
              roadmap={roadmap}
              projects={projects}
              simulatedRoadmap={simulatedRoadmap}
              simulatedVerificationNotes={simVerificationNotes}
              isBusy={isBusy}
              onSimulate={handleSimulateTwin}
              onCommitSimulation={handleCommitSimulation}
              onDiscardSimulation={() => {
                setSimulatedRoadmap(null);
                setSimScenario(null);
                setSimVerificationNotes(undefined);
              }}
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
              onAnalyzeGitHub={handleAnalyzeGitHub}
            />
          )}

          {activeTab === 'agent' && profile && (
            <CareerAgentPanel
              profile={profile}
              roadmap={roadmap}
              advice={agentAdvice}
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
