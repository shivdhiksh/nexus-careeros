import {
  StudentProfileInputSchema,
  type AptitudeProfile,
  type EngineeringBranch,
  type StudentProfile,
  type StudentProfileInput,
} from '@nexus/shared';
import { readProfileDraft, type CloudSyncState, type ProfileDraft } from '../../lib/storage';

export const BRANCH_OPTIONS: Array<{ value: EngineeringBranch; label: string }> = [
  { value: 'CSE', label: 'Computer Science & Engineering (CSE)' },
  { value: 'IT', label: 'Information Technology (IT)' },
  { value: 'AI_DS', label: 'AI & Data Science (AI&DS)' },
  { value: 'ECE', label: 'Electronics & Communication (ECE)' },
  { value: 'EEE', label: 'Electrical & Electronics (EEE)' },
  { value: 'MECH', label: 'Mechanical Engineering' },
  { value: 'CIVIL', label: 'Civil Engineering' },
  { value: 'OTHER', label: 'Other Engineering Branch' },
];

export const CAREER_PRESETS = [
  'Backend & Distributed Systems Engineer',
  'Applied AI & ML Engineer',
  'Full-Stack TypeScript Engineer',
  'Cloud & DevOps Reliability Engineer',
  'Embedded Systems & Edge AI Engineer',
];

export const CONSTRAINT_PRESETS = [
  'End-semester exams in 4 weeks',
  'College attendance & lab schedule (9 AM - 4 PM)',
  'No dedicated GPU / low-bandwidth hostel Wi-Fi',
  'Campus placement season starting next semester',
];

export const SYNC_BADGE_MAP: Record<CloudSyncState, { label: string; classes: string }> = {
  unsaved_draft: {
    label: 'Unsaved Draft (Preserved Locally)',
    classes: 'border-amber-600/70 bg-amber-950/35 text-amber-200',
  },
  local_only: {
    label: 'Saved Locally (Local Session)',
    classes: 'border-[#41495E] bg-[#1A1D26] text-[#EDF0F5]',
  },
  sync_pending: {
    label: 'Saved Locally · Cloud Sync Pending',
    classes: 'border-amber-500/80 bg-amber-950/40 text-amber-100',
  },
  synced: {
    label: 'Cloud Synced',
    classes: 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300',
  },
  sync_failed: {
    label: 'Cloud Sync Failed · Draft Retained',
    classes: 'border-[#E04F67] bg-[#9E1B32]/25 text-[#FFD6DD]',
  },
};

const DEFAULT_APTITUDE: AptitudeProfile = {
  systemsThinking: 4,
  analyticalModeling: 3,
  productDesign: 3,
  infrastructureSecurity: 3,
  preferredWorkStyle: 'builder',
};

const DEFAULT_SKILLS = [
  { name: 'C++ / Java', level: 'intermediate' as const },
  { name: 'Data Structures & Algorithms', level: 'beginner' as const },
  { name: 'SQL', level: 'beginner' as const },
];

/** Converts a loaded StudentProfile (or defaults) into a complete editable ProfileDraft. */
export function profileToDraft(profile: StudentProfile | null): ProfileDraft {
  const now = new Date().toISOString();
  if (!profile) {
    return {
      fullName: '',
      institution: '',
      branch: 'CSE',
      yearOfStudy: 3,
      cgpa: '',
      targetCareer: 'Backend & Distributed Systems Engineer',
      weeklyHoursAvailable: 14,
      targetCompletionDate: '',
      githubUsername: '',
      skills: DEFAULT_SKILLS,
      interestsText: 'Distributed Systems, Cloud APIs, AI Tooling',
      secondaryGoalsText: 'Product Company Placements, Open Source',
      constraints: ['College attendance & lab schedule (9 AM - 4 PM)'],
      aptitude: DEFAULT_APTITUDE,
      updatedAt: now,
    };
  }

  return {
    fullName: profile.fullName,
    institution: profile.institution ?? '',
    branch: profile.branch,
    yearOfStudy: profile.yearOfStudy,
    cgpa: profile.cgpa !== undefined ? String(profile.cgpa) : '',
    targetCareer: profile.targetCareer,
    weeklyHoursAvailable: profile.weeklyHoursAvailable,
    targetCompletionDate: profile.targetCompletionDate ?? '',
    githubUsername: profile.githubUsername ?? '',
    skills: profile.currentSkills,
    interestsText: profile.interests.join(', '),
    secondaryGoalsText: profile.secondaryGoals.join(', '),
    constraints: profile.constraints,
    aptitude: profile.aptitudeProfile ?? DEFAULT_APTITUDE,
    updatedAt: profile.updatedAt,
  };
}

/** Resolves initial profile intake form values from any UID-scoped draft or saved profile. */
export function createInitialProfileDraft(
  uid: string | undefined,
  existingProfile: StudentProfile | null,
): { draft: ProfileDraft; hasStoredDraft: boolean } {
  const savedDraft = uid ? readProfileDraft(uid) : null;
  if (savedDraft) {
    return { draft: savedDraft, hasStoredDraft: true };
  }
  return { draft: profileToDraft(existingProfile), hasStoredDraft: false };
}

function splitCommaList(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildCandidatePayload(
  draft: ProfileDraft,
  interests: string[],
  parsedCgpa: number | undefined,
): StudentProfileInput {
  const cleanGithub = draft.githubUsername.trim().replace(/^@/, '');
  const cleanInst = draft.institution.trim();
  const cleanDate = draft.targetCompletionDate.trim();
  return {
    fullName: draft.fullName.trim(),
    ...(cleanInst ? { institution: cleanInst } : {}),
    branch: draft.branch,
    yearOfStudy: draft.yearOfStudy,
    ...(parsedCgpa !== undefined ? { cgpa: parsedCgpa } : {}),
    currentSkills: draft.skills,
    interests,
    targetCareer: draft.targetCareer.trim(),
    secondaryGoals: splitCommaList(draft.secondaryGoalsText),
    weeklyHoursAvailable: draft.weeklyHoursAvailable,
    ...(cleanDate ? { targetCompletionDate: cleanDate } : {}),
    constraints: draft.constraints,
    ...(cleanGithub ? { githubUsername: cleanGithub } : {}),
    aptitudeProfile: draft.aptitude,
  };
}

function validateParsedCgpa(
  cgpaText: string,
): { ok: true; value: number | undefined } | { ok: false; error: string } {
  const trimmed = cgpaText.trim();
  if (!trimmed) return { ok: true, value: undefined };
  const parsed = Number(trimmed);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 10) {
    return { ok: false, error: 'CGPA must be between 0 and 10.' };
  }
  return { ok: true, value: parsed };
}

/** Validates ProfileDraft fields against StudentProfileInputSchema and returns either parsed input or an error. */
export function validateAndBuildProfileInput(
  draft: ProfileDraft,
): { ok: true; data: StudentProfileInput } | { ok: false; error: string } {
  if (draft.fullName.trim().length < 2) {
    return { ok: false, error: 'Please enter your name (at least 2 characters).' };
  }
  const interests = splitCommaList(draft.interestsText);
  if (interests.length === 0) {
    return { ok: false, error: 'Add at least one technical interest.' };
  }
  const cgpaCheck = validateParsedCgpa(draft.cgpa);
  if (!cgpaCheck.ok) return cgpaCheck;

  const validated = StudentProfileInputSchema.safeParse(
    buildCandidatePayload(draft, interests, cgpaCheck.value),
  );
  if (!validated.success) {
    return {
      ok: false,
      error: validated.error.issues[0]?.message ?? 'Please check your profile inputs.',
    };
  }
  return { ok: true, data: validated.data };
}
