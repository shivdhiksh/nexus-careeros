import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  calculateReadiness,
  type AdaptiveRoadmap,
  type LiveCareerIntelligence,
  type ProjectBlueprint,
  type ReadinessBreakdown,
  type StudentProfile,
} from '@nexus/shared';
import type { ActiveTabId } from '../layout/AppShell';
import { ParticleCore } from '../layout/ParticleCore';
import {
  CareerOsMatrixSection,
  CommandOnboardingView,
  LiveTrendsSection,
} from './CommandSubsections';
import { SkillGapChart } from './SkillGapChart';

interface CommandCenterProps {
  profile: StudentProfile | null;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
  liveTrends: LiveCareerIntelligence | null;
  learnAttemptsCount?: number;
  savedOpportunitiesCount?: number;
  resumeScore?: number;
  applicationsCount?: number;
  isBusy: boolean;
  aiGenerationFailed?: boolean;
  onNavigate: (tab: ActiveTabId) => void;
  onGenerateRoadmap: (horizonDays: 30 | 90) => Promise<void>;
  onLoadStarterTemplate?: (horizonDays: 30 | 90) => Promise<void>;
  onToggleMissionStep: (nodeId: string, stepId: string) => Promise<void>;
  onFetchLiveTrends: () => Promise<void>;
}

function CommandHeroSection({
  profile,
  roadmap,
  readiness,
  isBusy,
  aiGenerationFailed,
  onNavigate,
  onGenerateRoadmap,
  onLoadStarterTemplate,
}: {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap | null;
  readiness: ReadinessBreakdown;
  isBusy: boolean;
  aiGenerationFailed: boolean;
  onNavigate: (tab: ActiveTabId) => void;
  onGenerateRoadmap: (horizonDays: 30 | 90) => Promise<void>;
  onLoadStarterTemplate?: (horizonDays: 30 | 90) => Promise<void>;
}) {
  const [selectedHorizon, setSelectedHorizon] = useState<30 | 90>(90);
  const targetSuffix = profile.targetCompletionDate
    ? ` · Target: ${profile.targetCompletionDate}`
    : '';

  return (
    <section
      aria-labelledby="readiness-heading"
      className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5 sm:p-6"
    >
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <ParticleCore readinessScore={readiness.overallScore} isProcessing={isBusy} />
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded border border-[#2A2F3D] bg-[#090A0D] font-mono-tech text-[11px] text-[#A6B0C0]">
              PLANNING ESTIMATE · NOT A GUARANTEED OUTCOME
            </div>
            <h1
              id="readiness-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[#EDF0F5]"
            >
              {profile.fullName} — {profile.targetCareer}
            </h1>
            <p className="text-xs sm:text-sm text-[#A6B0C0] max-w-2xl">
              {profile.branch} · Year {profile.yearOfStudy} · {profile.weeklyHoursAvailable}h/week
              budget{targetSuffix}
            </p>
            <p className="text-xs text-[#A6B0C0] max-w-2xl">{readiness.disclaimer}</p>
          </div>
        </div>

        <div className="w-full lg:w-auto flex flex-col sm:flex-row lg:flex-col gap-2.5">
          {!roadmap ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Roadmap horizon"
                value={selectedHorizon}
                onChange={(e) => setSelectedHorizon(Number(e.target.value) === 30 ? 30 : 90)}
                className="px-3 py-2 rounded-lg bg-[#090A0D] border border-[#2A2F3D] text-sm text-[#EDF0F5]"
              >
                <option value={30}>30-Day Sprint</option>
                <option value={90}>90-Day Mastery</option>
              </select>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onGenerateRoadmap(selectedHorizon)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] disabled:opacity-50 text-white text-sm font-medium transition-colors"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Generate AI Roadmap
              </button>
              {aiGenerationFailed && onLoadStarterTemplate && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onLoadStarterTemplate(selectedHorizon)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-amber-500/50 bg-amber-950/30 hover:bg-amber-950/50 disabled:opacity-50 text-amber-200 text-xs sm:text-sm font-medium transition-colors"
                >
                  Load Offline Starter Plan (Non-AI)
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('twin')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-medium transition-colors"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Simulate & Adapt Roadmap
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('roadmap')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#242836] border border-[#2A2F3D] text-[#EDF0F5] text-sm font-medium transition-colors"
          >
            Open Interactive Skill Tree
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            ['Skill Coverage (45%)', readiness.components.skillCoverage],
            ['Milestone Progress (30%)', readiness.components.milestoneProgress],
            ['Project Execution (15%)', readiness.components.projectExecution],
            ['Mission & Capacity Proxy (10%)', readiness.components.weeklyConsistency],
          ] as const
        ).map(([label, comp]) => (
          <div key={label} className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]">
            <div className="flex items-center justify-between text-xs text-[#A6B0C0] mb-1">
              <span>{label}</span>
              <span className="font-mono-tech text-[#EDF0F5] font-semibold">
                {comp.score}% (+{comp.weightedContribution})
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#1A1D26] overflow-hidden mb-2">
              <div className="h-full bg-[#D63A55]" style={{ width: `${String(comp.score)}%` }} />
            </div>
            <p className="text-[11px] text-[#A6B0C0]">{comp.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Main CareerOS Command Center unifying readiness math, daily missions, skill gaps, and 8 modules. */
export function CommandCenter({
  profile,
  roadmap,
  projects,
  liveTrends,
  learnAttemptsCount = 0,
  savedOpportunitiesCount = 0,
  resumeScore,
  applicationsCount = 0,
  isBusy,
  aiGenerationFailed = false,
  onNavigate,
  onGenerateRoadmap,
  onLoadStarterTemplate,
  onToggleMissionStep,
  onFetchLiveTrends,
}: CommandCenterProps) {
  if (!profile) {
    return <CommandOnboardingView onNavigate={onNavigate} />;
  }

  const readiness = calculateReadiness({ profile, roadmap, projects });
  const activeNodes = roadmap ? roadmap.nodes.filter((n) => n.status !== 'completed') : [];
  const dailyMissions = activeNodes.slice(0, 3).flatMap((node) =>
    node.dailyMissionSteps.map((step) => ({
      nodeId: node.id,
      nodeTitle: node.title,
      weekNumber: node.weekNumber,
      step,
    })),
  );
  const completedNodesCount = roadmap
    ? roadmap.nodes.filter((n) => n.status === 'completed').length
    : 0;

  return (
    <div className="space-y-6">
      <CommandHeroSection
        profile={profile}
        roadmap={roadmap}
        readiness={readiness}
        isBusy={isBusy}
        aiGenerationFailed={aiGenerationFailed}
        onNavigate={onNavigate}
        onGenerateRoadmap={onGenerateRoadmap}
        onLoadStarterTemplate={onLoadStarterTemplate}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section
          aria-labelledby="next-step-heading"
          className="lg:col-span-2 rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2
              id="next-step-heading"
              className="font-display text-lg font-semibold flex items-center gap-2"
            >
              <Target className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
              Next Best Action & Daily Learning Missions
            </h2>
            {roadmap && (
              <span className="font-mono-tech text-xs text-[#A6B0C0]">
                {completedNodesCount}/{roadmap.nodes.length} nodes completed
              </span>
            )}
          </div>

          <div className="p-4 rounded-lg border border-[#9E1B32]/50 bg-[#9E1B32]/10 mb-4">
            <div className="font-mono-tech text-[11px] uppercase tracking-wider text-[#FF99AA] mb-1">
              Recommended Focus Now
            </div>
            <div className="text-base font-semibold text-[#EDF0F5]">
              {readiness.nextBestStep.title}
            </div>
            <p className="text-xs sm:text-sm text-[#A6B0C0] mt-1">
              {readiness.nextBestStep.reason}
            </p>
          </div>

          <MissionsBody
            dailyMissions={dailyMissions}
            hasRoadmap={Boolean(roadmap)}
            isBusy={isBusy}
            onToggleMissionStep={onToggleMissionStep}
          />
        </section>

        <section
          aria-labelledby="skill-gap-heading"
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2
              id="skill-gap-heading"
              className="font-display text-lg font-semibold flex items-center gap-2"
            >
              <AlertTriangle className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
              Skill-Gap Matrix
            </h2>
            <span className="font-mono-tech text-xs text-[#A6B0C0]">
              {readiness.skillGaps.length} gaps
            </span>
          </div>
          <SkillGapChart gaps={readiness.skillGaps} />
        </section>
      </div>

      <LiveTrendsSection
        targetCareer={profile.targetCareer}
        liveTrends={liveTrends}
        isBusy={isBusy}
        onFetchLiveTrends={onFetchLiveTrends}
      />
      <CareerOsMatrixSection
        profile={profile}
        roadmap={roadmap}
        completedNodesCount={completedNodesCount}
        learnAttemptsCount={learnAttemptsCount}
        projects={projects}
        savedOpportunitiesCount={savedOpportunitiesCount}
        resumeScore={resumeScore}
        applicationsCount={applicationsCount}
        onNavigate={onNavigate}
      />
    </div>
  );
}

function MissionsBody({
  dailyMissions,
  hasRoadmap,
  isBusy,
  onToggleMissionStep,
}: {
  dailyMissions: Array<{
    nodeId: string;
    nodeTitle: string;
    weekNumber: number;
    step: { id: string; label: string; done: boolean };
  }>;
  hasRoadmap: boolean;
  isBusy: boolean;
  onToggleMissionStep: (nodeId: string, stepId: string) => Promise<void>;
}) {
  if (dailyMissions.length > 0) {
    return (
      <ul className="space-y-2" aria-label="Daily learning missions">
        {dailyMissions.slice(0, 6).map(({ nodeId, nodeTitle, weekNumber, step }) => (
          <li key={`${nodeId}:${step.id}`}>
            <button
              type="button"
              disabled={isBusy}
              aria-pressed={step.done}
              onClick={() => void onToggleMissionStep(nodeId, step.id)}
              className="w-full text-left flex items-start gap-3 p-3 rounded-lg bg-[#090A0D]/70 hover:bg-[#1A1D26] disabled:opacity-60 border border-[#2A2F3D] transition-colors"
            >
              {step.done ? (
                <CheckCircle2
                  className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <Circle className="h-4 w-4 text-[#A6B0C0] shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="flex-1 min-w-0">
                <div
                  className={`text-sm ${step.done ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'}`}
                >
                  {step.label}
                </div>
                <div className="font-mono-tech text-[11px] text-[#A6B0C0] mt-0.5">
                  Week {weekNumber} · {nodeTitle}
                </div>
              </div>
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return hasRoadmap ? (
    <div className="p-4 rounded-lg border border-emerald-700/60 bg-emerald-950/20 text-sm text-emerald-200">
      All roadmap milestones are completed! Use Career Digital Twin or generate a new 90-day stretch
      roadmap to continue advancing.
    </div>
  ) : (
    <div className="p-4 rounded-lg border border-[#2A2F3D] bg-[#090A0D]/60 text-sm text-[#A6B0C0]">
      Generate your adaptive roadmap to unlock daily actionable missions tied to your weekly study
      budget.
    </div>
  );
}
