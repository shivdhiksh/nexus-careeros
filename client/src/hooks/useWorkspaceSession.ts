import { useCallback, useEffect, useState } from 'react';
import type {
  AdaptiveRoadmap,
  AgentAdviceSession,
  AIMetrics,
  GitHubPortfolioAnalysis,
  IdentityState,
  JobsState,
  LearnState,
  OpportunitiesState,
  ProjectBlueprint,
  StudentProfile,
} from '@nexus/shared';
import { fetchSystemHealth, type SystemHealthStatus } from '../lib/api';
import { initializeAnonymousSession, type SessionIdentity } from '../lib/firebase';
import {
  loadUserWorkspace,
  type CloudSyncState,
  type WorkspaceLoadResult,
  type WorkspaceSlice,
} from '../lib/storage';

export const DEFAULT_LEARN_STATE: LearnState = {
  quizAttempts: [],
  weakSkills: [],
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_OPPORTUNITIES_STATE: OpportunitiesState = {
  items: [],
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_IDENTITY_STATE: IdentityState = {
  interviewQuestions: [],
  interviewFeedbacks: [],
  updatedAt: new Date(0).toISOString(),
};

export const DEFAULT_JOBS_STATE: JobsState = {
  applications: [],
  updatedAt: new Date(0).toISOString(),
};

/**
 * Owns anonymous Firebase/local session lifecycle, safe cloud hydration,
 * write-protection guards for degraded slices, and shared busy/banner helpers.
 */
export function useWorkspaceSession() {
  const [session, setSession] = useState<SessionIdentity | null>(null);
  const [health, setHealth] = useState<SystemHealthStatus | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [roadmap, setRoadmap] = useState<AdaptiveRoadmap | null>(null);
  const [projects, setProjects] = useState<ProjectBlueprint[]>([]);
  const [agentAdvice, setAgentAdvice] = useState<AgentAdviceSession | null>(null);
  const [githubAnalysis, setGithubAnalysis] = useState<GitHubPortfolioAnalysis | null>(null);
  const [learnState, setLearnState] = useState<LearnState>(DEFAULT_LEARN_STATE);
  const [opportunitiesState, setOpportunitiesState] = useState<OpportunitiesState>(
    DEFAULT_OPPORTUNITIES_STATE,
  );
  const [identityState, setIdentityState] = useState<IdentityState>(DEFAULT_IDENTITY_STATE);
  const [jobsState, setJobsState] = useState<JobsState>(DEFAULT_JOBS_STATE);

  const [lastMetrics, setLastMetrics] = useState<AIMetrics | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [blockedSlices, setBlockedSlices] = useState<WorkspaceSlice[]>([]);
  const [pendingSyncSlices, setPendingSyncSlices] = useState<WorkspaceSlice[]>([]);

  const applyWorkspaceSnapshot = useCallback((result: WorkspaceLoadResult) => {
    setProfile(result.state.profile);
    setRoadmap(result.state.roadmap);
    setProjects(result.state.projects);
    setAgentAdvice(result.state.agentAdvice);
    setGithubAnalysis(result.state.githubAnalysis);
    setLearnState(result.state.learnState ?? DEFAULT_LEARN_STATE);
    setOpportunitiesState(result.state.opportunitiesState ?? DEFAULT_OPPORTUNITIES_STATE);
    setIdentityState(result.state.identityState ?? DEFAULT_IDENTITY_STATE);
    setJobsState(result.state.jobsState ?? DEFAULT_JOBS_STATE);
    setPendingSyncSlices(result.pendingSyncSlices);

    const blocked = Array.from(new Set([...result.failedSlices, ...result.corruptedSlices]));
    setBlockedSlices(blocked);
    if (blocked.length > 0) {
      setErrorBanner(
        `Cloud sync could not safely read (${blocked.join(', ')}). Destructive writes to those sections are paused to protect existing cloud progress.`,
      );
    } else if (result.conflictSlices && result.conflictSlices.length > 0) {
      setStatusNotice(
        `Newer cloud update reconciled with your pending local progress for (${result.conflictSlices.join(', ')}). Click Retry Cloud Sync to push the merged state.`,
      );
    } else if (result.pendingSyncSlices.length > 0) {
      setStatusNotice(
        `Local changes preserved for (${result.pendingSyncSlices.join(', ')}). Click Retry Cloud Sync when back online.`,
      );
    }
    return blocked;
  }, []);

  const hydrateWorkspace = useCallback(
    async (identity: SessionIdentity) => {
      const result = await loadUserWorkspace(identity.uid, identity.mode);
      applyWorkspaceSnapshot(result);
      return result;
    },
    [applyWorkspaceSnapshot],
  );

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
        const blocked = applyWorkspaceSnapshot(result);
        if (blocked.length === 0 && identity.mode === 'local-session') {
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
    return () => controller.abort();
  }, [applyWorkspaceSnapshot]);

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

  /** Executes an async UI/API workflow with unified busy state and user-safe error reporting. */
  const runBusyAction = useCallback(
    async (action: () => Promise<void>, fallbackErrorMessage: string) => {
      setIsBusy(true);
      setErrorBanner(null);
      try {
        await action();
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : fallbackErrorMessage);
      } finally {
        setIsBusy(false);
      }
    },
    [],
  );

  /** Executes a synchronous/persistence action without blocking the global AI spinner. */
  const runGuardedAction = useCallback(
    async (action: () => Promise<void>, fallbackErrorMessage: string) => {
      setErrorBanner(null);
      try {
        await action();
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : fallbackErrorMessage);
      }
    },
    [],
  );

  const profileSyncStatus: CloudSyncState = !session
    ? 'local_only'
    : session.mode === 'local-session'
      ? 'local_only'
      : blockedSlices.includes('profile')
        ? 'sync_failed'
        : pendingSyncSlices.includes('profile')
          ? 'sync_pending'
          : profile
            ? 'synced'
            : 'unsaved_draft';

  return {
    session,
    health,
    profile,
    setProfile,
    roadmap,
    setRoadmap,
    projects,
    setProjects,
    agentAdvice,
    setAgentAdvice,
    githubAnalysis,
    setGithubAnalysis,
    learnState,
    setLearnState,
    opportunitiesState,
    setOpportunitiesState,
    identityState,
    setIdentityState,
    jobsState,
    setJobsState,
    lastMetrics,
    setLastMetrics,
    isInitializing,
    isBusy,
    errorBanner,
    setErrorBanner,
    statusNotice,
    setStatusNotice,
    blockedSlices,
    pendingSyncSlices,
    setPendingSyncSlices,
    profileSyncStatus,
    hydrateWorkspace,
    assertSliceWritable,
    runBusyAction,
    runGuardedAction,
  };
}
