import { ArrowRight, Compass, GitBranch, LockKeyhole, Sparkles, UserCheck } from 'lucide-react';
import type { ActiveTabId } from './AppShell';

export interface ModulePrerequisiteGateProps {
  moduleId: ActiveTabId;
  moduleTitle: string;
  blockLabel: string;
  description: string;
  requiresProfile: boolean;
  requiresRoadmap: boolean;
  hasProfile: boolean;
  hasRoadmap: boolean;
  isBusy: boolean;
  onNavigate: (tab: ActiveTabId) => void;
  onGenerateRoadmap: (horizonDays: 30 | 90) => Promise<void>;
}

export function ModulePrerequisiteGate({
  moduleTitle,
  blockLabel,
  description,
  requiresProfile,
  requiresRoadmap,
  hasProfile,
  hasRoadmap,
  isBusy,
  onNavigate,
  onGenerateRoadmap,
}: ModulePrerequisiteGateProps) {
  const needsProfile = requiresProfile && !hasProfile;
  const needsRoadmap = !needsProfile && requiresRoadmap && !hasRoadmap;

  return (
    <section
      aria-labelledby="prerequisite-gate-heading"
      className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-6 sm:p-8 max-w-3xl mx-auto space-y-5 shadow-[0_0_30px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-lg bg-[#9E1B32]/20 border border-[#9E1B32]/60 flex items-center justify-center shrink-0">
          <LockKeyhole className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
            {blockLabel} · SETUP PREREQUISITE
          </span>
          <h1
            id="prerequisite-gate-heading"
            className="font-display text-2xl font-bold text-[#EDF0F5]"
          >
            {needsProfile
              ? `Initialize Your Student Profile to Unlock ${moduleTitle}`
              : `Generate an Active Roadmap to Unlock ${moduleTitle}`}
          </h1>
        </div>
      </div>

      <p className="text-sm text-[#C7CFDE] leading-relaxed">{description}</p>

      <div className="rounded-lg border border-[#2A2F3D] bg-[#090A0D] p-4 space-y-2.5 text-sm">
        <p className="font-mono-tech text-xs uppercase tracking-wider text-[#A6B0C0]">
          Required Steps
        </p>
        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="text-[#EDF0F5]">
            1. Student Career Intelligence Profile (Branch, Skills, Target Role & Hours/Week)
          </span>
          <span
            className={`font-mono-tech text-xs px-2 py-0.5 rounded border ${
              hasProfile
                ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                : 'border-[#9E1B32] bg-[#9E1B32]/20 text-[#FFD6DD]'
            }`}
          >
            {hasProfile ? 'Completed' : 'Required'}
          </span>
        </div>
        {requiresRoadmap && (
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="text-[#EDF0F5]">
              2. Active 30-Day or 90-Day Adaptive Career Roadmap
            </span>
            <span
              className={`font-mono-tech text-xs px-2 py-0.5 rounded border ${
                hasRoadmap
                  ? 'border-emerald-700/60 bg-emerald-950/40 text-emerald-300'
                  : 'border-[#9E1B32] bg-[#9E1B32]/20 text-[#FFD6DD]'
              }`}
            >
              {hasRoadmap ? 'Active' : 'Required'}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {needsProfile && (
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <UserCheck className="h-4 w-4" aria-hidden="true" />
            Configure Student Profile
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {needsRoadmap && (
          <>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onGenerateRoadmap(90)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Generate 90-Day AI Roadmap
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onGenerateRoadmap(30)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] disabled:opacity-50 border border-[#2A2F3D] text-[#EDF0F5] text-sm font-medium transition-colors cursor-pointer"
            >
              <GitBranch className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
              Generate 30-Day Sprint
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => onNavigate('command')}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] border border-[#2A2F3D] text-[#EDF0F5] text-sm font-medium transition-colors cursor-pointer"
        >
          <Compass className="h-4 w-4 text-[#E04F67]" aria-hidden="true" />
          Back to Command Center
        </button>
      </div>
    </section>
  );
}
