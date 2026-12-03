import type { ReactNode } from 'react';
import { Suspense, lazy } from 'react';
import { calculateReadiness } from '@nexus/shared';
import { Loader2 } from 'lucide-react';
import type { useCareerOsHandlers } from '../../hooks/useCareerOsHandlers';
import type { useWorkspaceSession } from '../../hooks/useWorkspaceSession';
import { CommandCenter } from '../command/CommandCenter';
import type { ActiveTabId } from './AppShell';
import { ErrorBoundary } from './ErrorBoundary';
import { ModulePrerequisiteGate } from './ModulePrerequisiteGate';

const ProfileIntake = lazy(() =>
  import('../profile/ProfileIntake').then((m) => ({ default: m.ProfileIntake })),
);
const SkillTreeView = lazy(() =>
  import('../roadmap/SkillTreeView').then((m) => ({ default: m.SkillTreeView })),
);
const LearnUpskillModule = lazy(() =>
  import('../learn/LearnUpskillModule').then((m) => ({ default: m.LearnUpskillModule })),
);
const CareerDigitalTwin = lazy(() =>
  import('../twin/CareerDigitalTwin').then((m) => ({ default: m.CareerDigitalTwin })),
);
const ProjectIntelligence = lazy(() =>
  import('../projects/ProjectIntelligence').then((m) => ({ default: m.ProjectIntelligence })),
);
const OpportunityRadarModule = lazy(() =>
  import('../radar/OpportunityRadarModule').then((m) => ({ default: m.OpportunityRadarModule })),
);
const ProfessionalIdentityModule = lazy(() =>
  import('../identity/ProfessionalIdentityModule').then((m) => ({
    default: m.ProfessionalIdentityModule,
  })),
);
const InternshipJobModule = lazy(() =>
  import('../jobs/InternshipJobModule').then((m) => ({ default: m.InternshipJobModule })),
);
const CareerAgentPanel = lazy(() =>
  import('../agent/CareerAgentPanel').then((m) => ({ default: m.CareerAgentPanel })),
);

interface PrerequisiteSpec {
  title: string;
  blockLabel: string;
  description: string;
  requiresProfile: boolean;
  requiresRoadmap: boolean;
}

const MODULE_PREREQUISITES: Partial<Record<ActiveTabId, PrerequisiteSpec>> = {
  roadmap: {
    title: 'Career Roadmap',
    blockLabel: 'BLOCK 02 · ADAPTIVE ROADMAP',
    description:
      'Generate interactive 30-day and 90-day SVG dependency trees calibrated to your skills, branch, and weekly study budget while preserving every completed milestone.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  learn: {
    title: 'Learn & Upskill',
    blockLabel: 'BLOCK 03 · LEARN & UPSKILL',
    description:
      'Complete synced daily learning missions, take adaptive diagnostic quizzes, track weak topics, and inspect search-grounded official study links tailored to your profile.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  projects: {
    title: 'Build & Showcase',
    blockLabel: 'BLOCK 04 · BUILD & SHOWCASE',
    description:
      'Generate role-specific portfolio blueprints matched to your skill gaps, attach live evidence URLs, and inspect public GitHub repositories.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  twin: {
    title: 'Career Digital Twin',
    blockLabel: 'INNOVATION · CAREER DIGITAL TWIN',
    description:
      'Simulate academic exam weeks, career pivots, newly learned skills, and deadline changes with transparent before-and-after diffs before updating your roadmap.',
    requiresProfile: true,
    requiresRoadmap: true,
  },
  radar: {
    title: 'Opportunity Radar',
    blockLabel: 'BLOCK 05 · OPPORTUNITY RADAR',
    description:
      'Discover hackathons, open-source programs, scholarships, and developer events via grounded search links and track verified application deadlines.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  identity: {
    title: 'Identity & Interview',
    blockLabel: 'BLOCK 06 · PROFESSIONAL IDENTITY',
    description:
      'Run PII-scrubbed resume alignment reviews, refine LinkedIn positioning, and practice role-tailored technical and behavioral mock interviews.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  jobs: {
    title: 'Internships & Jobs',
    blockLabel: 'BLOCK 07 · INTERNSHIPS & JOBS',
    description:
      'Analyze real job descriptions against your current skill profile, identify exact missing requirements, and manage your application pipeline.',
    requiresProfile: true,
    requiresRoadmap: false,
  },
  agent: {
    title: 'AI Career Agent',
    blockLabel: 'BLOCK 08 · PERSONAL AI AGENT',
    description:
      'Receive weekly strategic plans integrating all eight CareerOS modules and review optional roadmap patches before approving changes.',
    requiresProfile: true,
    requiresRoadmap: true,
  },
};

interface ModuleRouterProps {
  activeTab: ActiveTabId;
  onNavigate: (tab: ActiveTabId) => void;
  ws: ReturnType<typeof useWorkspaceSession>;
  handlers: ReturnType<typeof useCareerOsHandlers>;
}

const SUSPENSE_FALLBACK = (
  <div className="p-8 rounded-xl border border-[#2A2F3D] bg-[#12141A] text-sm font-mono-tech text-[#A6B0C0] flex items-center gap-2">
    <Loader2 className="h-4 w-4 animate-spin text-[#E04F67]" aria-hidden="true" />
    Loading module…
  </div>
);

/** Renders the active CareerOS module or a clear actionable prerequisite view when setup is needed. */
export function ModuleRouter({ activeTab, onNavigate, ws, handlers }: ModuleRouterProps) {
  const { profile, roadmap, projects, isBusy, isInitializing } = ws;

  if (activeTab === 'command') {
    return (
      <CommandCenter
        profile={profile}
        roadmap={roadmap}
        projects={projects}
        liveTrends={handlers.liveTrends}
        learnAttemptsCount={ws.learnState.quizAttempts.length}
        savedOpportunitiesCount={ws.opportunitiesState.items.length}
        resumeScore={ws.identityState.resumeAnalysis?.heuristicCompatibilityScore}
        applicationsCount={ws.jobsState.applications.length}
        isBusy={isBusy || isInitializing}
        aiGenerationFailed={handlers.aiGenerationFailed}
        onNavigate={onNavigate}
        onGenerateRoadmap={handlers.handleGenerateRoadmap}
        onLoadStarterTemplate={handlers.handleLoadStarterRoadmap}
        onToggleMissionStep={handlers.handleToggleMissionStep}
        onFetchLiveTrends={handlers.handleFetchLiveTrends}
      />
    );
  }

  const prereq = MODULE_PREREQUISITES[activeTab];
  const blocked =
    prereq && ((prereq.requiresProfile && !profile) || (prereq.requiresRoadmap && !roadmap));
  if (prereq && blocked) {
    return (
      <ModulePrerequisiteGate
        moduleId={activeTab}
        moduleTitle={prereq.title}
        blockLabel={prereq.blockLabel}
        description={prereq.description}
        requiresProfile={prereq.requiresProfile}
        requiresRoadmap={prereq.requiresRoadmap}
        hasProfile={Boolean(profile)}
        hasRoadmap={Boolean(roadmap)}
        isBusy={isBusy}
        onNavigate={onNavigate}
        onGenerateRoadmap={handlers.handleGenerateRoadmap}
      />
    );
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={SUSPENSE_FALLBACK}>
        {renderLazyModule({ activeTab, onNavigate, ws, handlers })}
      </Suspense>
    </ErrorBoundary>
  );
}

function buildLazyModuleMap({
  onNavigate,
  ws,
  handlers,
  missingSkills,
}: {
  onNavigate: (tab: ActiveTabId) => void;
  ws: ReturnType<typeof useWorkspaceSession>;
  handlers: ReturnType<typeof useCareerOsHandlers>;
  missingSkills: string[];
}): Record<Exclude<ActiveTabId, 'command'>, () => ReactNode> {
  const {
    profile,
    roadmap,
    projects,
    isBusy,
    learnState,
    opportunitiesState,
    identityState,
    jobsState,
  } = ws;
  if (!profile) {
    return {
      profile: () => (
        <ProfileIntake
          uid={ws.session?.uid ?? ''}
          existingProfile={null}
          syncStatus={ws.profileSyncStatus}
          isBusy={isBusy}
          onSaveProfileOnly={handlers.handleSaveProfileOnly}
          onAnalyzeAndSave={handlers.handleAnalyzeAndSave}
          onApplyRecommendation={handlers.handleApplyRecommendation}
          onRetryCloudSync={handlers.handleRetryCloudSync}
        />
      ),
      roadmap: () => null,
      learn: () => null,
      twin: () => null,
      projects: () => null,
      radar: () => null,
      identity: () => null,
      jobs: () => null,
      agent: () => null,
    };
  }

  return {
    profile: () => (
      <ProfileIntake
        uid={ws.session?.uid ?? ''}
        existingProfile={profile}
        syncStatus={ws.profileSyncStatus}
        isBusy={isBusy}
        onSaveProfileOnly={handlers.handleSaveProfileOnly}
        onAnalyzeAndSave={handlers.handleAnalyzeAndSave}
        onApplyRecommendation={handlers.handleApplyRecommendation}
        onRetryCloudSync={handlers.handleRetryCloudSync}
      />
    ),
    roadmap: () => (
      <SkillTreeView
        roadmap={roadmap}
        weeklyHoursAvailable={profile.weeklyHoursAvailable}
        isBusy={isBusy}
        aiGenerationFailed={handlers.aiGenerationFailed}
        onGenerateRoadmap={handlers.handleGenerateRoadmap}
        onLoadStarterTemplate={handlers.handleLoadStarterRoadmap}
        onUpdateNodeStatus={handlers.handleUpdateNodeStatus}
        onToggleMissionStep={handlers.handleToggleMissionStep}
        onQuickRecalculate={handlers.handleQuickRecalculate}
      />
    ),
    learn: () => (
      <LearnUpskillModule
        profile={profile}
        roadmap={roadmap}
        learnState={learnState}
        practiceSession={handlers.practiceSession}
        resourcesSession={handlers.resourcesSession}
        isBusy={isBusy}
        onToggleMissionStep={handlers.handleToggleMissionStep}
        onRequestPractice={handlers.handleRequestPractice}
        onRecordQuizAttempt={handlers.handleRecordQuizAttempt}
        onRequestGroundedResources={handlers.handleRequestGroundedResources}
      />
    ),
    twin: () => (
      <CareerDigitalTwin
        profile={profile}
        roadmap={roadmap}
        projects={projects}
        simulatedRoadmap={handlers.simulatedRoadmap}
        simulatedScenario={handlers.simScenario}
        simulatedVerificationNotes={handlers.simVerificationNotes}
        isBusy={isBusy}
        onSimulate={handlers.handleSimulateTwin}
        onCommitSimulation={handlers.handleCommitSimulation}
        onDiscardSimulation={handlers.discardSimulation}
        onNavigate={onNavigate}
      />
    ),
    projects: () => (
      <ProjectIntelligence
        profile={profile}
        projects={projects}
        githubAnalysis={ws.githubAnalysis}
        missingSkills={missingSkills}
        isBusy={isBusy}
        onGenerateProjects={handlers.handleGenerateProjects}
        onToggleMilestone={handlers.handleToggleProjectMilestone}
        onSaveProjectEvidence={handlers.handleSaveProjectEvidence}
        onAnalyzeGitHub={handlers.handleAnalyzeGitHub}
      />
    ),
    radar: () => (
      <OpportunityRadarModule
        profile={profile}
        opportunitiesState={opportunitiesState}
        latestDiscovery={handlers.latestDiscovery}
        isBusy={isBusy}
        onDiscover={handlers.handleDiscoverOpportunities}
        onSaveOpportunity={handlers.handleSaveOpportunity}
        onUpdateStatus={handlers.handleUpdateOpportunityStatus}
        onDeleteOpportunity={handlers.handleDeleteOpportunity}
      />
    ),
    identity: () => (
      <ProfessionalIdentityModule
        profile={profile}
        identityState={identityState}
        missingSkills={missingSkills}
        isBusy={isBusy}
        onAnalyzeResume={(resumeText) => handlers.handleAnalyzeResume(resumeText, missingSkills)}
        onGenerateInterviewQuestions={() =>
          handlers.handleGenerateInterviewQuestions(missingSkills)
        }
        onEvaluateInterviewAnswer={handlers.handleEvaluateInterviewAnswer}
      />
    ),
    jobs: () => (
      <InternshipJobModule
        profile={profile}
        jobsState={jobsState}
        isBusy={isBusy}
        onAnalyzeJob={handlers.handleAnalyzeJob}
        onSaveApplication={handlers.handleSaveApplication}
        onUpdateApplicationStatus={handlers.handleUpdateApplicationStatus}
        onDeleteApplication={handlers.handleDeleteApplication}
      />
    ),
    agent: () => (
      <CareerAgentPanel
        profile={profile}
        roadmap={roadmap}
        advice={ws.agentAdvice}
        connectedSummary={[
          `Skills: ${String(profile.currentSkills.length)}`,
          `Quizzes: ${String(learnState.quizAttempts.length)}`,
          `Projects: ${String(projects.length)}`,
          `Opportunities: ${String(opportunitiesState.items.length)}`,
          `Applications: ${String(jobsState.applications.length)}`,
        ]}
        isBusy={isBusy}
        onRequestAdvice={handlers.handleRequestAdvice}
        onRespondToChange={handlers.handleRespondToAgentChange}
      />
    ),
  };
}

function renderLazyModule({ activeTab, onNavigate, ws, handlers }: ModuleRouterProps) {
  if (activeTab === 'command') return null;
  const missingSkills = ws.profile
    ? calculateReadiness({
        profile: ws.profile,
        roadmap: ws.roadmap,
        projects: ws.projects,
      }).skillGaps.map((g) => g.skill)
    : [];
  return buildLazyModuleMap({ onNavigate, ws, handlers, missingSkills })[activeTab]();
}
