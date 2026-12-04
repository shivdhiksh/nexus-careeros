import {
  AdaptiveRoadmapSchema,
  AgentAdviceSessionSchema,
  AptitudeProfileSchema,
  EngineeringBranchSchema,
  GitHubPortfolioAnalysisSchema,
  IdentityStateSchema,
  JobsStateSchema,
  LearnStateSchema,
  OpportunitiesStateSchema,
  ProjectBlueprintSchema,
  StudentProfileSchema,
  StudentSkillSchema,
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

export type CloudSyncState =
  'unsaved_draft' | 'local_only' | 'sync_pending' | 'synced' | 'sync_failed';

export class CloudSyncPendingError extends Error {
  public readonly code = 'CLOUD_SYNC_PENDING';
  public readonly slice: WorkspaceSlice;

  constructor(slice: WorkspaceSlice, causeMessage: string) {
    super(
      `Saved ${slice} locally; cloud sync is pending (${causeMessage}). Use Retry Cloud Sync once online.`,
    );
    this.slice = slice;
  }
}

export const ProfileDraftSchema = z.object({
  fullName: z.string().max(120),
  institution: z.string().max(140),
  branch: EngineeringBranchSchema,
  yearOfStudy: z.number().int().min(1).max(4),
  cgpa: z.string().max(12),
  targetCareer: z.string().max(140),
  weeklyHoursAvailable: z.number().min(2).max(60),
  targetCompletionDate: z.string().max(40),
  githubUsername: z.string().max(45),
  skills: z.array(StudentSkillSchema).max(30),
  interestsText: z.string().max(600),
  secondaryGoalsText: z.string().max(600),
  constraints: z.array(z.string().max(140)).max(15),
  aptitude: AptitudeProfileSchema,
  updatedAt: z.string(),
});
export type ProfileDraft = z.infer<typeof ProfileDraftSchema>;

const USE_EXTENDED_FIRESTORE =
  import.meta.env.VITE_ENABLE_EXTENDED_FIRESTORE === 'true' ||
  import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true';

function isPermissionDeniedError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = 'code' in err ? (err as { code?: unknown }).code : undefined;
  return (
    code === 'permission-denied' || err.message.includes('Missing or insufficient permissions')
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
  pendingSyncSlices: WorkspaceSlice[];
  conflictSlices?: WorkspaceSlice[];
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

const sliceWriteQueues = new Map<string, Promise<void>>();

/**
 * Serializes asynchronous writes per `(uid, slice)` key while guaranteeing:
 * 1) Settled queue entries are deleted once no newer write is queued.
 * 2) Rejected writes propagate solely to the awaiting caller without triggering
 *    unhandled rejections on internal queue-cleanup chains.
 * 3) Subsequent queued writes recover cleanly even if a prior write rejected.
 */
export function enqueueSliceWrite<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = sliceWriteQueues.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = next
    .catch(() => undefined)
    .then(() => {
      if (sliceWriteQueues.get(key) === cleanup) {
        sliceWriteQueues.delete(key);
      }
    });
  sliceWriteQueues.set(key, cleanup);
  return next;
}

/** Reports active pending slice write queue count for memory-leak and cleanup verification. */
export function getPendingWriteQueueSize(): number {
  return sliceWriteQueues.size;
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

export function readLocalSlice<T>(uid: string, slice: string, schema: z.ZodType<T>): T | null {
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
    window.localStorage.setItem(localKey(uid, slice), JSON.stringify(stripUndefinedDeep(value)));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

export function readProfileDraft(uid: string): ProfileDraft | null {
  return readLocalSlice(uid, 'profile_draft', ProfileDraftSchema);
}

export function writeProfileDraft(uid: string, draft: ProfileDraft): void {
  writeLocalSlice(uid, 'profile_draft', draft);
}

export function clearProfileDraft(uid: string): void {
  try {
    window.localStorage.removeItem(localKey(uid, 'profile_draft'));
  } catch {
    // Ignore storage errors cleanly.
  }
}

const PENDING_SYNC_SCHEMA = z.array(
  z.enum([
    'profile',
    'roadmap',
    'projects',
    'agent',
    'github',
    'learn',
    'opportunities',
    'identity',
    'jobs',
  ]),
);

export function readPendingSyncSlices(uid: string): WorkspaceSlice[] {
  return readLocalSlice(uid, 'pending_sync', PENDING_SYNC_SCHEMA) ?? [];
}

function addPendingSyncSlice(uid: string, slice: WorkspaceSlice): void {
  const existing = readPendingSyncSlices(uid);
  if (!existing.includes(slice)) {
    writeLocalSlice(uid, 'pending_sync', [...existing, slice]);
  }
}

export function clearPendingSyncSlice(uid: string, slice: WorkspaceSlice): void {
  const remaining = readPendingSyncSlices(uid).filter((s) => s !== slice);
  try {
    if (remaining.length === 0) {
      window.localStorage.removeItem(localKey(uid, 'pending_sync'));
    } else {
      writeLocalSlice(uid, 'pending_sync', remaining);
    }
  } catch {
    // Ignore storage errors cleanly.
  }
}

interface SnapshotLike {
  exists(): boolean;
  data(): unknown;
}

function parseSettledDoc<T>(
  settled: PromiseSettledResult<SnapshotLike> | undefined,
  slice: WorkspaceSlice,
  schema: z.ZodType<T>,
  corruptedSlices: WorkspaceSlice[],
  fallback: T | null = null,
): T | null {
  if (settled?.status !== 'fulfilled' || !settled.value.exists()) {
    return fallback;
  }
  const parsed = schema.safeParse(settled.value.data());
  if (parsed.success) return parsed.data;
  corruptedSlices.push(slice);
  return fallback;
}

function collectRejectedSlices(
  settledList: ReadonlyArray<PromiseSettledResult<unknown>>,
  slices: ReadonlyArray<WorkspaceSlice>,
  failedSlices: WorkspaceSlice[],
  ignorePermissionDenied = false,
): void {
  settledList.forEach((result, idx) => {
    if (result.status !== 'rejected') return;
    if (ignorePermissionDenied && isPermissionDeniedError(result.reason)) return;
    const slice = slices[idx];
    if (slice) failedSlices.push(slice);
  });
}

const CORE_SLICES: WorkspaceSlice[] = ['profile', 'roadmap', 'projects', 'agent', 'github'];
const EXTENDED_SLICES: WorkspaceSlice[] = ['learn', 'opportunities', 'identity', 'jobs'];
const PROJECTS_DOC_SCHEMA = z.object({ items: z.array(ProjectBlueprintSchema) });

function readLocalWorkspaceState(uid: string): CareerWorkspaceState {
  return {
    profile: readLocalSlice(uid, 'profile', StudentProfileSchema),
    roadmap: readLocalSlice(uid, 'roadmap', AdaptiveRoadmapSchema),
    projects: readLocalSlice(uid, 'projects', z.array(ProjectBlueprintSchema)) ?? [],
    agentAdvice: readLocalSlice(uid, 'agent', AgentAdviceSessionSchema),
    githubAnalysis: readLocalSlice(uid, 'github', GitHubPortfolioAnalysisSchema),
    learnState: readLocalSlice(uid, 'learn', LearnStateSchema),
    opportunitiesState: readLocalSlice(uid, 'opportunities', OpportunitiesStateSchema),
    identityState: readLocalSlice(uid, 'identity', IdentityStateSchema),
    jobsState: readLocalSlice(uid, 'jobs', JobsStateSchema),
  };
}

const SKILL_LEVEL_RANK = { beginner: 1, intermediate: 2, advanced: 3 } as const;

function mergeUniqueStrings(primary: string[], secondary: string[], maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...primary, ...secondary]) {
    const clean = item.trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
    if (out.length >= maxLen) break;
  }
  return out;
}

function mergeSkillLists(
  primary: StudentProfile['currentSkills'],
  secondary: StudentProfile['currentSkills'],
): StudentProfile['currentSkills'] {
  const byKey = new Map<string, StudentProfile['currentSkills'][number]>();
  for (const skill of [...secondary, ...primary]) {
    const key = skill.name.trim().toLowerCase();
    const prev = byKey.get(key);
    if (!prev || SKILL_LEVEL_RANK[skill.level] >= SKILL_LEVEL_RANK[prev.level]) {
      byKey.set(key, skill);
    }
  }
  return [...byKey.values()].slice(0, 30);
}

/**
 * Merges a pending offline profile with a newer remote profile without silently dropping
 * local edits, unioning confirmed skills (highest proficiency), interests, and constraints.
 */
export function mergeConcurrentProfiles(
  localProfile: StudentProfile,
  remoteProfile: StudentProfile,
): StudentProfile {
  const recommendations =
    localProfile.careerRecommendations.length >= remoteProfile.careerRecommendations.length
      ? localProfile.careerRecommendations
      : remoteProfile.careerRecommendations;
  const requiredSkills =
    localProfile.requiredSkillsForTarget.length >= remoteProfile.requiredSkillsForTarget.length
      ? localProfile.requiredSkillsForTarget
      : remoteProfile.requiredSkillsForTarget;
  const aptitude = localProfile.aptitudeProfile ?? remoteProfile.aptitudeProfile;
  return stripUndefinedDeep({
    ...remoteProfile,
    ...localProfile,
    currentSkills: mergeSkillLists(localProfile.currentSkills, remoteProfile.currentSkills),
    interests: mergeUniqueStrings(localProfile.interests, remoteProfile.interests, 15),
    constraints: mergeUniqueStrings(localProfile.constraints, remoteProfile.constraints, 12),
    secondaryGoals: mergeUniqueStrings(
      localProfile.secondaryGoals,
      remoteProfile.secondaryGoals,
      10,
    ),
    careerRecommendations: recommendations,
    requiredSkillsForTarget: requiredSkills,
    ...(aptitude ? { aptitudeProfile: aptitude } : {}),
    updatedAt: new Date().toISOString(),
  });
}

function attachLocalAptitude(uid: string, profile: StudentProfile): StudentProfile {
  if (profile.aptitudeProfile) return profile;
  const localAptitude = readLocalSlice(uid, 'aptitude', AptitudeProfileSchema);
  return localAptitude ? { ...profile, aptitudeProfile: localAptitude } : profile;
}

function resolveSyncedProfile(
  uid: string,
  rawProfile: StudentProfile | null,
  pendingSyncSlices: WorkspaceSlice[],
): { profile: StudentProfile | null; pendingSyncSlices: WorkspaceSlice[]; hasConflict: boolean } {
  const localProfile = readLocalSlice(uid, 'profile', StudentProfileSchema);
  const isPending = pendingSyncSlices.includes('profile') && Boolean(localProfile);
  if (!isPending || !localProfile) {
    const picked = rawProfile ?? null;
    return {
      profile: picked ? attachLocalAptitude(uid, picked) : null,
      pendingSyncSlices,
      hasConflict: false,
    };
  }

  const remoteNewer = Boolean(rawProfile && rawProfile.updatedAt > localProfile.updatedAt);
  const resolved =
    remoteNewer && rawProfile ? mergeConcurrentProfiles(localProfile, rawProfile) : localProfile;
  return {
    profile: attachLocalAptitude(uid, resolved),
    pendingSyncSlices,
    hasConflict: remoteNewer,
  };
}

function resolveSyncedRoadmap(
  uid: string,
  remoteRoadmap: AdaptiveRoadmap | null,
  pendingSyncSlices: WorkspaceSlice[],
): { roadmap: AdaptiveRoadmap | null; hasConflict: boolean } {
  const localRoadmap = readLocalSlice(uid, 'roadmap', AdaptiveRoadmapSchema);
  const isPending = pendingSyncSlices.includes('roadmap') && Boolean(localRoadmap);
  if (!isPending || !localRoadmap) {
    return { roadmap: remoteRoadmap, hasConflict: false };
  }
  if (!remoteRoadmap) {
    return { roadmap: localRoadmap, hasConflict: false };
  }
  const remoteNewer = remoteRoadmap.updatedAt > localRoadmap.updatedAt;
  const merged = remoteNewer
    ? mergeConcurrentRoadmaps(remoteRoadmap, localRoadmap)
    : mergeConcurrentRoadmaps(localRoadmap, remoteRoadmap);
  return { roadmap: merged, hasConflict: remoteNewer };
}

function parseExtendedSettledState(
  uid: string,
  extendedSettled: PromiseSettledResult<SnapshotLike>[] | null,
  failedSlices: WorkspaceSlice[],
  corruptedSlices: WorkspaceSlice[],
) {
  let learnState = readLocalSlice(uid, 'learn', LearnStateSchema);
  let opportunitiesState = readLocalSlice(uid, 'opportunities', OpportunitiesStateSchema);
  let identityState = readLocalSlice(uid, 'identity', IdentityStateSchema);
  let jobsState = readLocalSlice(uid, 'jobs', JobsStateSchema);

  if (!extendedSettled) {
    return { learnState, opportunitiesState, identityState, jobsState };
  }

  collectRejectedSlices(extendedSettled, EXTENDED_SLICES, failedSlices, true);
  learnState = parseSettledDoc(
    extendedSettled[0],
    'learn',
    LearnStateSchema,
    corruptedSlices,
    learnState,
  );
  opportunitiesState = parseSettledDoc(
    extendedSettled[1],
    'opportunities',
    OpportunitiesStateSchema,
    corruptedSlices,
    opportunitiesState,
  );
  identityState = parseSettledDoc(
    extendedSettled[2],
    'identity',
    IdentityStateSchema,
    corruptedSlices,
    identityState,
  );
  jobsState = parseSettledDoc(
    extendedSettled[3],
    'jobs',
    JobsStateSchema,
    corruptedSlices,
    jobsState,
  );
  return { learnState, opportunitiesState, identityState, jobsState };
}

export async function loadUserWorkspace(
  uid: string,
  mode: 'firebase' | 'local-session',
): Promise<WorkspaceLoadResult> {
  if (mode === 'local-session') {
    return {
      state: readLocalWorkspaceState(uid),
      failedSlices: [],
      corruptedSlices: [],
      pendingSyncSlices: [],
    };
  }

  const clients = await getFirebaseClients();
  if (!clients) {
    return {
      state: readLocalWorkspaceState(uid),
      failedSlices: USE_EXTENDED_FIRESTORE
        ? [...CORE_SLICES, ...EXTENDED_SLICES]
        : [...CORE_SLICES],
      corruptedSlices: [],
      pendingSyncSlices: readPendingSyncSlices(uid),
    };
  }

  const { db } = clients;
  const { doc, getDoc } = await import('firebase/firestore/lite');
  const [coreSettled, extendedSettled] = await Promise.all([
    Promise.allSettled([
      getDoc(doc(db, 'users', uid, 'profile', 'current')),
      getDoc(doc(db, 'users', uid, 'roadmap', 'active')),
      getDoc(doc(db, 'users', uid, 'projects', 'recommended')),
      getDoc(doc(db, 'users', uid, 'agent', 'latest')),
      getDoc(doc(db, 'users', uid, 'github', 'latest')),
    ]),
    USE_EXTENDED_FIRESTORE
      ? Promise.allSettled([
          getDoc(doc(db, 'users', uid, 'learn', 'state')),
          getDoc(doc(db, 'users', uid, 'opportunities', 'tracked')),
          getDoc(doc(db, 'users', uid, 'identity', 'latest')),
          getDoc(doc(db, 'users', uid, 'applications', 'tracked')),
        ])
      : Promise.resolve(null),
  ]);

  const failedSlices: WorkspaceSlice[] = [];
  const corruptedSlices: WorkspaceSlice[] = [];
  collectRejectedSlices(coreSettled, CORE_SLICES, failedSlices);

  const rawProfile = parseSettledDoc(
    coreSettled[0],
    'profile',
    StudentProfileSchema,
    corruptedSlices,
  );
  const {
    profile,
    pendingSyncSlices,
    hasConflict: profileConflict,
  } = resolveSyncedProfile(uid, rawProfile, readPendingSyncSlices(uid));
  const remoteRoadmap = parseSettledDoc(
    coreSettled[1],
    'roadmap',
    AdaptiveRoadmapSchema,
    corruptedSlices,
  );
  const { roadmap, hasConflict: roadmapConflict } = resolveSyncedRoadmap(
    uid,
    remoteRoadmap,
    pendingSyncSlices,
  );
  const conflictSlices: WorkspaceSlice[] = [
    ...(profileConflict ? (['profile'] as const) : []),
    ...(roadmapConflict ? (['roadmap'] as const) : []),
  ];
  const projectsDoc = parseSettledDoc(
    coreSettled[2],
    'projects',
    PROJECTS_DOC_SCHEMA,
    corruptedSlices,
  );
  const agentAdvice = parseSettledDoc(
    coreSettled[3],
    'agent',
    AgentAdviceSessionSchema,
    corruptedSlices,
  );
  const githubAnalysis = parseSettledDoc(
    coreSettled[4],
    'github',
    GitHubPortfolioAnalysisSchema,
    corruptedSlices,
  );
  const extended = parseExtendedSettledState(uid, extendedSettled, failedSlices, corruptedSlices);

  return {
    state: {
      profile,
      roadmap,
      projects: projectsDoc?.items ?? [],
      agentAdvice,
      githubAnalysis,
      ...extended,
    },
    failedSlices,
    corruptedSlices,
    pendingSyncSlices,
    ...(conflictSlices.length > 0 ? { conflictSlices } : {}),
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
    // Always preserve locally first so transient network failures never lose user input.
    writeLocalSlice(uid, 'profile', valid);
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (!clients) {
        addPendingSyncSlice(uid, 'profile');
        throw new CloudSyncPendingError('profile', 'Firebase client unavailable');
      }
      const { doc, setDoc } = await import('firebase/firestore/lite');
      const profileRef = doc(clients.db, 'users', uid, 'profile', 'current');
      try {
        await setDoc(profileRef, cloudPayload);
        clearPendingSyncSlice(uid, 'profile');
      } catch (err) {
        if (
          USE_EXTENDED_FIRESTORE &&
          cloudPayload.aptitudeProfile &&
          isPermissionDeniedError(err)
        ) {
          const legacyPayload: StudentProfile = { ...cloudPayload };
          delete legacyPayload.aptitudeProfile;
          await setDoc(profileRef, legacyPayload);
          clearPendingSyncSlice(uid, 'profile');
        } else {
          addPendingSyncSlice(uid, 'profile');
          throw new CloudSyncPendingError(
            'profile',
            err instanceof Error ? err.message : 'Network error',
          );
        }
      }
    }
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
    writeLocalSlice(uid, 'roadmap', saved);
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (!clients) {
        addPendingSyncSlice(uid, 'roadmap');
        throw new CloudSyncPendingError('roadmap', 'Firebase client unavailable');
      }
      const { doc, runTransaction } = await import('firebase/firestore/lite');
      const ref = doc(clients.db, 'users', uid, 'roadmap', 'active');
      try {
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
        clearPendingSyncSlice(uid, 'roadmap');
      } catch (err) {
        addPendingSyncSlice(uid, 'roadmap');
        throw new CloudSyncPendingError(
          'roadmap',
          err instanceof Error ? err.message : 'Network error',
        );
      }
    }
    writeLocalSlice(uid, 'roadmap', saved);
    return saved;
  });
}

async function persistCoreDocSlice<T>(params: {
  uid: string;
  mode: 'firebase' | 'local-session';
  slice: 'projects' | 'agent' | 'github';
  collectionName: 'projects' | 'agent' | 'github';
  docId: 'recommended' | 'latest';
  schema: z.ZodType<T>;
  value: T;
  toCloudPayload?: (valid: T) => unknown;
}): Promise<void> {
  const valid = stripUndefinedDeep(params.schema.parse(params.value));
  return enqueueSliceWrite(`${params.uid}:${params.slice}`, async () => {
    if (params.mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        const payload = params.toCloudPayload ? params.toCloudPayload(valid) : valid;
        await setDoc(
          doc(clients.db, 'users', params.uid, params.collectionName, params.docId),
          payload,
        );
      }
    }
    writeLocalSlice(params.uid, params.slice, valid);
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

async function persistExtendedSlice<T>(params: {
  uid: string;
  mode: 'firebase' | 'local-session';
  localSlice: 'learn' | 'opportunities' | 'identity' | 'jobs';
  collectionName: 'learn' | 'opportunities' | 'identity' | 'applications';
  docId: 'state' | 'tracked' | 'latest';
  schema: z.ZodType<T>;
  state: T;
}): Promise<void> {
  const valid = stripUndefinedDeep(params.schema.parse(params.state));
  return enqueueSliceWrite(`${params.uid}:${params.localSlice}`, async () => {
    if (params.mode === 'firebase') {
      await writeExtendedCloudSlice(params.uid, params.collectionName, params.docId, valid);
    }
    writeLocalSlice(params.uid, params.localSlice, valid);
  });
}

export function saveProjects(
  uid: string,
  mode: 'firebase' | 'local-session',
  projects: ProjectBlueprint[],
): Promise<void> {
  return persistCoreDocSlice({
    uid,
    mode,
    slice: 'projects',
    collectionName: 'projects',
    docId: 'recommended',
    schema: z.array(ProjectBlueprintSchema),
    value: projects,
    toCloudPayload: (items) => ({ items }),
  });
}

export function saveAgentAdvice(
  uid: string,
  mode: 'firebase' | 'local-session',
  advice: AgentAdviceSession,
): Promise<void> {
  return persistCoreDocSlice({
    uid,
    mode,
    slice: 'agent',
    collectionName: 'agent',
    docId: 'latest',
    schema: AgentAdviceSessionSchema,
    value: advice,
  });
}

export function saveGitHubAnalysis(
  uid: string,
  mode: 'firebase' | 'local-session',
  analysis: GitHubPortfolioAnalysis,
): Promise<void> {
  return persistCoreDocSlice({
    uid,
    mode,
    slice: 'github',
    collectionName: 'github',
    docId: 'latest',
    schema: GitHubPortfolioAnalysisSchema,
    value: analysis,
  });
}

export function saveLearnState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: LearnState,
): Promise<void> {
  return persistExtendedSlice({
    uid,
    mode,
    localSlice: 'learn',
    collectionName: 'learn',
    docId: 'state',
    schema: LearnStateSchema,
    state,
  });
}

export function saveOpportunitiesState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: OpportunitiesState,
): Promise<void> {
  return persistExtendedSlice({
    uid,
    mode,
    localSlice: 'opportunities',
    collectionName: 'opportunities',
    docId: 'tracked',
    schema: OpportunitiesStateSchema,
    state,
  });
}

export function saveIdentityState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: IdentityState,
): Promise<void> {
  return persistExtendedSlice({
    uid,
    mode,
    localSlice: 'identity',
    collectionName: 'identity',
    docId: 'latest',
    schema: IdentityStateSchema,
    state,
  });
}

export function saveJobsState(
  uid: string,
  mode: 'firebase' | 'local-session',
  state: JobsState,
): Promise<void> {
  return persistExtendedSlice({
    uid,
    mode,
    localSlice: 'jobs',
    collectionName: 'applications',
    docId: 'tracked',
    schema: JobsStateSchema,
    state,
  });
}
