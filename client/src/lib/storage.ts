import {
  AdaptiveRoadmapSchema,
  AgentAdviceSessionSchema,
  GitHubPortfolioAnalysisSchema,
  ProjectBlueprintSchema,
  StudentProfileSchema,
  type AdaptiveRoadmap,
  type AgentAdviceSession,
  type GitHubPortfolioAnalysis,
  type ProjectBlueprint,
  type StudentProfile,
} from '@nexus/shared';
import { z } from 'zod';
import { getFirebaseClients } from './firebase';

export type WorkspaceSlice = 'profile' | 'roadmap' | 'projects' | 'agent' | 'github';

export interface CareerWorkspaceState {
  profile: StudentProfile | null;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
  agentAdvice: AgentAdviceSession | null;
  githubAnalysis: GitHubPortfolioAnalysis | null;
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
      },
      failedSlices: [],
      corruptedSlices: [],
    };
  }

  const clients = await getFirebaseClients();
  if (!clients) {
    return {
      state: { profile: null, roadmap: null, projects: [], agentAdvice: null, githubAnalysis: null },
      failedSlices: ['profile', 'roadmap', 'projects', 'agent', 'github'],
      corruptedSlices: [],
    };
  }

  const { db } = clients;
  const { doc, getDoc } = await import('firebase/firestore/lite');

  const settled = await Promise.allSettled([
    getDoc(doc(db, 'users', uid, 'profile', 'current')),
    getDoc(doc(db, 'users', uid, 'roadmap', 'active')),
    getDoc(doc(db, 'users', uid, 'projects', 'recommended')),
    getDoc(doc(db, 'users', uid, 'agent', 'latest')),
    getDoc(doc(db, 'users', uid, 'github', 'latest')),
  ]);

  const [profileRes, roadmapRes, projectsRes, agentRes, githubRes] = settled;
  const sliceOrder: WorkspaceSlice[] = ['profile', 'roadmap', 'projects', 'agent', 'github'];
  const failedSlices: WorkspaceSlice[] = [];
  const corruptedSlices: WorkspaceSlice[] = [];

  settled.forEach((result, idx) => {
    if (result.status === 'rejected') {
      const slice = sliceOrder[idx];
      if (slice) failedSlices.push(slice);
    }
  });

  let profile: StudentProfile | null = null;
  if (profileRes.status === 'fulfilled' && profileRes.value.exists()) {
    const parsed = StudentProfileSchema.safeParse(profileRes.value.data());
    if (parsed.success) profile = parsed.data;
    else corruptedSlices.push('profile');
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

  return {
    state: {
      profile,
      roadmap,
      projects,
      agentAdvice,
      githubAnalysis,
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
  return enqueueSliceWrite(`${uid}:profile`, async () => {
    if (mode === 'firebase') {
      const clients = await getFirebaseClients();
      if (clients) {
        const { doc, setDoc } = await import('firebase/firestore/lite');
        await setDoc(doc(clients.db, 'users', uid, 'profile', 'current'), valid);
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
