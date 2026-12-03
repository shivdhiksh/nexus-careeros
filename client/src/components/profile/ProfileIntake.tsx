import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import type {
  CareerRecommendation,
  EngineeringBranch,
  StudentProfile,
  StudentProfileInput,
} from '@nexus/shared';
import { writeProfileDraft, type CloudSyncState, type ProfileDraft } from '../../lib/storage';
import {
  BRANCH_OPTIONS,
  CAREER_PRESETS,
  createInitialProfileDraft,
  profileToDraft,
  SYNC_BADGE_MAP,
  validateAndBuildProfileInput,
} from './profileDraftUtils';
import {
  CareerRecommendationsSection,
  ConstraintsAndAptitudeSection,
  SkillsEditorSection,
} from './ProfileSubsections';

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

function resolveBadgeStatus(syncStatus: CloudSyncState, hasUnsavedDraft: boolean): CloudSyncState {
  if (syncStatus === 'sync_pending' || syncStatus === 'sync_failed') return syncStatus;
  return hasUnsavedDraft ? 'unsaved_draft' : syncStatus;
}

/** Student intelligence intake form with UID-scoped draft recovery and async hydration protection. */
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
  const initialSeed = useRef(createInitialProfileDraft(uid, existingProfile));
  const [form, setForm] = useState<ProfileDraft>(initialSeed.current.draft);
  const [hasUnsavedDraft, setHasUnsavedDraft] = useState(initialSeed.current.hasStoredDraft);
  const [formError, setFormError] = useState<string | null>(null);
  const hasUserEditedRef = useRef(initialSeed.current.hasStoredDraft);
  const lastAppliedProfileAtRef = useRef(existingProfile?.updatedAt ?? '');

  // Hydrate asynchronous loaded profile cleanly when the user has not entered uncommitted edits (WEBSITE-04).
  useEffect(() => {
    if (!existingProfile?.updatedAt) return;
    if (existingProfile.updatedAt === lastAppliedProfileAtRef.current) return;
    lastAppliedProfileAtRef.current = existingProfile.updatedAt;

    if (!hasUserEditedRef.current || existingProfile.updatedAt >= form.updatedAt) {
      setForm(profileToDraft(existingProfile));
      hasUserEditedRef.current = false;
      setHasUnsavedDraft(false);
    }
  }, [existingProfile, form.updatedAt]);

  const updateForm = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => {
    hasUserEditedRef.current = true;
    setHasUnsavedDraft(true);
    setForm((prev) => {
      const next: ProfileDraft = { ...prev, [key]: value, updatedAt: new Date().toISOString() };
      if (uid) writeProfileDraft(uid, next);
      return next;
    });
  };

  const syncBadge = SYNC_BADGE_MAP[resolveBadgeStatus(syncStatus, hasUnsavedDraft)];

  const submitForm = async (action: (input: StudentProfileInput) => Promise<void>) => {
    const res = validateAndBuildProfileInput(form);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    setFormError(null);
    hasUserEditedRef.current = false;
    await action(res.data);
  };

  const handleSubmitAnalyze = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    await submitForm(onAnalyzeAndSave);
  };

  const effectiveStatus = resolveBadgeStatus(syncStatus, hasUnsavedDraft);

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
              Capture your branch, current semester reality, skill baseline, and weekly availability
              so NEXUS AI calibrates realistic career paths and roadmaps.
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
              <label
                htmlFor="student-name"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Full Name *
              </label>
              <input
                id="student-name"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => updateForm('fullName', e.target.value)}
                placeholder="e.g., Aarav Sharma"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label
                htmlFor="student-institution"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                College / University (Optional)
              </label>
              <input
                id="student-institution"
                type="text"
                value={form.institution}
                onChange={(e) => updateForm('institution', e.target.value)}
                placeholder="e.g., NIT / State Engineering College"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label
                htmlFor="student-branch"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Engineering Branch *
              </label>
              <select
                id="student-branch"
                value={form.branch}
                onChange={(e) => updateForm('branch', e.target.value as EngineeringBranch)}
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
              <label
                htmlFor="student-year"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Year of Study *
              </label>
              <select
                id="student-year"
                value={form.yearOfStudy}
                onChange={(e) => updateForm('yearOfStudy', Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <option value={1}>1st Year (B.Tech / B.E.)</option>
                <option value={2}>2nd Year (B.Tech / B.E.)</option>
                <option value={3}>3rd Year (B.Tech / B.E.)</option>
                <option value={4}>4th Year / Final Year</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="student-cgpa"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Current CGPA (0–10, Optional)
              </label>
              <input
                id="student-cgpa"
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={form.cgpa}
                onChange={(e) => updateForm('cgpa', e.target.value)}
                placeholder="e.g., 8.2"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>

            <div>
              <label
                htmlFor="github-handle"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                GitHub Username (Optional)
              </label>
              <input
                id="github-handle"
                type="text"
                value={form.githubUsername}
                onChange={(e) => updateForm('githubUsername', e.target.value)}
                placeholder="e.g., octocat"
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#2A2F3D]">
            <div className="md:col-span-2">
              <label
                htmlFor="target-career"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Target Career Track *
              </label>
              <input
                id="target-career"
                type="text"
                required
                list="career-presets"
                value={form.targetCareer}
                onChange={(e) => updateForm('targetCareer', e.target.value)}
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
                    onClick={() => updateForm('targetCareer', preset)}
                    className={`text-[11px] px-2.5 py-1 rounded border transition-colors ${
                      form.targetCareer === preset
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
                    {form.weeklyHoursAvailable} hrs/wk
                  </span>
                </div>
                <input
                  id="weekly-hours"
                  type="range"
                  min={2}
                  max={60}
                  value={form.weeklyHoursAvailable}
                  onChange={(e) => updateForm('weeklyHoursAvailable', Number(e.target.value))}
                  className="w-full accent-[#D63A55]"
                />
              </div>
              <div>
                <label
                  htmlFor="target-date"
                  className="block text-xs font-medium text-[#A6B0C0] mb-1"
                >
                  Target Completion Date (Optional)
                </label>
                <input
                  id="target-date"
                  type="date"
                  value={form.targetCompletionDate}
                  onChange={(e) => updateForm('targetCompletionDate', e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
                />
              </div>
            </div>
          </div>

          <SkillsEditorSection
            skills={form.skills}
            onChangeSkills={(next) => updateForm('skills', next)}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#2A2F3D]">
            <div>
              <label
                htmlFor="interests-input"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Technical Interests (comma-separated) *
              </label>
              <input
                id="interests-input"
                type="text"
                required
                value={form.interestsText}
                onChange={(e) => updateForm('interestsText', e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
            <div>
              <label
                htmlFor="goals-input"
                className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
              >
                Secondary Goals (Campus Placements, GATE, GSoC, etc.)
              </label>
              <input
                id="goals-input"
                type="text"
                value={form.secondaryGoalsText}
                onChange={(e) => updateForm('secondaryGoalsText', e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              />
            </div>
          </div>

          <ConstraintsAndAptitudeSection
            constraints={form.constraints}
            aptitude={form.aptitude}
            onChangeConstraints={(next) => updateForm('constraints', next)}
            onChangeAptitude={(next) => updateForm('aptitude', next)}
          />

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
              onClick={() => void submitForm(onSaveProfileOnly)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-sm font-medium text-[#EDF0F5]"
            >
              Save Profile Locally / Cloud
            </button>
          </div>
        </form>
      </section>

      {existingProfile && (
        <CareerRecommendationsSection
          profile={existingProfile}
          isBusy={isBusy}
          onApplyRecommendation={onApplyRecommendation}
        />
      )}
    </div>
  );
}
