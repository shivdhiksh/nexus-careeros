import {
  AdaptiveRoadmapSchema,
  AgentAdviceSessionSchema,
  AptitudeProfileSchema,
  GitHubPortfolioAnalysisSchema,
  IdentityStateSchema,
  JobsStateSchema,
  LearnStateSchema,
  OpportunitiesStateSchema,
  ProjectBlueprintSchema,
  StudentProfileSchema,
  type AdaptiveRoadmap,
  type AgentAdviceSession,
  type GitHubPortfolioAnalysis,
  type IdentityState,
  type JobsState,
  type LearnState,
  type OpportunitiesState,
  type ProjectBlueprint,
  type StudentProfile,
} from '@nexus/shared';
import { z } from 'zod';
import { getFirebaseClients } from './firebase';

const USE_EXTENDED_FIRESTORE =
  import.meta.env.VITE_ENABLE_EXTENDED_FIRESTORE === 'true' ||
  import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

function isPermissionDeniedError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const withCode = err as Error & { code?: unknown };
  return (
    withCode.code === 'permission-denied' ||
    err.message.includes('Missing or insufficient permissions')
  );
}

export type WorkspaceSlice =
  | 'profile'
  | 'roadmap'
  | 'projects'
  | 'agent'
  | 'github'
  | 'learn'
  | 'opportunities'
  | 'identity'
  | 'jobs';

export interface CareerWorkspaceState {
  profile: StudentProfile | null;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
  agentAdvice: AgentAdviceSession | null;
  githubAnalysis: GitHubPortfolioAnalysis | null;
  learnState: LearnState | null;
  opportunitiesState: OpportunitiesState | null;
  identityState: IdentityState | null;
  jobsState: JobsState | null;
}

export interface WorkspaceLoadResult {
  state: CareerWorkspaceState;
  failedSlices: WorkspaceSlice[];
  corruptedSlices: WorkspaceSlice[];
}

/**
 * Recursively omits object keys whose values are `undefined` so Cloud Firestore
 * (`setDoc` / `runTransaction`) never fails with `Unsupported field value: undefined`.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    const cleanedItems: unknown[] = (value as unknown[]).map((item) => stripUndefinedDeep(item));
    return cleanedItems as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        cleaned[k] = stripUndefinedDeep(v);
      }
    }
    return cleaned as T;
  }
  return value;
}

const sliceWriteQueues = new Map<string, Promise<unknown>>();

function enqueueSliceWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = sliceWriteQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  sliceWriteQueues.set(
    key,
    next.finally(() => {
      if (sliceWriteQueues.get(key) === next) {
        sliceWriteQueues.delete(key);
      }
    }),
  );
  return next;
}

/**
 * Preserves any completed milestones / steps from a newer remote snapshot when
 * two tabs or overlapping async updates write concurrently.
 */
export function mergeConcurrentRoadmaps(
  incoming: AdaptiveRoadmap,
  remote: AdaptiveRoadmap,
): AdaptiveRoadmap {
  const remoteById = new Map(remote.nodes.map((n) => [n.id, n]));
  const mergedNodes = incoming.nodes.map((node) => {
    const remoteNode = remoteById.get(node.id);
    if (!remoteNode) return node;

    const remoteDoneSteps = new Set(
      remoteNode.dailyMissionSteps.filter((s) => s.done).map((s) => s.id),
    );
    const mergedSteps = node.dailyMissionSteps.map((step) =>
      remoteDoneSteps.has(step.id) ? { ...step, done: true } : step,
    );
    const allDone = mergedSteps.every((s) => s.done);
    const shouldKeepCompleted =
      remoteNode.status === 'completed' || node.status === 'completed' || allDone;

    if (shouldKeepCompleted) {
      const completedAt = node.completedAt ?? remoteNode.completedAt ?? new Date().toISOString();
      return {
        ...node,
        status: 'completed' as const,
        completedAt,
        dailyMissionSteps: mergedSteps.map((s) => ({ ...s, done: true })),
      };
    }
    const base = {
      ...node,
      dailyMissionSteps: mergedSteps,
      status:
        node.status === 'in_progress' || remoteNode.status === 'in_progress'
          ? ('in_progress' as const)
          : node.status,
    };
    const { completedAt: _removed, ...withoutCompletedAt } = base;
    return withoutCompletedAt;
  });

  return stripUndefinedDeep({
    ...incoming,
    nodes: mergedNodes,
  });
}

function localKey(uid: string, slice: string): string {
  return `nexus_v1:${uid}:${slice}`;
}

export function readLocalSlice<T>(
  uid: string,
  slice: string,
  schema: z.ZodType<T>,
): T | null {
  try {
    const raw = window.localStorage.getItem(localKey(uid, slice));
    if (!raw) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeLocalSlice(uid: string, slice: string, value: unknown): void {
  try {
    window.localStorage.setItem(
      localKey(uid, slice),
      JSON.stringify(stripUndefinedDeep(value)),
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadUserWorkspace(
  uid: string,
  mode: 'firebase' | 'local-session',
): Promise<WorkspaceLoadResult> {
  if (mode === 'local-session') {
    return {
      state: {
        profile: readLocalSlice(uid, 'profile', StudentProfileSchema),
        roadmap: readLocalSlice(uid, 'roadmap', AdaptiveRoadmapSchema),
        projects: readLocalSlice(uid, 'projects', z.array(ProjectBlueprintSchema)) ?? [],
        agentAdvice: readLocalSlice(uid, 'agent', AgentAdviceSessionSchema),
        githubAnalysis: readLocalSlice(uid, 'github', GitHubPortfolioAnalysisSchema),
        learnState: readLocalSlice(uid, 'learn', LearnStateSchema),
        opportunitiesState: readLocalSlice(uid, 'opportunities', OpportunitiesStateSchema),
        identityState: readLocalSlice(uid, 'identity', IdentityStateSchema),
        jobsState: readLocalSlice(uid, 'jobs', JobsStateSchema),
      },
      failedSlices: [],
      corruptedSlices: [],
    };
  }

  const clients = await getFirebaseClients();
  if (!clients) {
    return {
      state: {
        profile: null,
        roadmap: null,
        projects: [],
        agentAdvice: null,
        githubAnalysis: null,
        learnState: null,
        opportunitiesState: null,
        identityState: null,
        jobsState: null,
      },
      failedSlices: ['profile', 'roadmap', 'projects', 'agent', 'github'],
      corruptedSlices: [],
    };
  }

  const { db } = clients;
  const { doc, getDoc } = await import('firebase/firestore/lite');

  const corePromise = Promise.allSettled([
    getDoc(doc(db, 'users', uid, 'profile', 'current')),
    getDoc(doc(db, 'users', uid, 'roadmap', 'active')),
    getDoc(doc(db, 'users', uid, 'projects', 'recommended')),
    getDoc(doc(db, 'users', uid, 'agent', 'latest')),
    getDoc(doc(db, 'users', uid, 'github', 'latest')),
  ]);

  const extendedPromise = USE_EXTENDED_FIRESTORE
    ? Promise.allSettled([
        getDoc(doc(db, 'users', uid, 'learn', 'state')),
        getDoc(doc(db, 'users', uid, 'opportunities', 'tracked')),
        getDoc(doc(db, 'users', uid, 'identity', 'latest')),
        getDoc(doc(db, 'users', uid, 'applications', 'tracked')),
      ])
    : Promise.resolve(null);

  const [coreSettled, extendedSettled] = await Promise.all([corePromise, extendedPromise]);

  const [profileRes, roadmapRes, projectsRes, agentRes, githubRes] = coreSettled;
  const coreSlices: WorkspaceSlice[] = ['profile', 'roadmap', 'projects', 'agent', 'github'];
  const failedSlices: WorkspaceSlice[] = [];
  const corruptedSlices: WorkspaceSlice[] = [];

  coreSettled.forEach((result, idx) => {
    if (result.status === 'rejected') {
      const slice = coreSlices[idx];
      if (slice) failedSlices.push(slice);
    }
  });

  const localAptitude = readLocalSlice(uid, 'aptitude', AptitudeProfileSchema);

  let profile: StudentProfile | null = null;
  if (profileRes.status === 'fulfilled' && profileRes.value.exists()) {
    const parsed = StudentProfileSchema.safeParse(profileRes.value.data());
    if (parsed.success) {
      profile = {
        ...parsed.data,
        ...(parsed.data.aptitudeProfile
          ? {}
          : localAptitude
            ? { aptitudeProfile: localAptitude }
            : {}),
      };
    } else corruptedSlices.push('profile');
  }

  let roadmap: AdaptiveRoadmap | null = null;
  if (roadmapRes.status === 'fulfilled' && roadmapRes.value.exists()) {
    const parsed = AdaptiveRoadmapSchema.safeParse(roadmapRes.value.data());
    if (parsed.success) roadmap = parsed.data;
    else corruptedSlices.push('roadmap');
  }

  let projects: ProjectBlueprint[] = [];
  if (projectsRes.status === 'fulfilled' && projectsRes.value.exists()) {
    const parsed = z.object({ items: z.array(ProjectBlueprintSchema) }).safeParse(projectsRes.value.data());
    if (parsed.success) projects = parsed.data.items;
    else corruptedSlices.push('projects');
  }

  let agentAdvice: AgentAdviceSession | null = null;
  if (agentRes.status === 'fulfilled' && agentRes.value.exists()) {
    const parsed = AgentAdviceSessionSchema.safeParse(agentRes.value.data());
    if (parsed.success) agentAdvice = parsed.data;
    else corruptedSlices.push('agent');
  }

  let githubAnalysis: GitHubPortfolioAnalysis | null = null;
  if (githubRes.status === 'fulfilled' && githubRes.value.exists()) {
    const parsed = GitHubPortfolioAnalysisSchema.safeParse(githubRes.value.data());
    if (parsed.success) githubAnalysis = parsed.data;
    else corruptedSlices.push('github');
  }

  let learnState: LearnState | null = readLocalSlice(uid, 'learn', LearnStateSchema);
  let opportunitiesState: OpportunitiesState | null = readLocalSlice(
    uid,
    'opportunities',
    OpportunitiesStateSchema,
  );
  let identityState: IdentityState | null = readLocalSlice(uid, 'identity', IdentityStateSchema);
  let jobsState: JobsState | null = readLocalSlice(uid, 'jobs', JobsStateSchema);

  if (extendedSettled) {
    const extOrder: WorkspaceSlice[] = ['learn', 'opportunities', 'identity', 'jobs'];
    extendedSettled.forEach((result, idx) => {
      if (result.status === 'rejected' && !isPermissionDeniedError(result.reason)) {
        const slice = extOrder[idx];
        if (slice) failedSlices.push(slice);
      }
    });

    const [learnRes, opportunitiesRes, identityRes, jobsRes] = extendedSettled;
    if (learnRes.status === 'fulfilled' && learnRes.value.exists()) {
      const parsed = LearnStateSchema.safeParse(learnRes.value.data());
      if (parsed.success) learnState = parsed.data;
      else corruptedSlices.push('learn');
    }
    if (opportunitiesRes.status === 'fulfilled' && opportunitiesRes.value.exists()) {
      const parsed = OpportunitiesStateSchema.safeParse(opportunitiesRes.value.data());
      if (parsed.success) opportunitiesState = parsed.data;
      else corruptedSlices.push('opportunities');
    }
    if (identityRes.status === 'fulfilled' && identityRes.value.exists()) {
      const parsed = IdentityStateSchema.safeParse(identityRes.value.data());
      if (parsed.success) identityState = parsed.data;
      else corruptedSlices.push('identity');
    }
    if (jobsRes.status === 'fulfilled' && jobsRes.value.exists()) {
      const parsed = JobsStateSchema.safeParse(jobsRes.value.data());
      if (parsed.success) jobsState = parsed.data;
      else corruptedSlices.push('jobs');
    }
  }

  return {
    state: {
      profile,
      roadmap,
      projects,
      agentAdvice,
      githubAnalysis,
      learnState,
      opportunitiesState,
      identityState,
      jobsState,
    },
    failedSlices,
    corruptedSlices,
  };
}

export async function saveStudentProfile(
  uid: string,
  mode: 'firebase' | 'local-session',
  profile: StudentProfile,
): Promise<void> {
  const valid = stripUndefinedDeep(StudentProfileSchema.parse(profile));
  if (valid.aptitudeProfile) {
    writeLocalSlice(uid, 'aptitude', valid.aptitudeProfile);
  }
  const cloudPayload: StudentProfile = { ...valid };
  if (!USE_EXTENDED_FIRESTORE) {
    delete cloudPayload.aptitudeProfile;
  }

  return enqueueSliceWrite(`${uid}:profile`, async () => {
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        const profileRef = doc(clients.db, 'users', uid, 'profile', 'current');
        try {
          await setDoc(profileRef, cloudPayload);
        } catch (err) {
          if (USE_EXTENDED_FIRESTORE && cloudPayload.aptitudeProfile && isPermissionDeniedError(err)) {
            const legacyPayload: StudentProfile = { ...cloudPayload };
            delete legacyPayload.aptitudeProfile;
            await setDoc(profileRef, legacyPayload);
          } else {
            throw err;
          }
        }
      }
    }
    writeLocalSlice(uid, 'profile', valid);
  });
}

export async function saveActiveRoadmap(
  uid: string,
  mode: 'firebase' | 'local-session',
  roadmap: AdaptiveRoadmap,
  expectedUpdatedAt?: string,
): Promise<AdaptiveRoadmap> {
  const valid = stripUndefinedDeep(AdaptiveRoadmapSchema.parse(roadmap));
  return enqueueSliceWrite(`${uid}:roadmap`, async () => {
    let saved = valid;
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, runTransaction } = await import('firebase/firestore/lite');
        const ref = doc(clients.db, 'users', uid, 'roadmap', 'active');
        saved = await runTransaction(clients.db, async (tx) => {
          const snap = await tx.get(ref);
          let payload = valid;
          if (snap.exists() && expectedUpdatedAt) {
            const parsedRemote = AdaptiveRoadmapSchema.safeParse(snap.data());
            if (parsedRemote.success && parsedRemote.data.updatedAt !== expectedUpdatedAt) {
              payload = mergeConcurrentRoadmaps(valid, parsedRemote.data);
            }
          }
          const sanitized = stripUndefinedDeep(payload);
          tx.set(ref, sanitized);
          return sanitized;
        });
      }
    }
    writeLocalSlice(uid, 'roadmap', saved);
    return saved;
  });
}

export async function saveProjects(
  uid: string,
  mode: 'firebase' | 'local-session',
  projects: ProjectBlueprint[],
): Promise<void> {
  const valid = stripUndefinedDeep(z.array(ProjectBlueprintSchema).parse(projects));
  return enqueueSliceWrite(`${uid}:projects`, async () => {
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        await setDoc(doc(clients.db, 'users', uid, 'projects', 'recommended'), { items: valid });
      }
    }
    writeLocalSlice(uid, 'projects', valid);
  });
}

export async function saveAgentAdvice(
  uid: string,
  mode: 'firebase' | 'local-session',
  advice: AgentAdviceSession,
): Promise<void> {
  const valid = stripUndefinedDeep(AgentAdviceSessionSchema.parse(advice));
  return enqueueSliceWrite(`${uid}:agent`, async () => {
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        await setDoc(doc(clients.db, 'users', uid, 'agent', 'latest'), valid);
      }
    }
    writeLocalSlice(uid, 'agent', valid);
  });
}

export async function saveGitHubAnalysis(
  uid: string,
  mode: 'firebase' | 'local-session',
  analysis: GitHubPortfolioAnalysis,
): Promise<void> {
  const valid = stripUndefinedDeep(GitHubPortfolioAnalysisSchema.parse(analysis));
  return enqueueSliceWrite(`${uid}:github`, async () => {
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        await setDoc(doc(clients.db, 'users', uid, 'github', 'latest'), valid);
      }
    }
    writeLocalSlice(uid, 'github', valid);
  });
}

async function writeExtendedCloudSlice(
  uid: string,
  collectionName: 'learn' | 'opportunities' | 'identity' | 'applications',
  docId: 'state' | 'tracked' | 'latest',
  payload: unknown,
): Promise<void> {
  if (!USE_EXTENDED_FIRESTORE) return;
  const clients = await getFirebaseClients();
  if (!clients) return;
  try {
    const { doc, setDoc } = await import('firebase/firestore/lite');
    await setDoc(doc(clients.db, 'users', uid, collectionName, docId), payload);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      console.warn(
        `[NEXUS-SYNC] Firestore rules for "${collectionName}" not yet published; saved locally until published.`,
      );
      return;
    }
    throw err;
  }
}

export async function saveLearnState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: LearnState,
): Promise<void> {
  const valid = stripUndefinedDeep(LearnStateSchema.parse(state));
  return enqueueSliceWrite(`${uid}:learn`, async () => {
    if (mode === 'firebase') {
      await writeExtendedCloudSlice(uid, 'learn', 'state', valid);
    }
    writeLocalSlice(uid, 'learn', valid);
  });
}

export async function saveOpportunitiesState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: OpportunitiesState,
): Promise<void> {
  const valid = stripUndefinedDeep(OpportunitiesStateSchema.parse(state));
  return enqueueSliceWrite(`${uid}:opportunities`, async () => {
    if (mode === 'firebase') {
      await writeExtendedCloudSlice(uid, 'opportunities', 'tracked', valid);
    }
    writeLocalSlice(uid, 'opportunities', valid);
  });
}

export async function saveIdentityState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: IdentityState,
): Promise<void> {
  const valid = stripUndefinedDeep(IdentityStateSchema.parse(state));
  return enqueueSliceWrite(`${uid}:identity`, async () => {
    if (mode === 'firebase') {
      await writeExtendedCloudSlice(uid, 'identity', 'latest', valid);
    }
    writeLocalSlice(uid, 'identity', valid);
  });
}

export async function saveJobsState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: JobsState,
): Promise<void> {
  const valid = stripUndefinedDeep(JobsStateSchema.parse(state));
  return enqueueSliceWrite(`${uid}:jobs`, async () => {
    if (mode === 'firebase') {
      await writeExtendedCloudSlice(uid, 'applications', 'tracked', valid);
    }
    writeLocalSlice(uid, 'jobs', valid);
  });
}
