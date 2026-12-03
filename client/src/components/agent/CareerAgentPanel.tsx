import { useState, type SyntheticEvent } from 'react';
import { Bot, Check, Clock, Cpu, Sparkles, X } from 'lucide-react';
import type {
  AdaptiveRoadmap,
  AgentAdviceSession,
  ProposedRoadmapChange,
  StudentProfile,
} from '@nexus/shared';

interface CareerAgentPanelProps {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap | null;
  advice: AgentAdviceSession | null;
  connectedSummary?: string[];
  isBusy: boolean;
  onRequestAdvice: (question: string, useNemotron: boolean) => Promise<void>;
  onRespondToChange: (changeId: string, decision: 'accepted' | 'rejected') => Promise<void>;
}

export function CareerAgentPanel({
  profile,
  roadmap,
  advice,
  connectedSummary = [],
  isBusy,
  onRequestAdvice,
  onRespondToChange,
}: CareerAgentPanelProps) {
  const [question, setQuestion] = useState(
    'What should I prioritize this week given my upcoming college schedule, and should any roadmap tasks be adjusted?',
  );
  const [useNemotron, setUseNemotron] = useState(false);

  if (!roadmap) {
    return (
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-8 text-center space-y-3">
        <Bot className="h-9 w-9 text-[#E04F67] mx-auto" aria-hidden="true" />
        <h1 className="font-display text-xl font-bold text-[#EDF0F5]">
          Personal AI Career Agent Needs an Active Roadmap
        </h1>
        <p className="text-sm text-[#A6B0C0] max-w-lg mx-auto">
          Generate your 30-day or 90-day roadmap first so the AI Career Agent can analyze your real
          milestones and propose structured roadmap updates for your approval.
        </p>
      </section>
    );
  }

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    await onRequestAdvice(question, useNemotron);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-4">
        <div>
          <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
            Module 06 · Personal AI Career Agent (Hybrid Reasoning)
          </span>
          <h1 className="font-display text-2xl font-bold text-[#EDF0F5] mt-1">
            Context-Aware Weekly Advisor & Patch Engine
          </h1>
          <p className="text-sm text-[#A6B0C0] mt-1">
            Grounded in {profile.fullName}’s profile ({profile.branch}, Year {profile.yearOfStudy}),
            active {roadmap.horizonDays}-day skill tree, and connected Career OS signals. Proposed
            roadmap changes require your explicit Accept or Reject approval.
          </p>
          {connectedSummary.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {connectedSummary.map((badge) => (
                <span
                  key={badge}
                  className="font-mono-tech text-[10px] px-2 py-0.5 rounded bg-[#090A0D] border border-[#2A2F3D] text-[#A6B0C0]"
                >
                  {badge}
                </span>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label
              htmlFor="agent-prompt"
              className="block text-xs font-medium text-[#A6B0C0] mb-1.5"
            >
              Ask Your Career Agent or Request Weekly Check-In
            </label>
            <textarea
              id="agent-prompt"
              rows={3}
              maxLength={400}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2.5 text-xs text-[#A6B0C0] cursor-pointer py-1">
              <input
                type="checkbox"
                checked={useNemotron}
                onChange={(e) => setUseNemotron(e.target.checked)}
                className="h-6 w-6 accent-[#D63A55] cursor-pointer"
              />
              Enable NVIDIA Nemotron 3 deep verification (graceful Gemini fallback if unavailable)
            </label>

            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Generate Weekly Plan & Proposals
            </button>
          </div>
        </form>
      </section>

      {advice && (
        <section
          aria-live="polite"
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#2A2F3D]">
            <h2 className="font-display text-xl font-bold text-[#EDF0F5]">
              Weekly Strategic Guidance
            </h2>
            {advice.metrics && (
              <span className="inline-flex items-center gap-1.5 font-mono-tech text-xs px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] text-[#A6B0C0]">
                <Cpu className="h-3.5 w-3.5 text-[#E04F67]" aria-hidden="true" />
                {advice.metrics.provider} ({advice.metrics.model}) · {advice.metrics.latencyMs}ms
                {advice.metrics.fallbackUsed ? ' · fallback' : ''}
              </span>
            )}
          </div>

          <p className="text-sm text-[#EDF0F5] leading-relaxed p-4 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
            {advice.weeklyFocusSummary}
          </p>

          {advice.verificationSummary && (
            <div className="p-3.5 rounded-lg bg-[#9E1B32]/10 border border-[#9E1B32]/50 text-xs text-[#EDF0F5]">
              <span className="font-mono-tech uppercase text-[#FF99AA] block mb-1">
                Deep Verification Assessment
              </span>
              {advice.verificationSummary}
            </div>
          )}

          {/* Top Actionable Steps */}
          <div>
            <h3 className="font-mono-tech text-xs uppercase tracking-wider text-[#A6B0C0] mb-3">
              Actionable Weekly Priorities
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {advice.topActions.map((act) => (
                <div
                  key={act.title}
                  className="p-4 rounded-lg bg-[#090A0D]/75 border border-[#2A2F3D] space-y-2"
                >
                  <div className="text-sm font-semibold text-[#EDF0F5]">{act.title}</div>
                  <p className="text-xs text-[#A6B0C0]">{act.whyNow}</p>
                  <div className="font-mono-tech text-[11px] text-[#FF99AA] inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />~{act.estimatedMinutes} mins
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Proposed Roadmap Changes (Accept / Reject) */}
          <div className="pt-3 border-t border-[#2A2F3D]">
            <h3 className="font-mono-tech text-xs uppercase tracking-wider text-[#A6B0C0] mb-3">
              Proposed Roadmap Patches ({advice.proposedChanges.length})
            </h3>
            {advice.proposedChanges.length === 0 ? (
              <p className="text-xs text-[#A6B0C0]">
                No structural roadmap edits needed this week—stay on your current milestone path.
              </p>
            ) : (
              <div className="space-y-3">
                {advice.proposedChanges.map((change: ProposedRoadmapChange) => (
                  <div
                    key={change.id}
                    className="p-4 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tech text-[11px] uppercase px-2 py-0.5 rounded bg-[#1A1D26] border border-[#2A2F3D] text-[#FF99AA]">
                          {change.action.replaceAll('_', ' ')}
                        </span>
                        {change.targetNodeId && (
                          <span className="font-mono-tech text-xs text-[#A6B0C0]">
                            Target: {change.targetNodeId}
                          </span>
                        )}
                        <span className="font-mono-tech text-[11px] uppercase text-[#A6B0C0]">
                          Status: {change.status}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#EDF0F5]">{change.rationale}</p>
                    </div>

                    {change.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRespondToChange(change.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-xs font-medium text-[#A6B0C0]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRespondToChange(change.id, 'accepted')}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-xs font-medium"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Accept & Apply
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
