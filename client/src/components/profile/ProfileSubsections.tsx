import { useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type {
  AptitudeProfile,
  CareerRecommendation,
  SkillLevel,
  StudentProfile,
  StudentSkill,
} from '@nexus/shared';
import { CONSTRAINT_PRESETS } from './profileDraftUtils';

interface SkillsEditorProps {
  skills: StudentSkill[];
  onChangeSkills: (next: StudentSkill[]) => void;
}

export function SkillsEditorSection({ skills, onChangeSkills }: SkillsEditorProps) {
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillLevel, setNewSkillLevel] = useState<SkillLevel>('beginner');

  const handleAddSkill = () => {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    if (skills.some((s) => s.name.toLowerCase() === trimmed.toLowerCase())) return;
    onChangeSkills([...skills, { name: trimmed, level: newSkillLevel }]);
    setNewSkillName('');
  };

  return (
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
              onClick={() => onChangeSkills(skills.filter((_, i) => i !== idx))}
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
            if (e.key !== 'Enter') return;
            e.preventDefault();
            handleAddSkill();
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
  );
}

interface ConstraintsAndAptitudeProps {
  constraints: string[];
  aptitude: AptitudeProfile;
  onChangeConstraints: (next: string[]) => void;
  onChangeAptitude: (next: AptitudeProfile) => void;
}

const APTITUDE_AXES = [
  ['systemsThinking', 'Systems & Backend'],
  ['analyticalModeling', 'Data & AI Modeling'],
  ['productDesign', 'Product & UI Engineering'],
  ['infrastructureSecurity', 'Cloud & Security'],
] as const;

export function ConstraintsAndAptitudeSection({
  constraints,
  aptitude,
  onChangeConstraints,
  onChangeAptitude,
}: ConstraintsAndAptitudeProps) {
  const [customConstraint, setCustomConstraint] = useState('');

  const handleToggleConstraint = (value: string) => {
    const exists = constraints.includes(value);
    onChangeConstraints(exists ? constraints.filter((c) => c !== value) : [...constraints, value]);
  };

  const addCustomConstraint = () => {
    const val = customConstraint.trim();
    if (!val || constraints.includes(val)) return;
    onChangeConstraints([...constraints, val]);
    setCustomConstraint('');
  };

  return (
    <>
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
              if (e.key !== 'Enter') return;
              e.preventDefault();
              addCustomConstraint();
            }}
            placeholder="Add custom constraint (e.g., Part-time tutoring 6h/wk)"
            className="flex-1 px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
          />
          <button
            type="button"
            onClick={addCustomConstraint}
            className="px-3.5 py-2 rounded-lg bg-[#1A1D26] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
          >
            Add
          </button>
        </div>
      </div>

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
                onChangeAptitude({
                  ...aptitude,
                  preferredWorkStyle: e.target.value as AptitudeProfile['preferredWorkStyle'],
                })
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
          {APTITUDE_AXES.map(([field, label]) => (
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
                onChange={(e) => onChangeAptitude({ ...aptitude, [field]: Number(e.target.value) })}
                className="w-full accent-[#D63A55]"
              />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

interface CareerRecommendationsSectionProps {
  profile: StudentProfile;
  isBusy: boolean;
  onApplyRecommendation: (rec: CareerRecommendation) => Promise<void>;
}

export function CareerRecommendationsSection({
  profile,
  isBusy,
  onApplyRecommendation,
}: CareerRecommendationsSectionProps) {
  if (profile.careerRecommendations.length === 0) return null;
  return (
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
        {profile.careerRecommendations.map((rec) => {
          const isSelected = profile.targetCareer === rec.role;
          return (
            <article
              key={rec.role}
              className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                isSelected ? 'bg-[#9E1B32]/15 border-[#E04F67]' : 'bg-[#090A0D]/70 border-[#2A2F3D]'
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
  );
}
