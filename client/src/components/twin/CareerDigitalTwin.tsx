import { useEffect, useState } from 'react';
import { Layers, RefreshCw } from 'lucide-react';
import type {
  AdaptiveRoadmap,
  DigitalTwinScenarioInput,
  ProjectBlueprint,
  StudentProfile,
} from '@nexus/shared';
import type { ActiveTabId } from '../layout/AppShell';
import { TwinComparisonSection } from './TwinComparisonSection';
import {
  buildMergedSimulatedSkills,
  computeTwinComparisonSummary,
  hasScenarioDiverged,
  parseConstraintsList,
  type TwinPresetId,
} from './twinUtils';

interface CareerDigitalTwinProps {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
  simulatedRoadmap: AdaptiveRoadmap | null;
  simulatedScenario: DigitalTwinScenarioInput | null;
  simulatedVerificationNotes?: string;
  isBusy: boolean;
  onSimulate: (scenario: DigitalTwinScenarioInput, useNemotron: boolean) => Promise<void>;
  onCommitSimulation: () => Promise<void>;
  onDiscardSimulation: () => void;
  onNavigate?: (tab: ActiveTabId) => void;
}

function TwinNoRoadmapState({ onNavigate }: { onNavigate?: (tab: ActiveTabId) => void }) {
  return (
    <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-8 text-center space-y-4">
      <Layers className="h-9 w-9 text-[#E04F67] mx-auto" aria-hidden="true" />
      <h1 className="font-display text-xl font-bold text-[#EDF0F5]">
        Career Digital Twin Requires an Active Roadmap
      </h1>
      <p className="text-sm text-[#A6B0C0]">
        Generate your initial 30-day or 90-day roadmap first so the Digital Twin can run
        before-and-after simulations against your baseline.
      </p>
      {onNavigate && (
        <div>
          <button
            type="button"
            onClick={() => onNavigate('roadmap')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-medium cursor-pointer"
          >
            Open Career Roadmap
          </button>
        </div>
      )}
    </section>
  );
}

/** Interactive What-If Career Digital Twin simulator with atomic before/after comparison. */
export function CareerDigitalTwin({
  profile,
  roadmap,
  projects,
  simulatedRoadmap,
  simulatedScenario,
  simulatedVerificationNotes,
  isBusy,
  onSimulate,
  onCommitSimulation,
  onDiscardSimulation,
  onNavigate,
}: CareerDigitalTwinProps) {
  const [weeklyHours, setWeeklyHours] = useState(profile.weeklyHoursAvailable);
  const [targetCareer, setTargetCareer] = useState(profile.targetCareer);
  const [targetDate, setTargetDate] = useState(profile.targetCompletionDate ?? '');
  const [constraintsText, setConstraintsText] = useState(profile.constraints.join(', '));
  const [simulatedAddedSkills, setSimulatedAddedSkills] = useState<string[]>([]);
  const [presetMode, setPresetMode] = useState<TwinPresetId>('custom');
  const [useNemotron, setUseNemotron] = useState(false);
  const [twinError, setTwinError] = useState<string | null>(null);

  useEffect(() => {
    setWeeklyHours(profile.weeklyHoursAvailable);
    setTargetCareer(profile.targetCareer);
    setTargetDate(profile.targetCompletionDate ?? '');
    setConstraintsText(profile.constraints.join(', '));
  }, [
    profile.weeklyHoursAvailable,
    profile.targetCareer,
    profile.targetCompletionDate,
    profile.constraints,
  ]);

  if (!roadmap) {
    return <TwinNoRoadmapState onNavigate={onNavigate} />;
  }

  const summary = computeTwinComparisonSummary({
    profile,
    roadmap,
    projects,
    simulatedRoadmap,
    simulatedScenario,
    weeklyHours,
  });
  const parsedConstraints = parseConstraintsList(constraintsText);
  const mergedSkills = buildMergedSimulatedSkills(profile.currentSkills, simulatedAddedSkills);
  const hasUncommittedEdits = hasScenarioDiverged({
    simulatedScenario,
    weeklyHours,
    targetCareer,
    targetDate,
    parsedConstraints,
    mergedSkills,
  });

  const applyPreset = (id: Exclude<TwinPresetId, 'custom'>) => {
    setPresetMode(id);
    if (id === 'exams') {
      setWeeklyHours(Math.max(4, Math.round(profile.weeklyHoursAvailable / 2)));
      setConstraintsText(
        [...profile.constraints, 'End-semester exam preparation buffer'].join(', '),
      );
      return;
    }
    if (id === 'internship_prep') {
      setWeeklyHours(Math.min(40, Math.max(16, profile.weeklyHoursAvailable + 6)));
      setConstraintsText(
        [...profile.constraints, 'Prioritize DSA, JD gaps & mock interviews'].join(', '),
      );
      return;
    }
    if (id === 'career_switch') {
      const altRole =
        profile.careerRecommendations.find((r) => r.role !== profile.targetCareer)?.role ??
        'Cloud & DevOps Reliability Engineer';
      setTargetCareer(altRole);
      return;
    }
    const topGap = summary.baselineReadiness.skillGaps[0]?.skill;
    if (topGap && !simulatedAddedSkills.includes(topGap)) {
      setSimulatedAddedSkills((prev) => [...prev, topGap]);
    }
  };

  const handleRunSimulation = () => {
    const cleanCareer = targetCareer.trim();
    if (cleanCareer.length < 2) {
      setTwinError('Target career must be at least 2 characters.');
      return;
    }
    setTwinError(null);
    void onSimulate(
      {
        weeklyHoursAvailable: weeklyHours,
        targetCareer: cleanCareer,
        currentSkills: mergedSkills,
        constraints: parsedConstraints,
        ...(targetDate ? { targetCompletionDate: targetDate } : {}),
      },
      useNemotron,
    );
  };

  const presetItems: Array<{ id: Exclude<TwinPresetId, 'custom'>; label: string }> = [
    { id: 'exams', label: 'Academic Exams (-50% hrs)' },
    { id: 'internship_prep', label: 'Internship Prep Sprint' },
    { id: 'career_switch', label: 'Career Switch Track' },
    { id: 'skill_boost', label: 'Acquire Missing Skill' },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6">
        <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
          Module 04 · Career Digital Twin Simulation
        </span>
        <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
          Interactive What-If Career Simulator
        </h1>
        <p className="text-sm text-[#A6B0C0] mt-1">
          Adjust weekly hours, academic exam crunch, career transitions, newly acquired skills, or
          internship preparation sprints to compare timeline shifts while preserving 100% of
          completed milestones.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {presetItems.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                presetMode === preset.id
                  ? 'bg-[#9E1B32]/25 border-[#E04F67] text-[#EDF0F5]'
                  : 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0] hover:text-[#EDF0F5]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {summary.baselineReadiness.skillGaps.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#2A2F3D]/70">
            <span className="block text-xs text-[#A6B0C0] mb-1.5">
              Simulate Newly Acquired Skills (toggle gap skills to preview impact)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {summary.baselineReadiness.skillGaps.slice(0, 6).map((gap) => {
                const active = simulatedAddedSkills.includes(gap.skill);
                return (
                  <button
                    key={gap.skill}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setSimulatedAddedSkills((prev) =>
                        prev.includes(gap.skill)
                          ? prev.filter((s) => s !== gap.skill)
                          : [...prev, gap.skill],
                      )
                    }
                    className={`text-xs px-2.5 py-1 rounded border ${
                      active
                        ? 'bg-emerald-950/40 border-emerald-500/70 text-emerald-200'
                        : 'bg-[#090A0D] border-[#2A2F3D] text-[#A6B0C0]'
                    }`}
                  >
                    {active ? `+ Acquired: ${gap.skill}` : `+ ${gap.skill}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="twin-hours" className="text-[#A6B0C0]">
                Simulated Weekly Hours
              </label>
              <span className="font-mono-tech text-[#EDF0F5]">{weeklyHours}h/wk</span>
            </div>
            <input
              id="twin-hours"
              type="range"
              min={2}
              max={60}
              value={weeklyHours}
              onChange={(e) => setWeeklyHours(Number(e.target.value))}
              className="w-full accent-[#D63A55]"
            />
          </div>
          <div>
            <label htmlFor="twin-career" className="block text-xs text-[#A6B0C0] mb-1">
              Target Career
            </label>
            <input
              id="twin-career"
              type="text"
              value={targetCareer}
              onChange={(e) => setTargetCareer(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div>
            <label htmlFor="twin-date" className="block text-xs text-[#A6B0C0] mb-1">
              Target Completion Date
            </label>
            <input
              id="twin-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
          <div>
            <label htmlFor="twin-constraints" className="block text-xs text-[#A6B0C0] mb-1">
              Constraints (comma-separated)
            </label>
            <input
              id="twin-constraints"
              type="text"
              value={constraintsText}
              onChange={(e) => setConstraintsText(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>
        </div>

        {twinError && (
          <div
            role="alert"
            className="mt-3 p-3 rounded-lg border border-[#E04F67] bg-[#9E1B32]/20 text-xs text-[#FFD6DD]"
          >
            {twinError}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#2A2F3D]">
          <label className="inline-flex items-center gap-2.5 text-xs text-[#A6B0C0] cursor-pointer py-1">
            <input
              type="checkbox"
              checked={useNemotron}
              onChange={(e) => setUseNemotron(e.target.checked)}
              className="h-6 w-6 accent-[#D63A55] cursor-pointer"
            />
            Invoke NVIDIA Nemotron 3 verification agent (falls back gracefully to Gemini if
            unconfigured)
          </label>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleRunSimulation}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Run Digital Twin Simulation
          </button>
        </div>
      </section>

      {simulatedRoadmap && summary.simulatedReadiness && (
        <TwinComparisonSection
          roadmap={roadmap}
          simulatedRoadmap={simulatedRoadmap}
          baselineReadiness={summary.baselineReadiness}
          simulatedReadiness={summary.simulatedReadiness}
          originalWeeks={summary.originalWeeks}
          simWeeks={summary.simWeeks}
          originalRemainingHours={summary.originalRemainingHours}
          simRemainingHours={summary.simRemainingHours}
          simHoursBudget={summary.simHoursBudget}
          simulatedVerificationNotes={simulatedVerificationNotes}
          hasUncommittedEdits={hasUncommittedEdits}
          isBusy={isBusy}
          onDiscardSimulation={onDiscardSimulation}
          onCommitSimulation={onCommitSimulation}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
