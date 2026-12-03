import { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  GitBranch,
  History,
  Lock,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { AdaptiveRoadmap, RoadmapNode, RoadmapNodeStatus } from '@nexus/shared';

interface SkillTreeViewProps {
  roadmap: AdaptiveRoadmap | null;
  weeklyHoursAvailable: number;
  isBusy: boolean;
  aiGenerationFailed?: boolean;
  onGenerateRoadmap: (horizonDays: 30 | 90) => Promise<void>;
  onLoadStarterTemplate?: (horizonDays: 30 | 90) => Promise<void>;
  onUpdateNodeStatus: (nodeId: string, status: RoadmapNodeStatus) => Promise<void>;
  onToggleMissionStep: (nodeId: string, stepId: string) => Promise<void>;
  onQuickRecalculate: (newHours: number, reason: string, useNemotron: boolean) => Promise<void>;
}

const STATUS_BADGE: Record<RoadmapNodeStatus, { label: string; classes: string }> = {
  completed: {
    label: 'Completed',
    classes: 'border-emerald-700/70 bg-emerald-950/40 text-emerald-300',
  },
  in_progress: {
    label: 'In Progress',
    classes: 'border-[#E04F67] bg-[#9E1B32]/25 text-[#FFD6DD]',
  },
  available: {
    label: 'Available',
    classes: 'border-[#41495E] bg-[#1A1D26] text-[#EDF0F5]',
  },
  locked: {
    label: 'Locked (Prerequisites)',
    classes: 'border-[#2A2F3D] bg-[#090A0D] text-[#8E98AB]',
  },
};

export function SkillTreeView({
  roadmap,
  weeklyHoursAvailable,
  isBusy,
  aiGenerationFailed = false,
  onGenerateRoadmap,
  onLoadStarterTemplate,
  onUpdateNodeStatus,
  onToggleMissionStep,
  onQuickRecalculate,
}: SkillTreeViewProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showAdaptationHistory, setShowAdaptationHistory] = useState(false);
  const [recalcHours, setRecalcHours] = useState(weeklyHoursAvailable);
  const [recalcReason, setRecalcReason] = useState('Adjusted weekly study budget due to semester schedule');
  const [useNemotron, setUseNemotron] = useState(false);

  if (!roadmap) {
    return (
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-8 text-center space-y-4">
        <GitBranch className="h-10 w-10 text-[#E04F67] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-2xl font-bold text-[#EDF0F5]">
          No Adaptive Roadmap Generated Yet
        </h1>
        <p className="text-sm text-[#A6B0C0] max-w-xl mx-auto">
          Generate a personalized 30-day sprint or 90-day mastery skill tree powered by Google Gemini.
          Completed achievements are permanently preserved during future adaptations.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onGenerateRoadmap(30)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-sm font-medium text-[#EDF0F5]"
          >
            <Sparkles className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
            Generate 30-Day Roadmap
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onGenerateRoadmap(90)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-sm font-medium text-white cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Generate 90-Day Roadmap
          </button>
          {aiGenerationFailed && onLoadStarterTemplate && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onLoadStarterTemplate(90)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-amber-500/70 bg-amber-950/35 hover:bg-amber-950/60 text-amber-100 text-sm font-medium cursor-pointer"
            >
              Load Offline Starter Plan (Non-AI)
            </button>
          )}
        </div>
        {aiGenerationFailed && onLoadStarterTemplate && (
          <p className="text-xs text-[#A6B0C0] max-w-xl mx-auto">
            Live AI timed out or reached quota? Load an explicitly labeled deterministic starter
            study plan (non-AI) so you can continue milestones and Digital Twin right away.
          </p>
        )}
      </section>
    );
  }

  const weeks = Array.from(new Set(roadmap.nodes.map((n) => n.weekNumber))).sort((a, b) => a - b);
  const selectedNode: RoadmapNode | undefined =
    roadmap.nodes.find((n) => n.id === selectedNodeId) ?? roadmap.nodes[0];
  const latestAdaptation = roadmap.adaptationHistory[0];
  const isDeterministicStarter =
    latestAdaptation?.explanation.startsWith('OFFLINE DETERMINISTIC STARTER PLAN') ?? false;

  return (
    <div className="space-y-6">
      {/* Header & Adaptive Recalculation Bar */}
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
                Module 03 · Adaptive Skill Tree ({roadmap.horizonDays}-Day DAG)
              </span>
              {isDeterministicStarter && (
                <span className="font-mono-tech text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border border-amber-500/70 bg-amber-950/40 text-amber-200">
                  DETERMINISTIC STARTER TEMPLATE · NOT LIVE AI
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
              {roadmap.targetCareer}
            </h1>
            <p className="text-xs text-[#A6B0C0] mt-1">
              Budget: {roadmap.weeklyHoursBudget}h/week ·{' '}
              {roadmap.nodes.filter((n) => n.status === 'completed').length}/{roadmap.nodes.length}{' '}
              milestones completed
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowAdaptationHistory((v) => !v)}
              aria-expanded={showAdaptationHistory}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] border border-[#2A2F3D] text-xs font-medium text-[#EDF0F5]"
            >
              <History className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
              Adaptation Log ({roadmap.adaptationHistory.length})
            </button>
          </div>
        </div>

        {/* Latest Adaptation Rationale Banner */}
        {latestAdaptation && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D] text-xs space-y-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tech uppercase tracking-wider text-[#FF99AA]">
                Latest Engine Update ({latestAdaptation.trigger.replaceAll('_', ' ')})
              </span>
              <span className="font-mono-tech text-[#A6B0C0]">
                Preserved completed nodes: {latestAdaptation.preservedCompletedCount}
              </span>
            </div>
            <p className="text-[#EDF0F5] leading-relaxed">{latestAdaptation.explanation}</p>
          </div>
        )}

        {/* Quick Recalculation Bar */}
        <div className="mt-4 pt-4 border-t border-[#2A2F3D] grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label htmlFor="quick-recalc-hours" className="block text-xs text-[#A6B0C0] mb-1">
              New Weekly Hours ({recalcHours}h/wk)
            </label>
            <input
              id="quick-recalc-hours"
              type="range"
              min={2}
              max={60}
              value={recalcHours}
              onChange={(e) => setRecalcHours(Number(e.target.value))}
              className="w-full accent-[#D63A55]"
            />
          </div>
          <div className="lg:col-span-5">
            <label htmlFor="quick-recalc-reason" className="block text-xs text-[#A6B0C0] mb-1">
              Adaptation Reason
            </label>
            <input
              id="quick-recalc-reason"
              type="text"
              value={recalcReason}
              onChange={(e) => setRecalcReason(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-xs text-[#EDF0F5]"
            />
          </div>
          <div className="lg:col-span-2 flex items-center gap-2.5 pb-1">
            <input
              id="roadmap-nemotron-verify"
              type="checkbox"
              checked={useNemotron}
              onChange={(e) => setUseNemotron(e.target.checked)}
              className="h-6 w-6 accent-[#D63A55] cursor-pointer"
            />
            <label htmlFor="roadmap-nemotron-verify" className="text-xs text-[#A6B0C0] cursor-pointer">
              Nemotron 3 verify
            </label>
          </div>
          <div className="lg:col-span-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onQuickRecalculate(recalcHours, recalcReason, useNemotron)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Recalculate
            </button>
          </div>
        </div>
      </section>

      {/* Adaptation History Drawer */}
      {showAdaptationHistory && (
        <section
          aria-label="Roadmap adaptation history"
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 space-y-3"
        >
          <h2 className="font-display text-lg font-semibold text-[#EDF0F5]">
            Why the Roadmap Changed (Audit Trail)
          </h2>
          {roadmap.adaptationHistory.length === 0 ? (
            <p className="text-xs text-[#A6B0C0]">No roadmap adaptations recorded yet.</p>
          ) : (
          <div className="space-y-2.5">
            {roadmap.adaptationHistory.map((rec) => (
              <div
                key={rec.id}
                className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D] text-xs space-y-1.5"
              >
                <div className="flex flex-wrap justify-between gap-2 font-mono-tech text-[#A6B0C0]">
                  <span>{rec.trigger}</span>
                  <span>{new Date(rec.timestamp).toLocaleString()}</span>
                </div>
                <p className="text-[#EDF0F5]">{rec.explanation}</p>
                <div className="flex flex-wrap gap-3 text-[11px] font-mono-tech text-[#A6B0C0]">
                  <span>Preserved completed: {rec.preservedCompletedCount}</span>
                  {rec.addedNodeTitles.length > 0 && (
                    <span className="text-emerald-300">+{rec.addedNodeTitles.length} added</span>
                  )}
                  {rec.modifiedNodeTitles.length > 0 && (
                    <span className="text-amber-200">~{rec.modifiedNodeTitles.length} adjusted</span>
                  )}
                  {rec.removedNodeTitles.length > 0 && (
                    <span className="text-[#FF99AA]">-{rec.removedNodeTitles.length} removed</span>
                  )}
                </div>
              </div>
            ))}
          </div>
          )}
        </section>
      )}

      {/* Skill Tree DAG Grid + Selected Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section
          aria-label="Interactive skill tree milestones"
          className="lg:col-span-7 space-y-4"
        >
          {weeks.map((week) => {
            const weekNodes = roadmap.nodes.filter((n) => n.weekNumber === week);
            return (
              <div
                key={week}
                className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-xs uppercase tracking-widest text-[#A6B0C0]">
                    Week {week}
                  </span>
                  <span className="font-mono-tech text-xs text-[#A6B0C0]">
                    {weekNodes.reduce((s, n) => s + n.estimatedHours, 0)}h planned
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {weekNodes.map((node) => {
                    const active = selectedNode?.id === node.id;
                    const badge = STATUS_BADGE[node.status];
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => setSelectedNodeId(node.id)}
                        aria-pressed={active}
                        className={`text-left p-3.5 rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#1A1D26] border-[#E04F67]'
                            : 'bg-[#090A0D]/75 border-[#2A2F3D] hover:border-[#41495E]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <span className="text-sm font-semibold text-[#EDF0F5] leading-snug">
                            {node.title}
                          </span>
                          {node.status === 'completed' ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
                          ) : node.status === 'locked' ? (
                            <Lock className="h-4 w-4 text-[#8E98AB] shrink-0" aria-hidden="true" />
                          ) : (
                            <PlayCircle className="h-4 w-4 text-[#E04F67] shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span
                            className={`font-mono-tech text-[10px] px-2 py-0.5 rounded border ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          <span className="font-mono-tech text-[10px] text-[#A6B0C0] inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {node.estimatedHours}h
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </section>

        {/* Node Detail Inspector */}
        {selectedNode && (
          <aside
            aria-label="Selected milestone details"
            className="lg:col-span-5 rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 h-fit sticky top-28 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono-tech text-[11px] uppercase tracking-wider text-[#FF99AA]">
                  Week {selectedNode.weekNumber} · {selectedNode.category.replaceAll('_', ' ')}
                </span>
                <h2 className="font-display text-xl font-bold text-[#EDF0F5] mt-1">
                  {selectedNode.title}
                </h2>
              </div>
              <span
                className={`font-mono-tech text-[10px] px-2 py-0.5 rounded border ${STATUS_BADGE[selectedNode.status].classes}`}
              >
                {STATUS_BADGE[selectedNode.status].label}
              </span>
            </div>

            <p className="text-sm text-[#A6B0C0] leading-relaxed">{selectedNode.description}</p>

            <div className="flex flex-wrap gap-1.5">
              {selectedNode.skillsTargeted.map((skill) => (
                <span
                  key={skill}
                  className="text-xs px-2.5 py-0.5 rounded bg-[#090A0D] border border-[#2A2F3D] text-[#EDF0F5]"
                >
                  {skill}
                </span>
              ))}
            </div>

            {selectedNode.dependencies.length > 0 && (
              <div className="text-xs text-[#A6B0C0]">
                <span className="font-mono-tech uppercase text-[10px] block mb-1">
                  Prerequisites
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedNode.dependencies.map((depId) => {
                    const depNode = roadmap.nodes.find((n) => n.id === depId);
                    return (
                      <span
                        key={depId}
                        className="px-2 py-0.5 rounded bg-[#090A0D] border border-[#2A2F3D] font-mono-tech text-[11px]"
                      >
                        {depNode?.title ?? depId}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#2A2F3D]">
              <h3 className="text-xs font-mono-tech uppercase tracking-wider text-[#A6B0C0] mb-2">
                Daily Mission Steps
              </h3>
              <ul className="space-y-2">
                {selectedNode.dailyMissionSteps.map((step) => (
                  <li key={step.id}>
                    <button
                      type="button"
                      aria-pressed={step.done}
                      disabled={isBusy || selectedNode.status === 'locked'}
                      onClick={() => onToggleMissionStep(selectedNode.id, step.id)}
                      className="w-full text-left flex items-start gap-2.5 p-2.5 rounded-lg bg-[#090A0D]/75 hover:bg-[#1A1D26] border border-[#2A2F3D] disabled:opacity-50 text-xs"
                    >
                      {step.done ? (
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="h-4 w-4 text-[#A6B0C0] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                      )}
                      <span className={step.done ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'}>
                        {step.label}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-[#2A2F3D] flex flex-wrap gap-2">
              {selectedNode.status !== 'completed' && selectedNode.status !== 'locked' && (
                <>
                  {selectedNode.status !== 'in_progress' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onUpdateNodeStatus(selectedNode.id, 'in_progress')}
                      className="px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-xs font-medium text-[#EDF0F5]"
                    >
                      Mark In Progress
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onUpdateNodeStatus(selectedNode.id, 'completed')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    Complete Milestone
                  </button>
                </>
              )}
              {selectedNode.status === 'completed' && (
                <div className="text-xs text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Completed achievement preserved across all roadmap adaptations.
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
