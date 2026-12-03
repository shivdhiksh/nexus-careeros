import { useEffect, useState } from 'react';
import { ArrowRight, Check, Layers, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  calculateReadiness,
  type AdaptiveRoadmap,
  type DigitalTwinScenarioInput,
  type ProjectBlueprint,
  type StudentProfile,
} from '@nexus/shared';
import type { ActiveTabId } from '../layout/AppShell';

type TwinPresetId = 'custom' | 'exams' | 'career_switch' | 'skill_boost' | 'internship_prep';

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

  const parsedConstraints = constraintsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  const baselineReadiness = calculateReadiness({ profile, roadmap, projects });

  const activeSimScenario = simulatedScenario;
  const careerChanged = activeSimScenario
    ? activeSimScenario.targetCareer.trim() !== profile.targetCareer
    : false;
  const simulatedProfile = activeSimScenario
    ? (() => {
        const next: StudentProfile = {
          ...profile,
          weeklyHoursAvailable: activeSimScenario.weeklyHoursAvailable,
          targetCareer: activeSimScenario.targetCareer.trim() || profile.targetCareer,
          currentSkills: activeSimScenario.currentSkills,
          requiredSkillsForTarget: careerChanged ? [] : profile.requiredSkillsForTarget,
          constraints: activeSimScenario.constraints,
        };
        if (activeSimScenario.targetCompletionDate) {
          next.targetCompletionDate = activeSimScenario.targetCompletionDate;
        } else {
          delete next.targetCompletionDate;
        }
        return next;
      })()
    : null;

  const expectedSkillsKey = [
    ...profile.currentSkills.map((s) => `${s.name}:${s.level}`),
    ...simulatedAddedSkills.map((name) => `${name}:intermediate`),
  ].join('|');
  const scenarioSkillsKey = simulatedScenario
    ? simulatedScenario.currentSkills.map((s) => `${s.name}:${s.level}`).join('|')
    : '';

  const hasUncommittedEdits = Boolean(
    simulatedScenario &&
      (weeklyHours !== simulatedScenario.weeklyHoursAvailable ||
        targetCareer.trim() !== simulatedScenario.targetCareer ||
        targetDate !== (simulatedScenario.targetCompletionDate ?? '') ||
        parsedConstraints.join('|') !== simulatedScenario.constraints.join('|') ||
        expectedSkillsKey !== scenarioSkillsKey),
  );

  const simulatedReadiness =
    simulatedRoadmap && simulatedProfile
      ? calculateReadiness({
          profile: simulatedProfile,
          roadmap: simulatedRoadmap,
          projects,
        })
      : null;

  const originalRemainingHours = roadmap.nodes
    .filter((n) => n.status !== 'completed')
    .reduce((s, n) => s + n.estimatedHours, 0);
  const originalWeeks = Math.ceil(originalRemainingHours / Math.max(2, roadmap.weeklyHoursBudget));

  const simRemainingHours = simulatedRoadmap
    ? simulatedRoadmap.nodes
        .filter((n) => n.status !== 'completed')
        .reduce((s, n) => s + n.estimatedHours, 0)
    : 0;
  const simHoursBudget = simulatedScenario?.weeklyHoursAvailable ?? weeklyHours;
  const simWeeks = simulatedRoadmap
    ? Math.ceil(simRemainingHours / Math.max(2, simHoursBudget))
    : 0;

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

        {/* Quick Scenario Presets */}
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            {
              id: 'exams' as const,
              label: 'Academic Exams (-50% hrs)',
              apply: () => {
                setPresetMode('exams');
                setWeeklyHours(Math.max(4, Math.round(profile.weeklyHoursAvailable / 2)));
                setConstraintsText(
                  [...profile.constraints, 'End-semester exam preparation buffer'].join(', '),
                );
              },
            },
            {
              id: 'internship_prep' as const,
              label: 'Internship Prep Sprint',
              apply: () => {
                setPresetMode('internship_prep');
                setWeeklyHours(Math.min(40, Math.max(16, profile.weeklyHoursAvailable + 6)));
                setConstraintsText(
                  [...profile.constraints, 'Prioritize DSA, JD gaps & mock interviews'].join(', '),
                );
              },
            },
            {
              id: 'career_switch' as const,
              label: 'Career Switch Track',
              apply: () => {
                setPresetMode('career_switch');
                const altRole =
                  profile.careerRecommendations.find((r) => r.role !== profile.targetCareer)?.role ??
                  'Cloud & DevOps Reliability Engineer';
                setTargetCareer(altRole);
              },
            },
            {
              id: 'skill_boost' as const,
              label: 'Acquire Missing Skill',
              apply: () => {
                setPresetMode('skill_boost');
                const topGap = baselineReadiness.skillGaps[0]?.skill;
                if (topGap && !simulatedAddedSkills.includes(topGap)) {
                  setSimulatedAddedSkills((prev) => [...prev, topGap]);
                }
              },
            },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={preset.apply}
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

        {baselineReadiness.skillGaps.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#2A2F3D]/70">
            <span className="block text-xs text-[#A6B0C0] mb-1.5">
              Simulate Newly Acquired Skills (toggle gap skills to preview impact)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {baselineReadiness.skillGaps.slice(0, 6).map((gap) => {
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
            Invoke NVIDIA Nemotron 3 verification agent (falls back gracefully to Gemini if unconfigured)
          </label>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              const cleanCareer = targetCareer.trim();
              if (cleanCareer.length < 2) {
                setTwinError('Target career must be at least 2 characters.');
                return;
              }
              setTwinError(null);
              const mergedSkills = [
                ...profile.currentSkills,
                ...simulatedAddedSkills
                  .filter(
                    (name) =>
                      !profile.currentSkills.some(
                        (s) => s.name.toLowerCase() === name.toLowerCase(),
                      ),
                  )
                  .map((name) => ({ name, level: 'intermediate' as const })),
              ];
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
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Run Digital Twin Simulation
          </button>
        </div>
      </section>

      {/* Before vs After Roadmap Comparison */}
      {simulatedRoadmap && simulatedReadiness && (
        <section
          aria-label="Before and after roadmap comparison"
          className="rounded-xl border border-[#E04F67]/70 bg-[#12141A] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#EDF0F5]">
                Before vs. After Digital Twin Diff
              </h2>
              <p className="text-xs text-[#A6B0C0]">
                Planning estimates only — review preserved milestones and schedule changes before
                committing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onDiscardSimulation}
                className="px-3.5 py-2 rounded-lg bg-[#1A1D26] border border-[#2A2F3D] disabled:opacity-50 text-xs font-medium text-[#EDF0F5]"
              >
                Discard Simulation
              </button>
              <button
                type="button"
                disabled={isBusy || hasUncommittedEdits}
                onClick={onCommitSimulation}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Commit Revised Roadmap
              </button>
            </div>
          </div>

          {hasUncommittedEdits && (
            <div
              role="status"
              className="p-3 rounded-lg border border-amber-500/60 bg-amber-950/30 text-xs text-amber-200"
            >
              Simulation inputs changed after the last run. Re-run Digital Twin Simulation before committing so preview and committed roadmaps match.
            </div>
          )}

          {simulatedVerificationNotes && (
            <div className="p-3.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-xs text-[#EDF0F5]">
              <span className="font-mono-tech text-[#FF99AA] uppercase block mb-1">
                Verification Agent Notes
              </span>
              {simulatedVerificationNotes}
            </div>
          )}

          {/* Metric Deltas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
              <div className="text-xs text-[#A6B0C0]">Estimated Completion Timeline</div>
              <div className="mt-1 flex items-center gap-2 font-mono-tech text-lg text-[#EDF0F5]">
                <span>{originalWeeks} wks</span>
                <ArrowRight className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
                <span className="text-[#FF99AA]">{simWeeks} wks</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
              <div className="text-xs text-[#A6B0C0]">Remaining Learning Hours</div>
              <div className="mt-1 flex items-center gap-2 font-mono-tech text-lg text-[#EDF0F5]">
                <span>{originalRemainingHours}h</span>
                <ArrowRight className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
                <span className="text-[#FF99AA]">{simRemainingHours}h</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
              <div className="text-xs text-[#A6B0C0]">Readiness Planning Estimate</div>
              <div className="mt-1 flex items-center gap-2 font-mono-tech text-lg text-[#EDF0F5]">
                <span>{baselineReadiness.overallScore}%</span>
                <ArrowRight className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
                <span className="text-[#FF99AA]">{simulatedReadiness.overallScore}%</span>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
              <div className="text-xs text-[#A6B0C0]">Completed Work Preserved</div>
              <div className="mt-1 font-mono-tech text-lg text-emerald-300">
                {simulatedRoadmap.nodes.filter((n) => n.status === 'completed').length} /{' '}
                {roadmap.nodes.filter((n) => n.status === 'completed').length} nodes
              </div>
            </div>
          </div>

          {onNavigate && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-[#A6B0C0]">Connect outcomes to:</span>
              <button
                type="button"
                onClick={() => onNavigate('learn')}
                className="px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] text-xs text-[#EDF0F5]"
              >
                Practice Gap Quizzes
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] text-xs text-[#EDF0F5]"
              >
                Refresh Projects
              </button>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] text-xs text-[#EDF0F5]"
              >
                Review with AI Career Agent
              </button>
            </div>
          )}

          {/* Side-by-side node lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
              <h3 className="font-mono-tech text-xs uppercase tracking-wider text-[#A6B0C0] mb-3">
                Original Roadmap ({roadmap.weeklyHoursBudget}h/wk)
              </h3>
              <ul className="space-y-2 text-xs">
                {roadmap.nodes.map((n) => (
                  <li
                    key={n.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-[#12141A] border border-[#2A2F3D]"
                  >
                    <span className="text-[#EDF0F5] truncate">{n.title}</span>
                    <span className="font-mono-tech text-[#A6B0C0] shrink-0">
                      W{n.weekNumber} · {n.estimatedHours}h · {n.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-lg bg-[#090A0D]/80 border border-[#9E1B32]/60">
              <h3 className="font-mono-tech text-xs uppercase tracking-wider text-[#FF99AA] mb-3">
                Simulated Roadmap ({simHoursBudget}h/wk)
              </h3>
              <ul className="space-y-2 text-xs">
                {simulatedRoadmap.nodes.map((n) => (
                  <li
                    key={n.id}
                    className="flex items-center justify-between gap-2 p-2 rounded bg-[#12141A] border border-[#2A2F3D]"
                  >
                    <span className="text-[#EDF0F5] truncate">{n.title}</span>
                    <span className="font-mono-tech text-[#FF99AA] shrink-0">
                      W{n.weekNumber} · {n.estimatedHours}h · {n.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-[#A6B0C0]">
            <ShieldAlert className="h-4 w-4 text-[#E04F67] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{simulatedRoadmap.adaptationHistory[0]?.explanation}</span>
          </div>
        </section>
      )}
    </div>
  );
}
