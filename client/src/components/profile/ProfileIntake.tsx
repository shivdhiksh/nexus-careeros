import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Plus, RefreshCw, Sparkles, Trash2, CheckCircle2 } from 'lucide-react';
import {
  StudentProfileInputSchema,
  type AptitudeProfile,
  type CareerRecommendation,
  type EngineeringBranch,
  type SkillLevel,
  type StudentProfile,
  type StudentProfileInput,
  type StudentSkill,
} from '@nexus/shared';
import {
  readProfileDraft,
  writeProfileDraft,
  type CloudSyncState,
} from '../../lib/storage';

interface ProfileIntakeProps {
  uid?: string;
  existingProfile: StudentProfile | null;
  syncStatus?: CloudSyncState;
  isBusy: boolean;
  onSaveProfileOnly: (input: StudentProfileInput) => Promise<void>;
  onAnalyzeAndSave: (input: StudentProfileInput) => Promise<void>;
  onApplyRecommendation: (rec: CareerRecommendation) => Promise<void>;
  onRetryCloudSync?: () => Promise<void>;
}

const BRANCH_OPTIONS: Array<{ value: EngineeringBranch; label: string }> = [
  { value: 'CSE', label: 'Computer Science & Engineering (CSE)' },
  { value: 'IT', label: 'Information Technology (IT)' },
  { value: 'AI_DS', label: 'AI & Data Science (AI&DS)' },
  { value: 'ECE', label: 'Electronics & Communication (ECE)' },
  { value: 'EEE', label: 'Electrical & Electronics (EEE)' },
  { value: 'MECH', label: 'Mechanical Engineering' },
  { value: 'CIVIL', label: 'Civil Engineering' },
  { value: 'OTHER', label: 'Other Engineering Branch' },
];

const CAREER_PRESETS = [
  'Backend & Distributed Systems Engineer',
  'Applied AI & ML Engineer',
  'Full-Stack TypeScript Engineer',
  'Cloud & DevOps Reliability Engineer',
  'Embedded Systems & Edge AI Engineer',
];

const CONSTRAINT_PRESETS = [
  'End-semester exams in 4 weeks',
  'College attendance & lab schedule (9 AM - 4 PM)',
  'No dedicated GPU / low-bandwidth hostel Wi-Fi',
  'Campus placement season starting next semester',
];

const SYNC_BADGE_MAP: Record<CloudSyncState, { label: string; classes: string }> = {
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

export function ProfileIntake({
  uid,
  existingProfile,
  syncStatus = 'unsaved_draft',
  isBusy,
  onSaveProfileOnly,
  onAnalyzeAndSave,
  onApplyRecommendation,
  onRetryCloudSync,
}: ProfileIntakeProps) {
  const initialDraft = useRef(uid ? readProfileDraft(uid) : null);
  const draftSeed = initialDraft.current;
  const hasMountedRef = useRef(false);

  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(Boolean(draftSeed));
  const [fullName, setFullName] = useState(draftSeed?.fullName ?? existingProfile?.fullName ?? '');
  const [institution, setInstitution] = useState(
    draftSeed?.institution ?? existingProfile?.institution ?? '',
  );
  const [branch, setBranch] = useState<EngineeringBranch>(
    draftSeed?.branch ?? existingProfile?.branch ?? 'CSE',
  );
  const [yearOfStudy, setYearOfStudy] = useState<number>(
    draftSeed?.yearOfStudy ?? existingProfile?.yearOfStudy ?? 3,
  );
  const [cgpa, setCgpa] = useState<string>(
    draftSeed?.cgpa ?? (existingProfile?.cgpa !== undefined ? String(existingProfile.cgpa) : ''),
  );
  const [targetCareer, setTargetCareer] = useState(
    draftSeed?.targetCareer ??
      existingProfile?.targetCareer ??
      'Backend & Distributed Systems Engineer',
  );
  const [weeklyHoursAvailable, setWeeklyHoursAvailable] = useState<number>(
    draftSeed?.weeklyHoursAvailable ?? existingProfile?.weeklyHoursAvailable ?? 14,
  );
  const [targetCompletionDate, setTargetCompletionDate] = useState(
    draftSeed?.targetCompletionDate ?? existingProfile?.targetCompletionDate ?? '',
  );
  const [githubUsername, setGithubUsername] = useState(
    draftSeed?.githubUsername ?? existingProfile?.githubUsername ?? '',
  );

  const [skills, setSkills] = useState<StudentSkill[]>(
    draftSeed?.skills ??
      existingProfile?.currentSkills ?? [
        { name: 'C++ / Java', level: 'intermediate' },
        { name: 'Data Structures & Algorithms', level: 'beginner' },
        { name: 'SQL', level: 'beginner' },
      ],
  );
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillLevel, setNewSkillLevel] = useState<SkillLevel>('beginner');

  const [interestsText, setInterestsText] = useState(
    draftSeed?.interestsText ??
      existingProfile?.interests.join(', ') ??
      'Distributed Systems, Cloud APIs, AI Tooling',
  );
  const [secondaryGoalsText, setSecondaryGoalsText] = useState(
    draftSeed?.secondaryGoalsText ??
      existingProfile?.secondaryGoals.join(', ') ??
      'Product Company Placements, Open Source',
  );
  const [constraints, setConstraints] = useState<string[]>(
    draftSeed?.constraints ??
      existingProfile?.constraints ?? ['College attendance & lab schedule (9 AM - 4 PM)'],
  );
  const [customConstraint, setCustomConstraint] = useState('');
  const [aptitude, setAptitude] = useState<AptitudeProfile>(
    draftSeed?.aptitude ??
      existingProfile?.aptitudeProfile ?? {
        systemsThinking: 4,
        analyticalModeling: 3,
        productDesign: 3,
        infrastructureSecurity: 3,
        preferredWorkStyle: 'builder',
      },
  );
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (!uid) return;
    setHasUnsavedDraft(true);
    writeProfileDraft(uid, {
      fullName,
      institution,
      branch,
      yearOfStudy,
      cgpa,
      targetCareer,
      weeklyHoursAvailable,
      targetCompletionDate,
      githubUsername,
      skills,
      interestsText,
      secondaryGoalsText,
      constraints,
      aptitude,
      updatedAt: new Date().toISOString(),
    });
  }, [
    uid,
    fullName,
    institution,
    branch,
    yearOfStudy,
    cgpa,
    targetCareer,
    weeklyHoursAvailable,
    targetCompletionDate,
    githubUsername,
    skills,
    interestsText,
    secondaryGoalsText,
    constraints,
    aptitude,
  ]);

  useEffect(() => {
    if (existingProfile?.updatedAt) {
      setHasUnsavedDraft(false);
    }
    if (existingProfile?.targetCareer) {
      setTargetCareer(existingProfile.targetCareer);
    }
  }, [existingProfile?.targetCareer, existingProfile?.updatedAt]);

  const effectiveStatus: CloudSyncState =
    syncStatus === 'sync_pending' || syncStatus === 'sync_failed'
      ? syncStatus
      : hasUnsavedDraft
        ? 'unsaved_draft'
        : syncStatus;
  const syncBadge = SYNC_BADGE_MAP[effectiveStatus];

  const buildInput = (): StudentProfileInput | null => {
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setFormError('Please enter your name (at least 2 characters).');
      return null;
    }

    const interests = interestsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (interests.length === 0) {
      setFormError('Add at least one technical interest.');
      return null;
    }

    const secondaryGoals = secondaryGoalsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedCgpa = cgpa.trim() ? Number(cgpa) : undefined;
    if (parsedCgpa !== undefined && (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10)) {
      setFormError('CGPA must be between 0 and 10.');
      return null;
    }

    const cleanGithub = githubUsername.trim().replace(/^@/, '');
    const candidate: StudentProfileInput = {
      fullName: cleanName,
      ...(institution.trim() ? { institution: institution.trim() } : {}),
      branch,
      yearOfStudy,
      ...(parsedCgpa !== undefined ? { cgpa: parsedCgpa } : {}),
      currentSkills: skills,
      interests,
      targetCareer: targetCareer.trim(),
      secondaryGoals,
      weeklyHoursAvailable,
      ...(targetCompletionDate.trim() ? { targetCompletionDate: targetCompletionDate.trim() } : {}),
      constraints,
      ...(cleanGithub ? { githubUsername: cleanGithub } : {}),
      aptitudeProfile: aptitude,
    };

    const validated = StudentProfileInputSchema.safeParse(candidate);
    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      setFormError(firstIssue?.message ?? 'Please check your profile inputs.');
      return null;
    }

    setFormError(null);
    return validated.data;
  };

  const handleAddSkill = () => {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) return;
    setSkills((prev) => [...prev, { name: trimmed, level: newSkillLevel }]);
    setNewSkillName('');
  };

  const handleToggleConstraint = (value: string) => {
    setConstraints((prev) =>
      prev.includes(value) ? prev.filter((c) => c !== value) : [...prev, value],
    );
  };

  const handleSubmitAnalyze = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = buildInput();
    if (!input) return;
    await onAnalyzeAndSave(input);
  };

  const handleSaveOnly = async () => {
    const input = buildInput();
    if (!input) return;
    await onSaveProfileOnly(input);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
              Module 01 · Student Intelligence Profile
            </span>
            <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
              Engineering Profile & Constraints
            </h1>
            <p className="text-sm text-[#A6B0C0] mt-1">
              Capture your branch, current semester reality, skill baseline, and weekly availability so
              NEXUS AI calibrates realistic career paths and roadmaps.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              className={`font-mono-tech text-[11px] px-2.5 py-1 rounded border ${syncBadge.classes}`}
            >
              {syncBadge.label}
            </span>
            {(effectiveStatus === 'sync_pending' || effectiveStatus === 'sync_failed') &&
              onRetryCloudSync && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onRetryCloudSync()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-300 hover:bg-amber-200 text-[#090A0D] text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Retry Sync
                </button>
              )}
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-lg border border-[#E04F67] bg-[#9E1B32]/20 text-sm text-[#FFD6DD]"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmitAnalyze} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="student-name" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Full Name *
              </label>
              <input
                id="student-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label htmlFor="student-institution" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                College / University (Optional)
              </label>
              <input
                id="student-institution"
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="e.g., NIT / State Engineering College"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label htmlFor="student-branch" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Engineering Branch *
              </label>
              <select
                id="student-branch"
                value={branch}
                onChange={(e) => setBranch(e.target.value as EngineeringBranch)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                {BRANCH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="student-year" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Year of Study *
              </label>
              <select
                id="student-year"
                value={yearOfStudy}
                onChange={(e) => setYearOfStudy(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <option value={1}>1st Year (B.Tech / B.E.)</option>
                <option value={2}>2nd Year (B.Tech / B.E.)</option>
                <option value={3}>3rd Year (B.Tech / B.E.)</option>
                <option value={4}>4th Year / Final Year</option>
              </select>
            </div>

            <div>
              <label htmlFor="student-cgpa" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Current CGPA (0–10, Optional)
              </label>
              <input
                id="student-cgpa"
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={cgpa}
                onChange={(e) => setCgpa(e.target.value)}
                placeholder="e.g., 8.2"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label htmlFor="github-handle" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                GitHub Username (Optional)
              </label>
              <input
                id="github-handle"
                type="text"
                value={githubUsername}
                onChange={(e) => setGithubUsername(e.target.value)}
                placeholder="e.g., octocat"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
          </div>

          {/* Target Career + Availability */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#2A2F3D]">
            <div className="md:col-span-2">
              <label htmlFor="target-career" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Target Career Track *
              </label>
              <input
                id="target-career"
                type="text"
                required
                list="career-presets"
                value={targetCareer}
                onChange={(e) => setTargetCareer(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
              <datalist id="career-presets">
                {CAREER_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {CAREER_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetCareer(preset)}
                    className={`text-[11px] px-2.5 py-1 rounded border transition-colors ${
                      targetCareer === preset
                        ? 'bg-[#9E1B32] border-[#E04F67] text-white'
                        : 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0] hover:text-[#EDF0F5]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="weekly-hours" className="text-xs font-medium text-[#A6B0C0]">
                    Weekly Study Time
                  </label>
                  <span className="font-mono-tech text-xs text-[#EDF0F5]">
                    {weeklyHoursAvailable} hrs/wk
                  </span>
                </div>
                <input
                  id="weekly-hours"
                  type="range"
                  min={2}
                  max={60}
                  value={weeklyHoursAvailable}
                  onChange={(e) => setWeeklyHoursAvailable(Number(e.target.value))}
                  className="w-full accent-[#D63A55]"
                />
              </div>
              <div>
                <label htmlFor="target-date" className="block text-xs font-medium text-[#A6B0C0] mb-1">
                  Target Completion Date (Optional)
                </label>
                <input
                  id="target-date"
                  type="date"
                  value={targetCompletionDate}
                  onChange={(e) => setTargetCompletionDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
                />
              </div>
            </div>
          </div>

          {/* Skills Builder */}
          <div className="pt-2 border-t border-[#2A2F3D]">
            <h2 className="text-sm font-semibold text-[#EDF0F5] mb-2">Current Skills</h2>
            <div className="flex flex-wrap gap-2 mb-3">
              {skills.map((skill, idx) => (
                <span
                  key={skill.name}
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#090A0D] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                >
                  <span>{skill.name}</span>
                  <span className="font-mono-tech text-[10px] uppercase text-[#FF99AA]">
                    {skill.level}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${skill.name}`}
                    onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 -mr-1 text-[#A6B0C0] hover:text-[#E04F67] rounded"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                aria-label="Add skill name"
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSkill();
                  }
                }}
                placeholder="Add skill (e.g., TypeScript, React, Python)"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
              <select
                aria-label="New skill proficiency"
                value={newSkillLevel}
                onChange={(e) => setNewSkillLevel(e.target.value as SkillLevel)}
                className="px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
              <button
                type="button"
                onClick={handleAddSkill}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Skill
              </button>
            </div>
          </div>

          {/* Interests, Goals & Constraints */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#2A2F3D]">
            <div>
              <label htmlFor="interests-input" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Technical Interests (comma-separated) *
              </label>
              <input
                id="interests-input"
                type="text"
                required
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label htmlFor="goals-input" className="block text-xs font-medium text-[#A6B0C0] mb-1.5">
                Secondary Goals (Campus Placements, GATE, GSoC, etc.)
              </label>
              <input
                id="goals-input"
                type="text"
                value={secondaryGoalsText}
                onChange={(e) => setSecondaryGoalsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#2A2F3D]">
            <span className="block text-xs font-medium text-[#A6B0C0] mb-2">
              Academic & Resource Constraints
            </span>
            <div className="flex flex-wrap gap-2 mb-3">
              {CONSTRAINT_PRESETS.map((preset) => {
                const active = constraints.includes(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleToggleConstraint(preset)}
                    className={`text-xs px-3 py-1.5 rounded-md border transition-colors ${
                      active
                        ? 'bg-[#9E1B32]/30 border-[#E04F67] text-[#EDF0F5]'
                        : 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Add custom constraint"
                value={customConstraint}
                onChange={(e) => setCustomConstraint(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const val = customConstraint.trim();
                    if (val && !constraints.includes(val)) {
                      setConstraints((prev) => [...prev, val]);
                      setCustomConstraint('');
                    }
                  }
                }}
                placeholder="Add custom constraint (e.g., Part-time tutoring 6h/wk)"
                className="flex-1 px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
              <button
                type="button"
                onClick={() => {
                  const val = customConstraint.trim();
                  if (val && !constraints.includes(val)) {
                    setConstraints((prev) => [...prev, val]);
                    setCustomConstraint('');
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-[#1A1D26] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                Add
              </button>
            </div>
          </div>

          {/* Interest & Aptitude Assessment (Block 1) */}
          <div className="p-4 rounded-xl bg-[#090A0D]/70 border border-[#2A2F3D] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#FF99AA] font-mono-tech">
                Interest & Aptitude Signal Matrix
              </span>
              <div className="flex items-center gap-2">
                <label htmlFor="apt-work-style" className="text-xs text-[#A6B0C0]">
                  Preferred Style
                </label>
                <select
                  id="apt-work-style"
                  value={aptitude.preferredWorkStyle}
                  onChange={(e) =>
                    setAptitude((prev) => ({
                      ...prev,
                      preferredWorkStyle: e.target.value as AptitudeProfile['preferredWorkStyle'],
                    }))
                  }
                  className="px-2.5 py-1 rounded bg-[#12141A] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
                >
                  <option value="builder">Product Builder</option>
                  <option value="architect">Systems Architect</option>
                  <option value="researcher">AI / Data Researcher</option>
                  <option value="operator">Cloud & Security Operator</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {(
                [
                  ['systemsThinking', 'Systems & Backend'],
                  ['analyticalModeling', 'Data & AI Modeling'],
                  ['productDesign', 'Product & UI Engineering'],
                  ['infrastructureSecurity', 'Cloud & Security'],
                ] as const
              ).map(([field, label]) => (
                <div key={field}>
                  <div className="flex justify-between mb-1">
                    <label htmlFor={`apt-${field}`} className="text-[#A6B0C0]">
                      {label}
                    </label>
                    <span className="font-mono-tech text-[#EDF0F5]">{aptitude[field]}/5</span>
                  </div>
                  <input
                    id={`apt-${field}`}
                    type="range"
                    min={1}
                    max={5}
                    value={aptitude[field]}
                    onChange={(e) =>
                      setAptitude((prev) => ({ ...prev, [field]: Number(e.target.value) }))
                    }
                    className="w-full accent-[#D63A55]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#2A2F3D]">
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Save & Analyze Career Fit with Gemini
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleSaveOnly}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-sm font-medium text-[#EDF0F5]"
            >
              Save Profile Locally / Cloud
            </button>
          </div>
        </form>
      </section>

      {/* Personalized Career Recommendations */}
      {existingProfile && existingProfile.careerRecommendations.length > 0 && (
        <section
          aria-labelledby="career-recs-heading"
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6"
        >
          <h2 id="career-recs-heading" className="font-display text-xl font-bold text-[#EDF0F5] mb-1">
            Personalized Career Fit Analysis
          </h2>
          <p className="text-xs text-[#A6B0C0] mb-4">
            Generated from your engineering branch, existing skills, interests, and schedule capacity.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {existingProfile.careerRecommendations.map((rec) => {
              const isSelected = existingProfile.targetCareer === rec.role;
              return (
                <article
                  key={rec.role}
                  className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#9E1B32]/15 border-[#E04F67]'
                      : 'bg-[#090A0D]/70 border-[#2A2F3D]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-base text-[#EDF0F5]">{rec.role}</h3>
                      <span className="font-mono-tech text-xs px-2 py-0.5 rounded bg-[#1A1D26] border border-[#2A2F3D] text-[#FF99AA]">
                        {rec.fitScore}% fit
                      </span>
                    </div>
                    <p className="text-xs text-[#A6B0C0] leading-relaxed">{rec.rationale}</p>
                    <div className="text-[11px] font-mono-tech text-[#A6B0C0]">
                      Est. ramp: ~{rec.timelineEstimateWeeks} weeks
                    </div>
                    {rec.strengthsMatched && rec.strengthsMatched.length > 0 && (
                      <div className="text-[11px] text-emerald-300">
                        Strengths: {rec.strengthsMatched.slice(0, 3).join(', ')}
                      </div>
                    )}
                    {rec.alternativePathways && rec.alternativePathways.length > 0 && (
                      <div className="text-[11px] text-[#8E98AB]">
                        Alt pathways: {rec.alternativePathways.slice(0, 2).join(' · ')}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1 pt-1">
                      {rec.missingCoreSkills.slice(0, 5).map((ms) => (
                        <span
                          key={ms}
                          className="text-[10px] px-2 py-0.5 rounded bg-[#1A1D26] border border-[#2A2F3D] text-[#A6B0C0]"
                        >
                          Gap: {ms}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSelected || isBusy}
                    onClick={() => onApplyRecommendation(rec)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-60 border border-[#2A2F3D] text-xs font-medium text-[#EDF0F5]"
                  >
                    {isSelected ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Active Target Track
                      </>
                    ) : (
                      'Set as Target Track'
                    )}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
