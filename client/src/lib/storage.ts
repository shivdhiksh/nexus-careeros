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

export interface CareerWorkspaceState {
  profile: StudentProfile | null;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
  agentAdvice: AgentAdviceSession | null;
  githubAnalysis: GitHubPortfolioAnalysis | null;
}

function localKey(uid: string, slice: string): string {
  return `nexus_v1:${uid}:${slice}`;
}

function readLocal<T>(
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

function writeLocal(uid: string, slice: string, value: unknown): void {
  try {
    window.localStorage.setItem(localKey(uid, slice), JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadUserWorkspace(
  uid: string,
  mode: 'firebase' | 'local-session',
): Promise<CareerWorkspaceState> {
  if (mode === 'local-session') {
    return {
      profile: readLocal(uid, 'profile', StudentProfileSchema),
      roadmap: readLocal(uid, 'roadmap', AdaptiveRoadmapSchema),
      projects: readLocal(uid, 'projects', z.array(ProjectBlueprintSchema)) ?? [],
      agentAdvice: readLocal(uid, 'agent', AgentAdviceSessionSchema),
      githubAnalysis: readLocal(uid, 'github', GitHubPortfolioAnalysisSchema),
    };
  }

  const clients = await getFirebaseClients();
  if (!clients) {
    return { profile: null, roadmap: null, projects: [], agentAdvice: null, githubAnalysis: null };
  }
  const { db } = clients;
  const { doc, getDoc } = await import('firebase/firestore/lite');

  const [profileSnap, roadmapSnap, projectsSnap, agentSnap, githubSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'profile', 'current')),
    getDoc(doc(db, 'users', uid, 'roadmap', 'active')),
    getDoc(doc(db, 'users', uid, 'projects', 'recommended')),
    getDoc(doc(db, 'users', uid, 'agent', 'latest')),
    getDoc(doc(db, 'users', uid, 'github', 'latest')),
  ]);

  const profileParsed = profileSnap.exists()
    ? StudentProfileSchema.safeParse(profileSnap.data())
    : null;
  const roadmapParsed = roadmapSnap.exists()
    ? AdaptiveRoadmapSchema.safeParse(roadmapSnap.data())
    : null;
  const projectsParsed = projectsSnap.exists()
    ? z.object({ items: z.array(ProjectBlueprintSchema) }).safeParse(projectsSnap.data())
    : null;
  const agentParsed = agentSnap.exists()
    ? AgentAdviceSessionSchema.safeParse(agentSnap.data())
    : null;
  const githubParsed = githubSnap.exists()
    ? GitHubPortfolioAnalysisSchema.safeParse(githubSnap.data())
    : null;

  return {
    profile: profileParsed?.success ? profileParsed.data : null,
    roadmap: roadmapParsed?.success ? roadmapParsed.data : null,
    projects: projectsParsed?.success ? projectsParsed.data.items : [],
    agentAdvice: agentParsed?.success ? agentParsed.data : null,
    githubAnalysis: githubParsed?.success ? githubParsed.data : null,
  };
}

export async function saveStudentProfile(
  uid: string,
  mode: 'firebase' | 'local-session',
  profile: StudentProfile,
): Promise<void> {
  const valid = StudentProfileSchema.parse(profile);
  writeLocal(uid, 'profile', valid);
  if (mode === 'firebase') {
    const clients = await getFirebaseClients();
    if (clients) {
      const { doc, setDoc } = await import('firebase/firestore/lite');
      await setDoc(doc(clients.db, 'users', uid, 'profile', 'current'), valid);
    }
  }
}

export async function saveActiveRoadmap(
  uid: string,
  mode: 'firebase' | 'local-session',
  roadmap: AdaptiveRoadmap,
): Promise<void> {
  const valid = AdaptiveRoadmapSchema.parse(roadmap);
  writeLocal(uid, 'roadmap', valid);
  if (mode === 'firebase') {
    const clients = await getFirebaseClients();
    if (clients) {
      const { doc, setDoc } = await import('firebase/firestore/lite');
      await setDoc(doc(clients.db, 'users', uid, 'roadmap', 'active'), valid);
    }
  }
}

export async function saveProjects(
  uid: string,
  mode: 'firebase' | 'local-session',
  projects: ProjectBlueprint[],
): Promise<void> {
  const valid = z.array(ProjectBlueprintSchema).parse(projects);
  writeLocal(uid, 'projects', valid);
  if (mode === 'firebase') {
    const clients = await getFirebaseClients();
    if (clients) {
      const { doc, setDoc } = await import('firebase/firestore/lite');
      await setDoc(doc(clients.db, 'users', uid, 'projects', 'recommended'), { items: valid });
    }
  }
}

export async function saveAgentAdvice(
  uid: string,
  mode: 'firebase' | 'local-session',
  advice: AgentAdviceSession,
): Promise<void> {
  const valid = AgentAdviceSessionSchema.parse(advice);
  writeLocal(uid, 'agent', valid);
  if (mode === 'firebase') {
    const clients = await getFirebaseClients();
    if (clients) {
      const { doc, setDoc } = await import('firebase/firestore/lite');
      await setDoc(doc(clients.db, 'users', uid, 'agent', 'latest'), valid);
    }
  }
}

export async function saveGitHubAnalysis(
  uid: string,
  mode: 'firebase' | 'local-session',
  analysis: GitHubPortfolioAnalysis,
): Promise<void> {
  const valid = GitHubPortfolioAnalysisSchema.parse(analysis);
  writeLocal(uid, 'github', valid);
  if (mode === 'firebase') {
    const clients = await getFirebaseClients();
    if (clients) {
      const { doc, setDoc } = await import('firebase/firestore/lite');
      await setDoc(doc(clients.db, 'users', uid, 'github', 'latest'), valid);
    }
  }
}
