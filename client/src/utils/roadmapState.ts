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
    const allDone = steps.every((s) => s.done);
    const anyDone = steps.some((s) => s.done);
    const nextStatus: RoadmapNodeStatus = allDone
      ? 'completed'
      : anyDone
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

  const normalized = normalizeAndValidateRoadmapGraph(updatedNodes, roadmap.weeklyHoursBudget);
  return {
    ...roadmap,
    nodes: normalized.nodes,
    updatedAt: new Date().toISOString(),
  };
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

  const normalized = normalizeAndValidateRoadmapGraph(updatedNodes, roadmap.weeklyHoursBudget);
  return {
    ...roadmap,
    nodes: normalized.nodes,
    updatedAt: new Date().toISOString(),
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
  let nextNodes: RoadmapNode[] = [...roadmap.nodes];
  const existingIds = new Set(nextNodes.map((n) => n.id));
  const removedTitles: string[] = [];

  if (targetChange.action === 'add_node' && targetChange.proposedNode?.title) {
    const deterministicSuffix = changeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
    const baseId = targetChange.proposedNode.id ?? `agent-node-${deterministicSuffix}`;
    const uniqueId = existingIds.has(baseId) ? `${baseId}-${deterministicSuffix}` : baseId;
    const added: RoadmapNode = {
      id: uniqueId,
      title: targetChange.proposedNode.title,
      description: targetChange.proposedNode.description ?? targetChange.rationale,
      horizon: roadmap.horizonDays === 30 ? '30_day' : '90_day',
      weekNumber: targetChange.proposedWeek ?? targetChange.proposedNode.weekNumber ?? 1,
      category: targetChange.proposedNode.category ?? 'core_skill',
      skillsTargeted: targetChange.proposedNode.skillsTargeted ?? [targetCareer || 'Core Skill'],
      estimatedHours: targetChange.proposedHours ?? targetChange.proposedNode.estimatedHours ?? 4,
      dependencies: targetChange.proposedNode.dependencies ?? [],
      status: 'available',
      dailyMissionSteps: targetChange.proposedNode.dailyMissionSteps ?? [
        { id: 'step-1', label: `Complete ${targetChange.proposedNode.title}`, done: false },
      ],
    };
    nextNodes.push(added);
  } else if (targetChange.action === 'replace_node' && targetChange.targetNodeId) {
    nextNodes = nextNodes.map((n) => {
      if (n.id !== targetChange.targetNodeId || n.status === 'completed') return n;
      removedTitles.push(n.title);
      return {
        ...n,
        title: targetChange.proposedNode?.title ?? n.title,
        description: targetChange.proposedNode?.description ?? targetChange.rationale,
        estimatedHours:
          targetChange.proposedHours ?? targetChange.proposedNode?.estimatedHours ?? n.estimatedHours,
        weekNumber: targetChange.proposedWeek ?? targetChange.proposedNode?.weekNumber ?? n.weekNumber,
        skillsTargeted: targetChange.proposedNode?.skillsTargeted ?? n.skillsTargeted,
        dailyMissionSteps: targetChange.proposedNode?.dailyMissionSteps ?? n.dailyMissionSteps,
      };
    });
  } else if (targetChange.targetNodeId) {
    nextNodes = nextNodes.map((n) => {
      if (n.id !== targetChange.targetNodeId || n.status === 'completed') return n;
      return {
        ...n,
        ...(targetChange.proposedHours ? { estimatedHours: targetChange.proposedHours } : {}),
        ...(targetChange.proposedWeek ? { weekNumber: targetChange.proposedWeek } : {}),
        ...(targetChange.proposedNode?.title ? { title: targetChange.proposedNode.title } : {}),
      };
    });
  }

  const normalized = normalizeAndValidateRoadmapGraph(nextNodes, roadmap.weeklyHoursBudget);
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
        addedNodeTitles:
          targetChange.action === 'add_node' && targetChange.proposedNode?.title
            ? [targetChange.proposedNode.title]
            : [],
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

  const avgQuizScore =
    learnState.quizAttempts.length > 0
      ? Math.round(
          learnState.quizAttempts.reduce((s, a) => s + a.scorePct, 0) /
            learnState.quizAttempts.length,
        )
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
      quizAttemptsCount: learnState.quizAttempts.length,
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
  const next: AdaptiveRoadmap = {
    ...roadmap,
    updatedAt: new Date().toISOString(),
  };
  if (targetCompletionDate) {
    next.targetCompletionDate = targetCompletionDate;
  } else {
    delete next.targetCompletionDate;
  }
  return next;
}
