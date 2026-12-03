import { useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { AppShell, type ActiveTabId } from './components/layout/AppShell';
import { ModuleRouter } from './components/layout/ModuleRouter';
import { useCareerOsHandlers } from './hooks/useCareerOsHandlers';
import { useWorkspaceSession } from './hooks/useWorkspaceSession';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTabId>('command');
  const ws = useWorkspaceSession();
  const handlers = useCareerOsHandlers(ws, setActiveTab);

  if (!ws.isInitializing && !ws.session) {
    return (
      <main
        id="main-content"
        className="min-h-screen bg-[#090A0D] text-[#EDF0F5] flex items-center justify-center p-6"
      >
        <div
          role="alert"
          className="max-w-lg w-full rounded-xl border border-[#E04F67] bg-[#12141A] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5 text-[#FF99AA] font-display text-lg font-bold">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Firebase Session Initialization Blocked
          </div>
          <p className="text-sm text-[#A6B0C0] leading-relaxed">
            {ws.errorBanner ??
              'Unable to establish an anonymous Firebase session. Ensure Anonymous Authentication is enabled in Firebase Console (Authentication -> Sign-in method -> Anonymous).'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#9E1B32] hover:bg-[#B81D3A] text-white text-sm font-medium cursor-pointer"
          >
            Retry Session Connection
          </button>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      sessionMode={ws.session?.mode ?? 'firebase'}
      uid={ws.session?.uid ?? 'initializing'}
      health={ws.health}
      lastMetrics={ws.lastMetrics}
      hasProfile={Boolean(ws.profile)}
      hasRoadmap={Boolean(ws.roadmap)}
    >
      {(ws.blockedSlices.length > 0 || ws.pendingSyncSlices.length > 0) && ws.session && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-lg border border-amber-500/70 bg-amber-950/30 text-xs sm:text-sm text-amber-100 flex flex-wrap items-center justify-between gap-3"
        >
          <span>
            {ws.blockedSlices.length > 0 && (
              <>
                Cloud read error protected sections: <strong>{ws.blockedSlices.join(', ')}</strong>.{' '}
              </>
            )}
            {ws.pendingSyncSlices.length > 0 && (
              <>
                Saved locally (cloud sync pending): <strong>{ws.pendingSyncSlices.join(', ')}</strong>.{' '}
              </>
            )}
            Retry sync to synchronize with Firebase.
          </span>
          <button
            type="button"
            disabled={ws.isBusy}
            onClick={() => void handlers.handleRetryCloudSync()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-300 hover:bg-amber-200 text-[#090A0D] text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Cloud Sync
          </button>
        </div>
      )}

      {ws.errorBanner && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-lg border border-[#E04F67] bg-[#9E1B32]/20 text-xs sm:text-sm text-[#FFD6DD] flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-[#FF99AA] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{ws.errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => ws.setErrorBanner(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {ws.statusNotice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 p-3 rounded-lg border border-emerald-700/60 bg-emerald-950/30 text-xs sm:text-sm text-emerald-200 flex items-center justify-between gap-3"
        >
          <span>{ws.statusNotice}</span>
          <button
            type="button"
            onClick={() => ws.setStatusNotice(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {ws.isBusy && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 px-3.5 py-2 rounded-lg border border-[#2A2F3D] bg-[#12141A] text-xs font-mono-tech text-[#A6B0C0] inline-flex items-center gap-2"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E04F67]" aria-hidden="true" />
          Executing AI intelligence request…
        </div>
      )}

      <ModuleRouter activeTab={activeTab} onNavigate={setActiveTab} ws={ws} handlers={handlers} />
    </AppShell>
  );
}
