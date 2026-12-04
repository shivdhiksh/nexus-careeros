import { useCallback, useRef, useState } from 'react';
import {
  calculateReadiness,
  type AdaptiveRoadmap,
  type AgentAdviceSession,
  type ApplicationStatus,
  type CareerRecommendation,
  type DigitalTwinScenarioInput,
  type IdentityState,
  type JobsState,
  type LearnPracticeResponse,
  type LearnResourcesResponse,
  type LearnState,
  type LiveCareerIntelligence,
  type OpportunitiesState,
  type OpportunityCategory,
  type OpportunityDiscoverResponse,
  type QuizAttempt,
  type RoadmapNodeStatus,
  type SavedOpportunity,
  type SkillLevel,
  type StudentProfile,
  type StudentProfileInput,
  type TrackedApplication,
} from '@nexus/shared';
import type { ActiveTabId } from '../components/layout/AppShell';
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
  generateAdaptiveRoadmap,
  generateInterviewQuestions,
  recalculateAdaptiveRoadmap,
  recommendProjects,
} from '../lib/api';
import {
  CloudSyncPendingError,
  clearProfileDraft,
  mergeConcurrentProfiles,
  mergeConcurrentRoadmaps,
  readLocalSlice,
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
} from '../lib/storage';
import {
  applyAgentProposalToRoadmap,
  applyScenarioToProfile,
  buildAgentCrossOsContext,
  toProfileInput,
  toggleRoadmapMissionStep,
  updateRoadmapNodeStatus,
  withTargetCompletionDate,
} from '../utils/roadmapState';
import { buildDeterministicStarterRoadmap } from '../utils/starterRoadmap';
import { AdaptiveRoadmapSchema, StudentProfileSchema } from '@nexus/shared';
import type { useWorkspaceSession } from './useWorkspaceSession';

type WorkspaceSessionState = ReturnType<typeof useWorkspaceSession>;

/**
 * Coordinates all user-triggered mutations and AI workflows across the 8 CareerOS modules,
 * reusing shared busy/guard helpers and transactional persistence queues.
 */
export function useCareerOsHandlers(
  ws: WorkspaceSessionState,
  setActiveTab: (tab: ActiveTabId) => void,
) {
  const [liveTrends, setLiveTrends] = useState<LiveCareerIntelligence | null>(null);
  const [practiceSession, setPracticeSession] = useState<LearnPracticeResponse | null>(null);
  const [resourcesSession, setResourcesSession] = useState<LearnResourcesResponse | null>(null);
  const [latestDiscovery, setLatestDiscovery] = useState<OpportunityDiscoverResponse | null>(null);

  const [simulatedRoadmap, setSimulatedRoadmap] = useState<AdaptiveRoadmap | null>(null);
  const [simScenario, setSimScenario] = useState<DigitalTwinScenarioInput | null>(null);
  const [simVerificationNotes, setSimVerificationNotes] = useState<string | undefined>(undefined);
  const [aiGenerationFailed, setAiGenerationFailed] = useState(false);

  const roadmapRef = useRef<AdaptiveRoadmap | null>(null);
  roadmapRef.current = ws.roadmap;

  const {
    session,
    profile,
    roadmap,
    projects,
    agentAdvice,
    githubAnalysis,
    learnState,
    opportunitiesState,
    identityState,
    jobsState,
    pendingSyncSlices,
    setPendingSyncSlices,
    assertSliceWritable,
    runBusyAction,
    runGuardedAction,
    setProfile,
    setRoadmap,
    setProjects,
    setAgentAdvice,
    setGithubAnalysis,
    setLearnState,
    setOpportunitiesState,
    setIdentityState,
    setJobsState,
    setLastMetrics,
    setErrorBanner,
    setStatusNotice,
  } = ws;

  const persistProfile = useCallback(
    async (next: StudentProfile): Promise<'synced' | 'sync_pending'> => {
      if (!session) return 'synced';
      assertSliceWritable('profile');
      try {
        await saveStudentProfile(session.uid, session.mode, next);
        setProfile(next);
        clearProfileDraft(session.uid);
        setPendingSyncSlices((prev) => prev.filter((s) => s !== 'profile'));
        return 'synced';
      } catch (err) {
        if (err instanceof CloudSyncPendingError) {
          setProfile(next);
          clearProfileDraft(session.uid);
          setPendingSyncSlices((prev) => (prev.includes('profile') ? prev : [...prev, 'profile']));
          setErrorBanner(err.message);
          return 'sync_pending';
        }
        throw err;
      }
    },
    [session, assertSliceWritable, setProfile, setPendingSyncSlices, setErrorBanner],
  );

  const persistRoadmap = useCallback(
    async (next: AdaptiveRoadmap, expectedUpdatedAt?: string) => {
      if (!session) return;
      assertSliceWritable('roadmap');
      try {
        const saved = await saveActiveRoadmap(session.uid, session.mode, next, expectedUpdatedAt);
        setRoadmap(saved);
        setPendingSyncSlices((prev) => prev.filter((s) => s !== 'roadmap'));
        return saved;
      } catch (err) {
        if (err instanceof CloudSyncPendingError) {
          setRoadmap(next);
          setPendingSyncSlices((prev) => (prev.includes('roadmap') ? prev : [...prev, 'roadmap']));
          setErrorBanner(err.message);
          return next;
        }
        throw err;
      }
    },
    [session, assertSliceWritable, setRoadmap, setPendingSyncSlices, setErrorBanner],
  );

  const persistTypedSlice = useCallback(
    async <T>(params: {
      slice: WorkspaceSlice;
      nextState: T;
      save: (uid: string, mode: 'firebase' | 'local-session', state: T) => Promise<void>;
      apply: (state: T) => void;
      notice?: string;
    }) => {
      if (!session) return;
      assertSliceWritable(params.slice);
      await params.save(session.uid, session.mode, params.nextState);
      params.apply(params.nextState);
      if (params.notice) setStatusNotice(params.notice);
    },
    [session, assertSliceWritable, setStatusNotice],
  );

  const handleSaveProfileOnly = async (input: StudentProfileInput) => {
    if (!session) return;
    setStatusNotice(null);
    await runGuardedAction(async () => {
      const careerChanged = profile ? profile.targetCareer !== input.targetCareer : true;
      const outcome = await persistProfile({
        ...input,
        uid: session.uid,
        careerRecommendations: profile?.careerRecommendations ?? [],
        requiredSkillsForTarget: careerChanged ? [] : (profile?.requiredSkillsForTarget ?? []),
        updatedAt: new Date().toISOString(),
      });
      setStatusNotice(
        outcome === 'sync_pending'
          ? 'Profile saved locally (cloud sync pending).'
          : 'Student profile saved.',
      );
      if (outcome === 'synced') {
        setActiveTab('command');
      }
    }, 'Failed to save student profile.');
  };

  const handleAnalyzeAndSave = async (input: StudentProfileInput) => {
    if (!session) return;
    setStatusNotice(null);
    await runBusyAction(async () => {
      try {
        const analysis = await analyzeStudentProfile(input, session.getIdToken);
        setLastMetrics(analysis.metrics);
        const outcome = await persistProfile({
          ...input,
          uid: session.uid,
          careerRecommendations: analysis.careerRecommendations,
          requiredSkillsForTarget: analysis.requiredSkillsForTarget,
          updatedAt: new Date().toISOString(),
        });
        setStatusNotice(
          outcome === 'sync_pending'
            ? 'Career recommendations updated; profile saved locally (cloud sync pending).'
            : 'Profile saved and career fit recommendations updated by Gemini.',
        );
      } catch (err) {
        // Persist profile even if AI endpoint fails so user edits are never lost.
        const careerChanged = profile ? profile.targetCareer !== input.targetCareer : true;
        await persistProfile({
          ...input,
          uid: session.uid,
          careerRecommendations: profile?.careerRecommendations ?? [],
          requiredSkillsForTarget: careerChanged ? [] : (profile?.requiredSkillsForTarget ?? []),
          updatedAt: new Date().toISOString(),
        });
        throw new Error(
          err instanceof Error
            ? `Profile saved, but career analysis failed: ${err.message}`
            : 'Profile saved, but AI career analysis failed.',
        );
      }
    }, 'Failed to save student profile.');
  };

  const handleApplyRecommendation = async (rec: CareerRecommendation) => {
    if (!profile) return;
    await runGuardedAction(async () => {
      await persistProfile({
        ...profile,
        targetCareer: rec.role,
        requiredSkillsForTarget: [],
        updatedAt: new Date().toISOString(),
      });
      setStatusNotice(`Target track updated to ${rec.role}.`);
    }, 'Failed to update target career track.');
  };

  const handleGenerateRoadmap = async (horizonDays: 30 | 90) => {
    if (!session || !profile) return;
    setStatusNotice(null);
    setAiGenerationFailed(false);
    await runBusyAction(async () => {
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
        const nextRoadmap = existing ? mergeConcurrentRoadmaps(res.roadmap, existing) : res.roadmap;
        await persistRoadmap(nextRoadmap, existing?.updatedAt);
        setStatusNotice(`Generated ${String(horizonDays)}-day adaptive skill tree.`);
        setActiveTab('roadmap');
      } catch (err) {
        setAiGenerationFailed(true);
        throw err;
      }
    }, 'Failed to generate roadmap.');
  };

  const handleLoadStarterRoadmap = async (horizonDays: 30 | 90) => {
    if (!session || !profile) return;
    setStatusNotice(null);
    await runGuardedAction(async () => {
      const existing = roadmapRef.current;
      const starter = buildDeterministicStarterRoadmap(profile, horizonDays);
      const nextRoadmap = existing ? mergeConcurrentRoadmaps(starter, existing) : starter;
      await persistRoadmap(nextRoadmap, existing?.updatedAt);
      setAiGenerationFailed(false);
      setStatusNotice(
        `Loaded offline ${String(horizonDays)}-day deterministic starter template (non-AI fallback).`,
      );
      setActiveTab('roadmap');
    }, 'Failed to initialize offline starter plan.');
  };

  const handleToggleMissionStep = async (nodeId: string, stepId: string) => {
    const current = roadmapRef.current;
    if (!current) return;
    await runGuardedAction(async () => {
      await persistRoadmap(toggleRoadmapMissionStep(current, nodeId, stepId), current.updatedAt);
    }, 'Failed to update mission progress.');
  };

  const handleUpdateNodeStatus = async (nodeId: string, status: RoadmapNodeStatus) => {
    const current = roadmapRef.current;
    if (!current) return;
    await runGuardedAction(async () => {
      await persistRoadmap(updateRoadmapNodeStatus(current, nodeId, status), current.updatedAt);
    }, 'Failed to update milestone status.');
  };

  const handleQuickRecalculate = async (newHours: number, reason: string, useNemotron: boolean) => {
    if (!session || !profile || !roadmap) return;
    setStatusNotice(null);
    await runBusyAction(async () => {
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
      await persistRoadmap(res.roadmap, roadmap.updatedAt);
      setStatusNotice(
        `Roadmap recalculated (${String(res.adaptationRecord.preservedCompletedCount)} completed milestones preserved).`,
      );
    }, 'Roadmap recalculation failed.');
  };

  const handleSimulateTwin = async (scenario: DigitalTwinScenarioInput, useNemotron: boolean) => {
    if (!session || !profile || !roadmap) return;
    await runBusyAction(async () => {
      const baseInput = toProfileInput(profile);
      if (!scenario.targetCompletionDate) delete baseInput.targetCompletionDate;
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
      setLastMetrics(res.metrics);
      setSimScenario(scenario);
      setSimulatedRoadmap(withTargetCompletionDate(res.roadmap, scenario.targetCompletionDate));
      setSimVerificationNotes(res.verificationNotes);
    }, 'Digital Twin simulation failed.');
  };

  const handleCommitSimulation = async () => {
    if (!profile || !simulatedRoadmap || !simScenario) return;
    await runGuardedAction(async () => {
      const nextProfile = applyScenarioToProfile(profile, simScenario);
      const nextRoadmap = withTargetCompletionDate(
        simulatedRoadmap,
        simScenario.targetCompletionDate,
      );
      await persistRoadmap(nextRoadmap, roadmap?.updatedAt);
      await persistProfile(nextProfile);
      setSimulatedRoadmap(null);
      setSimScenario(null);
      setSimVerificationNotes(undefined);
      setStatusNotice('Digital Twin simulation committed to your active roadmap.');
    }, 'Failed to commit simulation.');
  };

  const handleGenerateProjects = async () => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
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
      await persistTypedSlice({
        slice: 'projects',
        nextState: res.projects,
        save: saveProjects,
        apply: setProjects,
        notice: 'Project blueprints updated for your skill gaps.',
      });
    }, 'Failed to recommend projects.');
  };

  const handleToggleProjectMilestone = async (projectId: string, milestoneId: string) => {
    await runGuardedAction(async () => {
      const nextProjects = projects.map((proj) =>
        proj.id !== projectId
          ? proj
          : {
              ...proj,
              milestones: proj.milestones.map((m) =>
                m.id === milestoneId ? { ...m, completed: !m.completed } : m,
              ),
            },
      );
      await persistTypedSlice({
        slice: 'projects',
        nextState: nextProjects,
        save: saveProjects,
        apply: setProjects,
      });
    }, 'Failed to save project milestone.');
  };

  const handleSaveProjectEvidence = async (
    projectId: string,
    evidenceUrl: string,
    evidenceNote: string,
  ) => {
    await runGuardedAction(async () => {
      if (evidenceUrl && !/^https:\/\//i.test(evidenceUrl)) {
        throw new Error('Portfolio evidence URL must start with https://');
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
      await persistTypedSlice({
        slice: 'projects',
        nextState: nextProjects,
        save: saveProjects,
        apply: setProjects,
        notice: 'Saved portfolio evidence to project blueprint.',
      });
    }, 'Failed to save portfolio evidence.');
  };

  const handleAnalyzeGitHub = async (username: string) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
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
      await persistTypedSlice({
        slice: 'github',
        nextState: res,
        save: saveGitHubAnalysis,
        apply: setGithubAnalysis,
        notice: `Inspected public GitHub repositories for @${res.username}.`,
      });
    }, 'GitHub analysis failed.');
  };

  const handleRequestAdvice = async (question: string, useNemotron: boolean) => {
    if (!session || !profile || !roadmap) return;
    await runBusyAction(async () => {
      assertSliceWritable('agent');
      const res = await adviseStudentAgent(
        {
          profile: toProfileInput(profile),
          roadmap,
          studentQuestion: question,
          crossOsContext: buildAgentCrossOsContext({
            projects,
            githubAnalysis,
            learnState,
            opportunitiesState,
            identityState,
            jobsState,
          }),
          useVerificationAgent: useNemotron,
        },
        session.getIdToken,
      );
      if (res.session.metrics) setLastMetrics(res.session.metrics);
      await persistTypedSlice({
        slice: 'agent',
        nextState: res.session,
        save: saveAgentAdvice,
        apply: setAgentAdvice,
      });
    }, 'Career agent request failed.');
  };

  const handleRespondToAgentChange = async (
    changeId: string,
    decision: 'accepted' | 'rejected',
  ) => {
    const currentRoadmap = roadmapRef.current;
    if (!session || !agentAdvice || !currentRoadmap) return;
    await runGuardedAction(async () => {
      const targetChange = agentAdvice.proposedChanges.find((c) => c.id === changeId);
      const updatedAdvice: AgentAdviceSession = {
        ...agentAdvice,
        proposedChanges: agentAdvice.proposedChanges.map((c) =>
          c.id === changeId ? { ...c, status: decision } : c,
        ),
      };

      if (decision === 'accepted' && targetChange) {
        const nextRoadmap = applyAgentProposalToRoadmap({
          roadmap: currentRoadmap,
          targetCareer: profile?.targetCareer ?? 'Core Skill',
          changeId,
          targetChange,
        });
        await persistRoadmap(nextRoadmap, currentRoadmap.updatedAt);
        await persistTypedSlice({
          slice: 'agent',
          nextState: updatedAdvice,
          save: saveAgentAdvice,
          apply: setAgentAdvice,
          notice: 'Accepted AI Agent patch and updated your roadmap.',
        });
      } else if (decision === 'rejected') {
        await persistTypedSlice({
          slice: 'agent',
          nextState: updatedAdvice,
          save: saveAgentAdvice,
          apply: setAgentAdvice,
          notice: 'Rejected proposed roadmap patch.',
        });
      }
    }, 'Failed to apply AI agent decision.');
  };

  const handleRequestPractice = async (skill: string, level: SkillLevel) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      const res = await fetchLearnPractice(
        { skill, level, targetCareer: profile.targetCareer },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setPracticeSession(res);
    }, 'Failed to generate skill quiz.');
  };

  const handleRecordQuizAttempt = async (attempt: QuizAttempt, markWeakSkill: boolean) => {
    await runGuardedAction(async () => {
      const nextWeak = markWeakSkill
        ? Array.from(new Set([attempt.skill, ...learnState.weakSkills])).slice(0, 12)
        : learnState.weakSkills.filter((s) => s !== attempt.skill);
      const nextLearn: LearnState = {
        quizAttempts: [attempt, ...learnState.quizAttempts].slice(0, 25),
        weakSkills: nextWeak,
        updatedAt: new Date().toISOString(),
      };
      await persistTypedSlice({
        slice: 'learn',
        nextState: nextLearn,
        save: saveLearnState,
        apply: setLearnState,
        notice: `Saved ${attempt.skill} diagnostic score (${String(attempt.scorePct)}%).`,
      });
    }, 'Failed to save learning quiz score.');
  };

  const handleRequestGroundedResources = async (skill: string) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      const res = await fetchLearnResources(
        { skill, targetCareer: profile.targetCareer },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setResourcesSession(res);
    }, 'Failed to fetch grounded resources.');
  };

  const handleDiscoverOpportunities = async (category: OpportunityCategory) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      const res = await discoverOpportunities(
        { category, targetCareer: profile.targetCareer, branch: profile.branch },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      setLatestDiscovery(res);
    }, 'Opportunity discovery failed.');
  };

  const updateOpportunities = async (items: SavedOpportunity[], notice?: string) => {
    await runGuardedAction(async () => {
      const nextState: OpportunitiesState = { items, updatedAt: new Date().toISOString() };
      await persistTypedSlice({
        slice: 'opportunities',
        nextState,
        save: saveOpportunitiesState,
        apply: setOpportunitiesState,
        ...(notice ? { notice } : {}),
      });
    }, 'Failed to update saved opportunities.');
  };

  const handleSaveOpportunity = (item: SavedOpportunity) =>
    updateOpportunities(
      [item, ...opportunitiesState.items.filter((i) => i.url !== item.url)].slice(0, 30),
      `Saved opportunity: ${item.title}`,
    );

  const handleUpdateOpportunityStatus = (id: string, status: SavedOpportunity['status']) =>
    updateOpportunities(opportunitiesState.items.map((i) => (i.id === id ? { ...i, status } : i)));

  const handleDeleteOpportunity = (id: string) =>
    updateOpportunities(opportunitiesState.items.filter((i) => i.id !== id));

  const persistIdentityUpdate = async (nextIdentity: IdentityState, notice: string) => {
    await persistTypedSlice({
      slice: 'identity',
      nextState: nextIdentity,
      save: saveIdentityState,
      apply: setIdentityState,
      notice,
    });
  };

  const handleAnalyzeResume = async (resumeText: string, missingSkills: string[]) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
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
      await persistIdentityUpdate(
        { ...identityState, resumeAnalysis: res, updatedAt: new Date().toISOString() },
        'Analyzed resume alignment (heuristic estimate) with PII redacted.',
      );
    }, 'Resume analysis failed.');
  };

  const handleGenerateInterviewQuestions = async (missingSkills: string[]) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      assertSliceWritable('identity');
      const res = await generateInterviewQuestions(
        { targetCareer: profile.targetCareer, missingSkills },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      await persistIdentityUpdate(
        {
          ...identityState,
          interviewQuestions: res.questions,
          updatedAt: new Date().toISOString(),
        },
        'Generated role-tailored mock interview questions.',
      );
    }, 'Failed to generate interview questions.');
  };

  const handleEvaluateInterviewAnswer = async (question: string, studentAnswer: string) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      assertSliceWritable('identity');
      const res = await evaluateInterviewAnswer(
        { targetCareer: profile.targetCareer, question, studentAnswer },
        session.getIdToken,
      );
      setLastMetrics(res.feedback.metrics);
      await persistIdentityUpdate(
        {
          ...identityState,
          interviewFeedbacks: [res.feedback, ...identityState.interviewFeedbacks].slice(0, 10),
          updatedAt: new Date().toISOString(),
        },
        'Evaluated mock interview answer.',
      );
    }, 'Interview answer evaluation failed.');
  };

  const handleAnalyzeJob = async (payload: {
    roleTitle: string;
    companyOrOrg: string;
    jobDescription: string;
    postingUrl?: string;
  }) => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      assertSliceWritable('jobs');
      const res = await analyzeJobDescription(
        {
          roleTitle: payload.roleTitle,
          companyOrOrg: payload.companyOrOrg,
          jobDescription: payload.jobDescription,
          ...(payload.postingUrl ? { postingUrl: payload.postingUrl } : {}),
          profile: toProfileInput(profile),
        },
        session.getIdToken,
      );
      setLastMetrics(res.metrics);
      const nextJobs: JobsState = {
        ...jobsState,
        lastAnalysis: res,
        updatedAt: new Date().toISOString(),
      };
      await persistTypedSlice({
        slice: 'jobs',
        nextState: nextJobs,
        save: saveJobsState,
        apply: setJobsState,
        notice: 'Analyzed job description & generated preparation plan.',
      });
    }, 'Job description analysis failed.');
  };

  const updateApplications = async (applications: TrackedApplication[], notice?: string) => {
    await runGuardedAction(async () => {
      const nextJobs: JobsState = {
        ...jobsState,
        applications,
        updatedAt: new Date().toISOString(),
      };
      await persistTypedSlice({
        slice: 'jobs',
        nextState: nextJobs,
        save: saveJobsState,
        apply: setJobsState,
        ...(notice ? { notice } : {}),
      });
    }, 'Failed to update tracked applications.');
  };

  const handleSaveApplication = (app: TrackedApplication) =>
    updateApplications(
      [app, ...jobsState.applications].slice(0, 30),
      `Tracking application: ${app.roleTitle} at ${app.companyOrOrg}`,
    );

  const handleUpdateApplicationStatus = (id: string, status: ApplicationStatus) =>
    updateApplications(
      jobsState.applications.map((a) =>
        a.id === id ? { ...a, status, updatedAt: new Date().toISOString() } : a,
      ),
    );

  const handleDeleteApplication = (id: string) =>
    updateApplications(jobsState.applications.filter((a) => a.id !== id));

  const handleFetchLiveTrends = async () => {
    if (!session || !profile) return;
    await runBusyAction(async () => {
      const trends = await fetchLiveCareerTrends(
        { targetCareer: profile.targetCareer, branch: profile.branch },
        session.getIdToken,
      );
      setLastMetrics(trends.metrics);
      setLiveTrends(trends);
    }, 'Failed to fetch grounded career trends.');
  };

  const discardSimulation = () => {
    setSimulatedRoadmap(null);
    setSimScenario(null);
    setSimVerificationNotes(undefined);
  };

  async function syncPendingProfileIfReady(
    pendingBefore: WorkspaceSlice[],
    remoteResult: Awaited<ReturnType<typeof ws.hydrateWorkspace>>,
  ) {
    if (
      !session ||
      !pendingBefore.includes('profile') ||
      remoteResult.failedSlices.includes('profile')
    )
      return;
    const localProfile = readLocalSlice(session.uid, 'profile', StudentProfileSchema);
    if (!localProfile) return;
    const remoteProfile = remoteResult.state.profile;
    const payload =
      remoteProfile && remoteProfile.updatedAt > localProfile.updatedAt
        ? mergeConcurrentProfiles(localProfile, remoteProfile)
        : localProfile;
    await saveStudentProfile(session.uid, session.mode, payload);
    setProfile(payload);
  }

  async function syncPendingRoadmapIfReady(
    pendingBefore: WorkspaceSlice[],
    remoteResult: Awaited<ReturnType<typeof ws.hydrateWorkspace>>,
  ) {
    if (
      !session ||
      !pendingBefore.includes('roadmap') ||
      remoteResult.failedSlices.includes('roadmap')
    )
      return;
    const localRoadmap = readLocalSlice(session.uid, 'roadmap', AdaptiveRoadmapSchema);
    if (!localRoadmap) return;
    const remoteRoadmap = remoteResult.state.roadmap;
    const payloadBase =
      remoteRoadmap && remoteRoadmap.updatedAt > localRoadmap.updatedAt
        ? mergeConcurrentRoadmaps(remoteRoadmap, localRoadmap)
        : localRoadmap;
    const payload: AdaptiveRoadmap = { ...payloadBase, updatedAt: new Date().toISOString() };
    const merged = await saveActiveRoadmap(
      session.uid,
      session.mode,
      payload,
      remoteRoadmap ? remoteRoadmap.updatedAt : undefined,
    );
    setRoadmap(merged);
  }

  const handleRetryCloudSync = async () => {
    if (!session) return;
    await runBusyAction(async () => {
      const pendingBefore = [...pendingSyncSlices];
      const remoteResult = await ws.hydrateWorkspace(session);
      await syncPendingProfileIfReady(pendingBefore, remoteResult);
      await syncPendingRoadmapIfReady(pendingBefore, remoteResult);

      const finalResult = await ws.hydrateWorkspace(session);
      const isClean =
        finalResult.failedSlices.length === 0 &&
        finalResult.corruptedSlices.length === 0 &&
        finalResult.pendingSyncSlices.length === 0;
      if (isClean) {
        setErrorBanner(null);
        setStatusNotice('Cloud workspace synchronized cleanly.');
      }
    }, 'Retry sync failed.');
  };

  return {
    liveTrends,
    practiceSession,
    resourcesSession,
    latestDiscovery,
    simulatedRoadmap,
    simScenario,
    simVerificationNotes,
    aiGenerationFailed,
    handleSaveProfileOnly,
    handleAnalyzeAndSave,
    handleApplyRecommendation,
    handleGenerateRoadmap,
    handleLoadStarterRoadmap,
    handleToggleMissionStep,
    handleUpdateNodeStatus,
    handleQuickRecalculate,
    handleSimulateTwin,
    handleCommitSimulation,
    discardSimulation,
    handleGenerateProjects,
    handleToggleProjectMilestone,
    handleSaveProjectEvidence,
    handleAnalyzeGitHub,
    handleRequestAdvice,
    handleRespondToAgentChange,
    handleRequestPractice,
    handleRecordQuizAttempt,
    handleRequestGroundedResources,
    handleDiscoverOpportunities,
    handleSaveOpportunity,
    handleUpdateOpportunityStatus,
    handleDeleteOpportunity,
    handleAnalyzeResume,
    handleGenerateInterviewQuestions,
    handleEvaluateInterviewAnswer,
    handleAnalyzeJob,
    handleSaveApplication,
    handleUpdateApplicationStatus,
    handleDeleteApplication,
    handleFetchLiveTrends,
    handleRetryCloudSync,
  };
}
