import type { ReactNode } from 'react';
import {
  Activity,
  Bot,
  Briefcase,
  Compass,
  FileCheck2,
  FolderGit2,
  GitBranch,
  GraduationCap,
  Layers,
  Radar,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { AIMetrics } from '@nexus/shared';
import type { SystemHealthStatus } from '../../lib/api';

export type ActiveTabId =
  | 'command'
  | 'profile'
  | 'roadmap'
  | 'learn'
  | 'projects'
  | 'twin'
  | 'radar'
  | 'identity'
  | 'jobs'
  | 'agent';

export interface NavItemConfig {
  id: ActiveTabId;
  label: string;
  shortLabel: string;
  icon: typeof Compass;
  requiresProfile?: boolean;
  requiresRoadmap?: boolean;
}

export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'command', label: 'Command Center', shortLabel: 'Command', icon: Compass },
  { id: 'profile', label: 'AI Discovery', shortLabel: 'Profile', icon: UserCheck },
  {
    id: 'roadmap',
    label: 'Career Roadmap',
    shortLabel: 'Roadmap',
    icon: GitBranch,
    requiresProfile: true,
  },
  {
    id: 'learn',
    label: 'Learn & Upskill',
    shortLabel: 'Learn',
    icon: GraduationCap,
    requiresProfile: true,
  },
  {
    id: 'projects',
    label: 'Build & Showcase',
    shortLabel: 'Projects',
    icon: FolderGit2,
    requiresProfile: true,
  },
  {
    id: 'twin',
    label: 'Career Digital Twin',
    shortLabel: 'Twin',
    icon: Layers,
    requiresProfile: true,
    requiresRoadmap: true,
  },
  {
    id: 'radar',
    label: 'Opportunity Radar',
    shortLabel: 'Radar',
    icon: Radar,
    requiresProfile: true,
  },
  {
    id: 'identity',
    label: 'Identity & Interview',
    shortLabel: 'Identity',
    icon: FileCheck2,
    requiresProfile: true,
  },
  {
    id: 'jobs',
    label: 'Internships & Jobs',
    shortLabel: 'Jobs',
    icon: Briefcase,
    requiresProfile: true,
  },
  {
    id: 'agent',
    label: 'AI Career Agent',
    shortLabel: 'Agent',
    icon: Bot,
    requiresProfile: true,
    requiresRoadmap: true,
  },
];

interface AppShellProps {
  activeTab: ActiveTabId;
  onSelectTab: (tab: ActiveTabId) => void;
  sessionMode: 'firebase' | 'local-session';
  uid: string;
  health: SystemHealthStatus | null;
  lastMetrics: AIMetrics | null;
  hasProfile: boolean;
  hasRoadmap: boolean;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  sessionMode,
  uid,
  health,
  lastMetrics,
  hasProfile,
  hasRoadmap,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-[#090A0D] text-[#EDF0F5] nexus-grid-bg flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#9E1B32] focus:text-white focus:font-medium"
      >
        Skip to main content
      </a>

      <header className="border-b border-[#2A2F3D] bg-[#090A0D]/95 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#12141A] border border-[#9E1B32]/70 flex items-center justify-center shadow-[0_0_20px_rgba(158,27,50,0.22)]">
              <Activity className="h-5 w-5 text-[#E04F67]" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base sm:text-lg font-bold tracking-tight text-[#EDF0F5]">
                  NEXUS AI
                </span>
                <span className="font-mono-tech text-[10px] uppercase tracking-widest px-2 py-0.5 rounded border border-[#2A2F3D] bg-[#12141A] text-[#A6B0C0]">
                  Career OS
                </span>
              </div>
              <p className="text-xs text-[#A6B0C0]">
                Autonomous Career Intelligence for Engineering Students
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tech">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2A2F3D] bg-[#12141A] text-[#A6B0C0]"
              title={`Isolated session identifier: ${uid}`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#E04F67]" aria-hidden="true" />
              {sessionMode === 'firebase' ? 'Firebase Anon Auth' : 'Local Isolated Session'}
            </span>

            {health && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border ${
                  health.integrations.geminiConfigured
                    ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300'
                    : 'border-amber-700/60 bg-amber-950/30 text-amber-200'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    health.integrations.geminiConfigured ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  aria-hidden="true"
                />
                {health.integrations.geminiConfigured ? 'Gemini Configured' : 'Gemini Key Missing'}
              </span>
            )}

            {health?.integrations.nemotronConfigured && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2A2F3D] bg-[#12141A] text-[#EDF0F5]">
                Nemotron 3 Standby
              </span>
            )}

            {lastMetrics && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2A2F3D] bg-[#12141A] text-[#A6B0C0]">
                {lastMetrics.provider} · {lastMetrics.latencyMs}ms
                {lastMetrics.cacheHit ? ' · cached' : ''}
              </span>
            )}
          </div>
        </div>

        <nav
          aria-label="Career OS modules"
          className="max-w-7xl mx-auto px-4 sm:px-6 pb-2.5 flex flex-wrap items-center gap-1.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const needsSetup =
              (Boolean(item.requiresProfile) && !hasProfile) ||
              (Boolean(item.requiresRoadmap) && !hasRoadmap);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={
                  needsSetup
                    ? `${item.label} (view setup requirements)`
                    : item.label
                }
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E04F67] focus-visible:ring-offset-2 focus-visible:ring-offset-[#090A0D] ${
                  isActive
                    ? 'bg-[#9E1B32] border-[#E04F67] text-white'
                    : 'bg-[#12141A] border-[#2A2F3D] text-[#B7C0CF] hover:text-[#EDF0F5] hover:border-[#4B556E]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">{item.label}</span>
                <span className="md:hidden">{item.shortLabel}</span>
                {needsSetup && !isActive && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#E04F67]/80 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>

      <footer className="border-t border-[#2A2F3D] bg-[#090A0D] py-4 px-4 sm:px-6 text-xs text-[#A6B0C0]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <span>
            NEXUS AI — Adaptive Career OS. Scores are planning estimates, not guaranteed career outcomes.
          </span>
          <span className="font-mono-tech text-[11px]">
            Session: {uid.slice(0, 12)}… · WCAG 2.2 AA Focus Ready
          </span>
        </div>
      </footer>
    </div>
  );
}
