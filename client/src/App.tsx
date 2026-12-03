import { useState } from 'react';
import { AppShell, type ActiveTabId } from './components/layout/AppShell';
import { ModuleRouter } from './components/layout/ModuleRouter';
import { SessionBlockedFallback, WorkspaceNotices } from './components/layout/WorkspaceNotices';
import { useCareerOsHandlers } from './hooks/useCareerOsHandlers';
import { useWorkspaceSession } from './hooks/useWorkspaceSession';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTabId>('command');
  const ws = useWorkspaceSession();
  const handlers = useCareerOsHandlers(ws, setActiveTab);

  if (!ws.isInitializing && !ws.session) {
    return <SessionBlockedFallback errorBanner={ws.errorBanner} />;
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
      <WorkspaceNotices
        hasSession={Boolean(ws.session)}
        blockedSlices={ws.blockedSlices}
        pendingSyncSlices={ws.pendingSyncSlices}
        errorBanner={ws.errorBanner}
        statusNotice={ws.statusNotice}
        isBusy={ws.isBusy}
        onRetryCloudSync={handlers.handleRetryCloudSync}
        onDismissError={() => ws.setErrorBanner(null)}
        onDismissStatus={() => ws.setStatusNotice(null)}
      />
      <ModuleRouter activeTab={activeTab} onNavigate={setActiveTab} ws={ws} handlers={handlers} />
    </AppShell>
  );
}
