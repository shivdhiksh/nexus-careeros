import { ArrowRight, ExternalLink, Globe, RefreshCw } from 'lucide-react';
import type {
  LiveCareerIntelligence,
  StudentProfile,
  AdaptiveRoadmap,
  ProjectBlueprint,
} from '@nexus/shared';
import type { ActiveTabId } from '../layout/AppShell';
import { ParticleCore } from '../layout/ParticleCore';

export function CommandOnboardingView({ onNavigate }: { onNavigate: (tab: ActiveTabId) => void }) {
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

export function LiveTrendsSection({
  targetCareer,
  liveTrends,
  isBusy,
  onFetchLiveTrends,
}: {
  targetCareer: string;
  liveTrends: LiveCareerIntelligence | null;
  isBusy: boolean;
  onFetchLiveTrends: () => Promise<void>;
}) {
  return (
    <section
      aria-labelledby="live-intel-heading"
      className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h2
            id="live-intel-heading"
            className="font-display text-lg font-semibold flex items-center gap-2"
          >
            <Globe className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
            Live Career Intelligence (Google Search Grounding)
          </h2>
          <p className="text-xs text-[#A6B0C0]">
            Retrieves current ecosystem trends and external web references (verify independently)
            via Gemini Search Grounding.
          </p>
        </div>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void onFetchLiveTrends()}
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
          {targetCareer} tooling and learning resources.
        </p>
      )}
    </section>
  );
}

export function CareerOsMatrixSection({
  profile,
  roadmap,
  completedNodesCount,
  learnAttemptsCount,
  projects,
  savedOpportunitiesCount,
  resumeScore,
  applicationsCount,
  onNavigate,
}: {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap | null;
  completedNodesCount: number;
  learnAttemptsCount: number;
  projects: ProjectBlueprint[];
  savedOpportunitiesCount: number;
  resumeScore?: number;
  applicationsCount: number;
  onNavigate: (tab: ActiveTabId) => void;
}) {
  const blocks: Array<{ tab: ActiveTabId; code: string; title: string; stat: string }> = [
    {
      tab: 'profile',
      code: '01 · Discovery',
      title: 'AI Career Discovery',
      stat: `${String(profile.careerRecommendations.length)} role paths`,
    },
    {
      tab: 'roadmap',
      code: '02 · Roadmap',
      title: 'Adaptive Skill Tree & Twin',
      stat: roadmap
        ? `${String(completedNodesCount)}/${String(roadmap.nodes.length)} nodes`
        : 'Not generated',
    },
    {
      tab: 'learn',
      code: '03 · Learn',
      title: 'Learn & Upskill',
      stat: `${String(learnAttemptsCount)} diagnostic quizzes`,
    },
    {
      tab: 'projects',
      code: '04 · Showcase',
      title: 'Projects & GitHub',
      stat: `${String(projects.length)} blueprints`,
    },
    {
      tab: 'radar',
      code: '05 · Radar',
      title: 'Opportunity Radar',
      stat: `${String(savedOpportunitiesCount)} tracked`,
    },
    {
      tab: 'identity',
      code: '06 · Identity',
      title: 'Resume & Interview',
      stat: resumeScore !== undefined ? `${String(resumeScore)}% est. fit` : 'Pending audit',
    },
    {
      tab: 'jobs',
      code: '07 · Jobs',
      title: 'Internships & Applications',
      stat: `${String(applicationsCount)} applications`,
    },
    {
      tab: 'agent',
      code: '08 · Agent',
      title: 'Personal AI Career Agent',
      stat: 'All 8 blocks linked',
    },
  ];

  return (
    <section
      aria-labelledby="career-os-blocks-heading"
      className="rounded-xl border border-[#2A2F3D] bg-[#12141A] p-5"
    >
      <h2
        id="career-os-blocks-heading"
        className="font-display text-lg font-semibold text-[#EDF0F5] mb-3"
      >
        Connected 8-Block Career Intelligence System
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {blocks.map((block) => (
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
  );
}
