import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  Globe,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import {
  calculateReadiness,
  type AdaptiveRoadmap,
  type LiveCareerIntelligence,
  type ProjectBlueprint,
  type StudentProfile,
} from '@nexus/shared';
import { ParticleCore } from '../layout/ParticleCore';
import { SkillGapChart } from './SkillGapChart';
import type { ActiveTabId } from '../layout/AppShell';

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
  const [selectedHorizon, setSelectedHorizon] = useState<30 | 90>(90);

  if (!profile) {
    return (
      <section className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-6 sm:p-8 max-w-4xl mx-auto">
        <div className="flex flex-col md:flex-row items-center gap-8">
          <ParticleCore readinessScore={0} size={160} />
          <div className="space-y-4">
            <span className="font-mono-tech text-xs uppercase tracking-widest text-[#E04F67]">
              System Initialization
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#EDF0F5]">
              Initialize Your Career Intelligence Profile
            </h1>
            <p className="text-sm sm:text-base text-[#A6B0C0] leading-relaxed">
              NEXUS AI builds an adaptive 30/90-day skill tree tailored to your engineering branch,
              academic semester constraints, weekly learning hours, and target role—continuously
              recalculating as your progress or schedule evolves.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white font-medium text-sm transition-colors"
              >
                Configure Student Profile
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const readiness = calculateReadiness({ profile, roadmap, projects });
  const activeNodes = roadmap?.nodes.filter((n) => n.status !== 'completed') ?? [];
  const dailyMissions = activeNodes.slice(0, 3).flatMap((node) =>
    node.dailyMissionSteps.map((step) => ({
      nodeId: node.id,
      nodeTitle: node.title,
      weekNumber: node.weekNumber,
      step,
    })),
  );

  const completedNodesCount =
    roadmap?.nodes.filter((n) => n.status === 'completed').length ?? 0;

  return (
    <div className="space-y-6">
      {/* Top Command Hero: Particle Core + Transparent Readiness Breakdown */}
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
              <h1 id="readiness-heading" className="font-display text-xl sm:text-2xl font-bold text-[#EDF0F5]">
                {profile.fullName} — {profile.targetCareer}
              </h1>
              <p className="text-xs sm:text-sm text-[#A6B0C0] max-w-2xl">
                {profile.branch} · Year {profile.yearOfStudy} · {profile.weeklyHoursAvailable}h/week
                budget
                {profile.targetCompletionDate
                  ? ` · Target: ${profile.targetCompletionDate}`
                  : ''}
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
                  onClick={() => onGenerateRoadmap(selectedHorizon)}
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

        {/* 4-Component Transparent Readiness Formula */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              ['Skill Coverage (45%)', readiness.components.skillCoverage],
              ['Milestone Progress (30%)', readiness.components.milestoneProgress],
              ['Project Execution (15%)', readiness.components.projectExecution],
              ['Mission & Capacity Proxy (10%)', readiness.components.weeklyConsistency],
            ] as const
          ).map(([label, comp]) => (
            <div
              key={label}
              className="p-3.5 rounded-lg bg-[#090A0D]/80 border border-[#2A2F3D]"
            >
              <div className="flex items-center justify-between text-xs text-[#A6B0C0] mb-1">
                <span>{label}</span>
                <span className="font-mono-tech text-[#EDF0F5] font-semibold">
                  {comp.score}% (+{comp.weightedContribution})
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#1A1D26] overflow-hidden mb-2">
                <div
                  className="h-full bg-[#D63A55]"
                  style={{ width: `${String(comp.score)}%` }}
                />
              </div>
              <p className="text-[11px] text-[#A6B0C0]">{comp.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Next Best Step + Milestones Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section
          aria-labelledby="next-step-heading"
          className="lg:col-span-2 rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 id="next-step-heading" className="font-display text-lg font-semibold flex items-center gap-2">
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

          {dailyMissions.length > 0 ? (
            <ul className="space-y-2" aria-label="Daily learning missions">
              {dailyMissions.slice(0, 6).map(({ nodeId, nodeTitle, weekNumber, step }) => (
                <li key={`${nodeId}:${step.id}`}>
                  <button
                    type="button"
                    disabled={isBusy}
                    aria-pressed={step.done}
                    onClick={() => onToggleMissionStep(nodeId, step.id)}
                    className="w-full text-left flex items-start gap-3 p-3 rounded-lg bg-[#090A0D]/70 hover:bg-[#1A1D26] disabled:opacity-60 border border-[#2A2F3D] transition-colors"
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
                    <div className="flex-1 min-w-0">
                      <div
                        className={`text-sm ${
                          step.done ? 'line-through text-[#8E98AB]' : 'text-[#EDF0F5]'
                        }`}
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
          ) : roadmap ? (
            <div className="p-4 rounded-lg border border-emerald-700/60 bg-emerald-950/20 text-sm text-emerald-200">
              All roadmap milestones are completed! Use Career Digital Twin or generate a new 90-day
              stretch roadmap to continue advancing.
            </div>
          ) : (
            <div className="p-4 rounded-lg border border-[#2A2F3D] bg-[#090A0D]/60 text-sm text-[#A6B0C0]">
              Generate your adaptive roadmap to unlock daily actionable missions tied to your weekly
              study budget.
            </div>
          )}
        </section>

        {/* Skill Gap Analysis */}
        <section
          aria-labelledby="skill-gap-heading"
          className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 id="skill-gap-heading" className="font-display text-lg font-semibold flex items-center gap-2">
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

      {/* Live Career Intelligence (Google Search Grounding) */}
      <section
        aria-labelledby="live-intel-heading"
        className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 id="live-intel-heading" className="font-display text-lg font-semibold flex items-center gap-2">
              <Globe className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
              Live Career Intelligence (Google Search Grounding)
            </h2>
            <p className="text-xs text-[#A6B0C0]">
              Retrieves current ecosystem trends and official references via Gemini Search Grounding.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onFetchLiveTrends}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1A1D26] hover:bg-[#252A38] border border-[#2A2F3D] text-xs sm:text-sm font-medium text-[#EDF0F5] disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {liveTrends ? 'Refresh Live Trends' : 'Fetch Live Trends'}
          </button>
        </div>

        {liveTrends ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D] text-sm text-[#EDF0F5]">
              {liveTrends.summary}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {liveTrends.trends.map((t) => (
                <div
                  key={t.topic}
                  className="p-3.5 rounded-lg bg-[#090A0D]/70 border border-[#2A2F3D] space-y-1.5"
                >
                  <div className="text-sm font-semibold text-[#EDF0F5]">{t.topic}</div>
                  <p className="text-xs text-[#A6B0C0]">{t.relevanceNote}</p>
                  <p className="text-xs text-[#FF99AA]">Action: {t.recommendedAction}</p>
                </div>
              ))}
            </div>
            <div className="pt-2 border-t border-[#2A2F3D]">
              <div className="font-mono-tech text-[11px] uppercase tracking-wider text-[#A6B0C0] mb-2">
                Grounded Sources (Retrieved {new Date(liveTrends.retrievedAt).toLocaleString()})
              </div>
              {liveTrends.sources.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {liveTrends.sources.map((src) => (
                    <li key={src.url}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#090A0D] border border-[#2A2F3D] hover:border-[#E04F67] text-xs text-[#EDF0F5] max-w-full break-words"
                      >
                        {src.title}
                        <ExternalLink className="h-3 w-3 text-[#A6B0C0]" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#A6B0C0]">
                  No external grounding web chunks were returned for this query.
                </p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#A6B0C0]">
            Click “Fetch Live Trends” to query Gemini with Google Search grounding for current{' '}
            {profile.targetCareer} tooling and learning resources.
          </p>
        )}
      </section>

      {/* 8-Block Autonomous Career OS Matrix */}
      <section
        aria-labelledby="career-os-blocks-heading"
        className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
      >
        <h2 id="career-os-blocks-heading" className="font-display text-lg font-semibold text-[#EDF0F5] mb-3">
          Connected 8-Block Career Intelligence System
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {[
            {
              tab: 'profile' as const,
              code: '01 · Discovery',
              title: 'AI Career Discovery',
              stat: `${String(profile.careerRecommendations.length)} role paths`,
            },
            {
              tab: 'roadmap' as const,
              code: '02 · Roadmap',
              title: 'Adaptive Skill Tree & Twin',
              stat: roadmap ? `${String(completedNodesCount)}/${String(roadmap.nodes.length)} nodes` : 'Not generated',
            },
            {
              tab: 'learn' as const,
              code: '03 · Learn',
              title: 'Learn & Upskill',
              stat: `${String(learnAttemptsCount)} diagnostic quizzes`,
            },
            {
              tab: 'projects' as const,
              code: '04 · Showcase',
              title: 'Projects & GitHub',
              stat: `${String(projects.length)} blueprints`,
            },
            {
              tab: 'radar' as const,
              code: '05 · Radar',
              title: 'Opportunity Radar',
              stat: `${String(savedOpportunitiesCount)} tracked`,
            },
            {
              tab: 'identity' as const,
              code: '06 · Identity',
              title: 'Resume & Interview',
              stat: resumeScore !== undefined ? `${String(resumeScore)}% est. fit` : 'Pending audit',
            },
            {
              tab: 'jobs' as const,
              code: '07 · Jobs',
              title: 'Internships & Applications',
              stat: `${String(applicationsCount)} applications`,
            },
            {
              tab: 'agent' as const,
              code: '08 · Agent',
              title: 'Personal AI Career Agent',
              stat: 'All 8 blocks linked',
            },
          ].map((block) => (
            <button
              key={block.tab}
              type="button"
              onClick={() => onNavigate(block.tab)}
              className="text-left p-3.5 rounded-lg bg-[#090A0D]/75 border border-[#2A2F3D] hover:border-[#E04F67] transition-colors flex flex-col justify-between gap-1.5"
            >
              <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[#FF99AA]">
                {block.code}
              </span>
              <div className="font-semibold text-sm text-[#EDF0F5] flex items-center justify-between gap-1">
                <span>{block.title}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#E04F67] shrink-0" aria-hidden="true" />
              </div>
              <span className="text-[11px] text-[#A6B0C0]">{block.stat}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
