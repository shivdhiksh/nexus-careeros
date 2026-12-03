import { ArrowRight, Check, ShieldAlert } from 'lucide-react';
import type { AdaptiveRoadmap, ReadinessBreakdown } from '@nexus/shared';
import type { ActiveTabId } from '../layout/AppShell';

interface TwinComparisonSectionProps {
  roadmap: AdaptiveRoadmap;
  simulatedRoadmap: AdaptiveRoadmap;
  baselineReadiness: ReadinessBreakdown;
  simulatedReadiness: ReadinessBreakdown;
  originalWeeks: number;
  simWeeks: number;
  originalRemainingHours: number;
  simRemainingHours: number;
  simHoursBudget: number;
  simulatedVerificationNotes?: string;
  hasUncommittedEdits: boolean;
  isBusy: boolean;
  onDiscardSimulation: () => void;
  onCommitSimulation: () => Promise<void>;
  onNavigate?: (tab: ActiveTabId) => void;
}

export function TwinComparisonSection({
  roadmap,
  simulatedRoadmap,
  baselineReadiness,
  simulatedReadiness,
  originalWeeks,
  simWeeks,
  originalRemainingHours,
  simRemainingHours,
  simHoursBudget,
  simulatedVerificationNotes,
  hasUncommittedEdits,
  isBusy,
  onDiscardSimulation,
  onCommitSimulation,
  onNavigate,
}: TwinComparisonSectionProps) {
  const preservedAfter = simulatedRoadmap.nodes.filter((n) => n.status === 'completed').length;
  const preservedBefore = roadmap.nodes.filter((n) => n.status === 'completed').length;

  return (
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
            onClick={() => void onCommitSimulation()}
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
          Simulation inputs changed after the last run. Re-run Digital Twin Simulation before
          committing so preview and committed roadmaps match.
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DeltaCard
          label="Estimated Completion Timeline"
          before={`${String(originalWeeks)} wks`}
          after={`${String(simWeeks)} wks`}
        />
        <DeltaCard
          label="Remaining Learning Hours"
          before={`${String(originalRemainingHours)}h`}
          after={`${String(simRemainingHours)}h`}
        />
        <DeltaCard
          label="Readiness Planning Estimate"
          before={`${String(baselineReadiness.overallScore)}%`}
          after={`${String(simulatedReadiness.overallScore)}%`}
        />
        <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
          <div className="text-xs text-[#A6B0C0]">Completed Work Preserved</div>
          <div className="mt-1 font-mono-tech text-lg text-emerald-300">
            {preservedAfter} / {preservedBefore} nodes
          </div>
        </div>
      </div>

      {onNavigate && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-[#A6B0C0]">Connect outcomes to:</span>
          {[
            ['learn', 'Practice Gap Quizzes'],
            ['projects', 'Refresh Projects'],
            ['agent', 'Review with AI Career Agent'],
          ].map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => onNavigate(tab as ActiveTabId)}
              className="px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] text-xs text-[#EDF0F5]"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RoadmapColumnList
          title={`Original Roadmap (${String(roadmap.weeklyHoursBudget)}h/wk)`}
          nodes={roadmap.nodes}
          highlight={false}
        />
        <RoadmapColumnList
          title={`Simulated Roadmap (${String(simHoursBudget)}h/wk)`}
          nodes={simulatedRoadmap.nodes}
          highlight
        />
      </div>

      <div className="flex items-start gap-2 text-xs text-[#A6B0C0]">
        <ShieldAlert className="h-4 w-4 text-[#E04F67] shrink-0 mt-0.5" aria-hidden="true" />
        <span>{simulatedRoadmap.adaptationHistory[0]?.explanation}</span>
      </div>
    </section>
  );
}

function DeltaCard({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="p-4 rounded-lg bg-[#090A0D] border border-[#2A2F3D]">
      <div className="text-xs text-[#A6B0C0]">{label}</div>
      <div className="mt-1 flex items-center gap-2 font-mono-tech text-lg text-[#EDF0F5]">
        <span>{before}</span>
        <ArrowRight className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
        <span className="text-[#FF99AA]">{after}</span>
      </div>
    </div>
  );
}

function RoadmapColumnList({
  title,
  nodes,
  highlight,
}: {
  title: string;
  nodes: AdaptiveRoadmap['nodes'];
  highlight: boolean;
}) {
  return (
    <div
      className={`p-4 rounded-lg bg-[#090A0D]/80 border ${
        highlight ? 'border-[#9E1B32]/60' : 'border-[#2A2F3D]'
      }`}
    >
      <h3
        className={`font-mono-tech text-xs uppercase tracking-wider mb-3 ${
          highlight ? 'text-[#FF99AA]' : 'text-[#A6B0C0]'
        }`}
      >
        {title}
      </h3>
      <ul className="space-y-2 text-xs">
        {nodes.map((n) => (
          <li
            key={n.id}
            className="flex items-center justify-between gap-2 p-2 rounded bg-[#12141A] border border-[#2A2F3D]"
          >
            <span className="text-[#EDF0F5] truncate">{n.title}</span>
            <span
              className={`font-mono-tech shrink-0 ${highlight ? 'text-[#FF99AA]' : 'text-[#A6B0C0]'}`}
            >
              W{n.weekNumber} · {n.estimatedHours}h · {n.status}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
