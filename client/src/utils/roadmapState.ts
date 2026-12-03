import {
  normalizeAndValidateRoadmapGraph,
  type AdaptiveRoadmap,
  type AgentCrossOsContext,
  type DigitalTwinScenarioInput,
  type GitHubPortfolioAnalysis,
  type IdentityState,
  type JobsState,
  type LearnState,
  type OpportunitiesState,
  type ProjectBlueprint,
  type ProposedRoadmapChange,
  type RoadmapNode,
  type RoadmapNodeStatus,
  type StudentProfile,
  type StudentProfileInput,
} from '@nexus/shared';

/** Converts a persisted StudentProfile into a clean API StudentProfileInput payload. */
export function toProfileInput(p: StudentProfile): StudentProfileInput {
  return {
    fullName: p.fullName,
    ...(p.institution ? { institution: p.institution } : {}),
    branch: p.branch,
    yearOfStudy: p.yearOfStudy,
    ...(p.cgpa !== undefined ? { cgpa: p.cgpa } : {}),
    currentSkills: p.currentSkills,
    interests: p.interests,
    targetCareer: p.targetCareer,
    secondaryGoals: p.secondaryGoals,
    weeklyHoursAvailable: p.weeklyHoursAvailable,
    ...(p.targetCompletionDate ? { targetCompletionDate: p.targetCompletionDate } : {}),
    constraints: p.constraints,
    ...(p.githubUsername ? { githubUsername: p.githubUsername } : {}),
    ...(p.aptitudeProfile ? { aptitudeProfile: p.aptitudeProfile } : {}),
  };
}

function finalizeRoadmapNodes(
  roadmap: AdaptiveRoadmap,
  updatedNodes: RoadmapNode[],
): AdaptiveRoadmap {
  const normalized = normalizeAndValidateRoadmapGraph(updatedNodes, roadmap.weeklyHoursBudget);
  return {
    ...roadmap,
    nodes: normalized.nodes,
    updatedAt: new Date().toISOString(),
  };
}

/** Toggles a daily mission step inside a non-locked roadmap node and re-normalizes DAG locks. */
export function toggleRoadmapMissionStep(
  roadmap: AdaptiveRoadmap,
  nodeId: string,
  stepId: string,
): AdaptiveRoadmap {
  const updatedNodes = roadmap.nodes.map((node) => {
    if (node.id !== nodeId || node.status === 'locked') return node;
    const steps = node.dailyMissionSteps.map((s) =>
      s.id === stepId ? { ...s, done: !s.done } : s,
    );
    const nextStatus: RoadmapNodeStatus = steps.every((s) => s.done)
      ? 'completed'
      : steps.some((s) => s.done)
        ? 'in_progress'
        : 'available';

    const { completedAt: existingCompletedAt, ...baseNode } = node;
    return {
      ...baseNode,
      dailyMissionSteps: steps,
      status: nextStatus,
      ...(nextStatus === 'completed'
        ? { completedAt: existingCompletedAt ?? new Date().toISOString() }
        : {}),
    };
  });
  return finalizeRoadmapNodes(roadmap, updatedNodes);
}

/** Updates a roadmap node status directly (omitting completedAt unless completed) and normalizes DAG locks. */
export function updateRoadmapNodeStatus(
  roadmap: AdaptiveRoadmap,
  nodeId: string,
  status: RoadmapNodeStatus,
): AdaptiveRoadmap {
  const updatedNodes = roadmap.nodes.map((node) => {
    if (node.id !== nodeId || node.status === 'locked') return node;
    const { completedAt: _removed, ...baseNode } = node;
    return {
      ...baseNode,
      status,
      ...(status === 'completed'
        ? {
            completedAt: new Date().toISOString(),
            dailyMissionSteps: node.dailyMissionSteps.map((s) => ({ ...s, done: true })),
          }
        : {}),
    };
  });
  return finalizeRoadmapNodes(roadmap, updatedNodes);
}

function resolveAddedNodeMeta(
  horizon: RoadmapNode['horizon'],
  fallbackSkill: string,
  targetChange: ProposedRoadmapChange,
  title: string,
  proposed: NonNullable<ProposedRoadmapChange['proposedNode']>,
) {
  return {
    title,
    description: proposed.description ?? targetChange.rationale,
    horizon,
    weekNumber: targetChange.proposedWeek ?? proposed.weekNumber ?? 1,
    category: proposed.category ?? 'core_skill',
    skillsTargeted: proposed.skillsTargeted ?? [fallbackSkill],
    estimatedHours: targetChange.proposedHours ?? proposed.estimatedHours ?? 4,
    dependencies: proposed.dependencies ?? [],
    dailyMissionSteps: proposed.dailyMissionSteps ?? [
      { id: 'step-1', label: `Complete ${title}`, done: false },
    ],
  };
}

function createAddedNode(
  roadmap: AdaptiveRoadmap,
  targetCareer: string,
  changeId: string,
  targetChange: ProposedRoadmapChange,
  existingIds: Set<string>,
): RoadmapNode | null {
  const proposed = targetChange.proposedNode;
  const title = proposed?.title;
  if (!proposed || !title) return null;
  const horizon: RoadmapNode['horizon'] = roadmap.horizonDays === 30 ? '30_day' : '90_day';
  const suffix = changeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
  const baseId = proposed.id ?? `agent-node-${suffix}`;
  const id = existingIds.has(baseId) ? `${baseId}-${suffix}` : baseId;
  const fallbackSkill = targetCareer || 'Core Skill';
  return {
    id,
    status: 'available',
    ...resolveAddedNodeMeta(horizon, fallbackSkill, targetChange, title, proposed),
  };
}

function applyProposedPatch(
  node: RoadmapNode,
  targetChange: ProposedRoadmapChange,
  patch: NonNullable<ProposedRoadmapChange['proposedNode']>,
): RoadmapNode {
  return {
    ...node,
    title: patch.title ?? node.title,
    description: patch.description ?? targetChange.rationale,
    estimatedHours: targetChange.proposedHours ?? patch.estimatedHours ?? node.estimatedHours,
    weekNumber: targetChange.proposedWeek ?? patch.weekNumber ?? node.weekNumber,
    skillsTargeted: patch.skillsTargeted ?? node.skillsTargeted,
    dailyMissionSteps: patch.dailyMissionSteps ?? node.dailyMissionSteps,
  };
}

function replaceExistingNode(
  node: RoadmapNode,
  targetChange: ProposedRoadmapChange,
  removedTitles: string[],
): RoadmapNode {
  if (node.id !== targetChange.targetNodeId || node.status === 'completed') return node;
  removedTitles.push(node.title);
  const patch = targetChange.proposedNode;
  if (patch) return applyProposedPatch(node, targetChange, patch);
  return {
    ...node,
    description: targetChange.rationale,
    estimatedHours: targetChange.proposedHours ?? node.estimatedHours,
    weekNumber: targetChange.proposedWeek ?? node.weekNumber,
  };
}

function adjustExistingNode(node: RoadmapNode, targetChange: ProposedRoadmapChange): RoadmapNode {
  if (node.id !== targetChange.targetNodeId || node.status === 'completed') return node;
  return {
    ...node,
    ...(targetChange.proposedHours ? { estimatedHours: targetChange.proposedHours } : {}),
    ...(targetChange.proposedWeek ? { weekNumber: targetChange.proposedWeek } : {}),
    ...(targetChange.proposedNode?.title ? { title: targetChange.proposedNode.title } : {}),
  };
}

/** Applies an accepted AI Career Agent proposal onto the active roadmap safely and logs adaptation history. */
export function applyAgentProposalToRoadmap(params: {
  roadmap: AdaptiveRoadmap;
  targetCareer: string;
  changeId: string;
  targetChange: ProposedRoadmapChange;
}): AdaptiveRoadmap {
  const { roadmap, targetCareer, changeId, targetChange } = params;
  const existingIds = new Set(roadmap.nodes.map((n) => n.id));
  const removedTitles: string[] = [];
  let nextNodes = [...roadmap.nodes];

  if (targetChange.action === 'add_node') {
    const added = createAddedNode(roadmap, targetCareer, changeId, targetChange, existingIds);
    if (added) nextNodes.push(added);
  } else if (targetChange.action === 'replace_node' && targetChange.targetNodeId) {
    nextNodes = nextNodes.map((n) => replaceExistingNode(n, targetChange, removedTitles));
  } else if (targetChange.targetNodeId) {
    nextNodes = nextNodes.map((n) => adjustExistingNode(n, targetChange));
  }

  const normalized = normalizeAndValidateRoadmapGraph(nextNodes, roadmap.weeklyHoursBudget);
  const addedTitle =
    targetChange.action === 'add_node' ? targetChange.proposedNode?.title : undefined;
  return {
    ...roadmap,
    nodes: normalized.nodes,
    adaptationHistory: [
      {
        id: `adapt-${String(Date.now())}`,
        timestamp: new Date().toISOString(),
        trigger: 'agent_patch' as const,
        explanation: `Student accepted AI Agent proposal: ${targetChange.rationale}`,
        preservedCompletedCount: normalized.nodes.filter((n) => n.status === 'completed').length,
        addedNodeTitles: addedTitle ? [addedTitle] : [],
        modifiedNodeTitles: targetChange.targetNodeId ? [targetChange.targetNodeId] : [],
        removedNodeTitles: removedTitles,
      },
      ...roadmap.adaptationHistory,
    ].slice(0, 30),
    updatedAt: new Date().toISOString(),
  };
}

/** Builds cross-module telemetry sent to Block 08 Personal AI Career Agent. */
export function buildAgentCrossOsContext(params: {
  projects: ProjectBlueprint[];
  githubAnalysis: GitHubPortfolioAnalysis | null;
  learnState: LearnState;
  opportunitiesState: OpportunitiesState;
  identityState: IdentityState;
  jobsState: JobsState;
}): AgentCrossOsContext {
  const { projects, githubAnalysis, learnState, opportunitiesState, identityState, jobsState } =
    params;
  const attempts = learnState.quizAttempts;
  const avgQuizScore =
    attempts.length > 0
      ? Math.round(attempts.reduce((s, a) => s + a.scorePct, 0) / attempts.length)
      : 0;
  const savedDeadlines = opportunitiesState.items
    .map((i) => i.deadline)
    .filter((d): d is string => Boolean(d))
    .sort();

  return {
    projectsSummary: {
      total: projects.length,
      completedMilestones: projects.reduce(
        (sum, p) => sum + p.milestones.filter((m) => m.completed).length,
        0,
      ),
      ...(githubAnalysis?.username ? { githubUsername: githubAnalysis.username } : {}),
      topLanguages: (githubAnalysis?.topLanguages ?? []).slice(0, 4).map((l) => l.language),
    },
    learningSummary: {
      quizAttemptsCount: attempts.length,
      averageQuizScore: avgQuizScore,
      weakSkills: learnState.weakSkills.slice(0, 6),
    },
    opportunitiesSummary: {
      savedCount: opportunitiesState.items.length,
      ...(savedDeadlines[0] ? { nearestDeadline: savedDeadlines[0] } : {}),
      titles: opportunitiesState.items.slice(0, 4).map((i) => i.title),
    },
    identitySummary: {
      ...(identityState.resumeAnalysis
        ? {
            heuristicResumeScore: identityState.resumeAnalysis.heuristicCompatibilityScore,
            topGap: identityState.resumeAnalysis.skillAndExperienceGaps[0],
          }
        : {}),
      interviewFeedbackCount: identityState.interviewFeedbacks.length,
    },
    applicationsSummary: {
      total: jobsState.applications.length,
      interviewingCount: jobsState.applications.filter((a) => a.status === 'interviewing').length,
      targetRoles: jobsState.applications.slice(0, 4).map((a) => a.roleTitle),
    },
  };
}

/** Commits Digital Twin target date and parameters consistently without retaining stale deadlines. */
export function applyScenarioToProfile(
  profile: StudentProfile,
  scenario: DigitalTwinScenarioInput,
): StudentProfile {
  const careerChanged = profile.targetCareer !== scenario.targetCareer;
  const nextProfile: StudentProfile = {
    ...profile,
    weeklyHoursAvailable: scenario.weeklyHoursAvailable,
    targetCareer: scenario.targetCareer,
    currentSkills: scenario.currentSkills,
    requiredSkillsForTarget: careerChanged ? [] : profile.requiredSkillsForTarget,
    constraints: scenario.constraints,
    updatedAt: new Date().toISOString(),
  };
  if (scenario.targetCompletionDate) {
    nextProfile.targetCompletionDate = scenario.targetCompletionDate;
  } else {
    delete nextProfile.targetCompletionDate;
  }
  return nextProfile;
}

/** Updates a roadmap's optional targetCompletionDate cleanly (deleting cleared dates). */
export function withTargetCompletionDate(
  roadmap: AdaptiveRoadmap,
  targetCompletionDate?: string,
): AdaptiveRoadmap {
  const next: AdaptiveRoadmap = { ...roadmap, updatedAt: new Date().toISOString() };
  if (targetCompletionDate) {
    next.targetCompletionDate = targetCompletionDate;
  } else {
    delete next.targetCompletionDate;
  }
  return next;
}
