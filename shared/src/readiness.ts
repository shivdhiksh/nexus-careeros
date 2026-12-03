import {
  inferRequiredSkills,
  matchSkillEvidence,
  SKILL_LEVEL_VALUE,
  type SkillMatchType,
} from './careerEngine.js';
import type {
  AdaptiveRoadmap,
  EngineeringBranch,
  ProjectBlueprint,
  RoadmapNode,
  StudentProfile,
} from './schemas.js';

export type { SkillMatchType } from './careerEngine.js';

export interface ReadinessComponent {
  score: number;
  weight: number;
  weightedContribution: number;
  detail: string;
}

export interface SkillGapItem {
  skill: string;
  currentLevel: number;
  targetLevel: number;
  gap: number;
  priority: 'critical' | 'high' | 'moderate';
  matchType?: SkillMatchType;
  matchedFrom?: string;
}

export interface ReadinessBreakdown {
  overallScore: number;
  isPlanningEstimate: true;
  disclaimer: string;
  components: {
    skillCoverage: ReadinessComponent;
    milestoneProgress: ReadinessComponent;
    projectExecution: ReadinessComponent;
    weeklyConsistency: ReadinessComponent;
  };
  skillGaps: SkillGapItem[];
  nextBestStep: {
    title: string;
    reason: string;
    nodeId?: string;
  };
}

export { inferRequiredSkills };

function computeSkillCoverageMetrics(
  profile: Pick<StudentProfile, 'currentSkills' | 'targetCareer' | 'requiredSkillsForTarget'> & {
    branch?: EngineeringBranch;
  },
): {
  score: number;
  skillGaps: SkillGapItem[];
  requiredCount: number;
} {
  const required = inferRequiredSkills(
    profile.targetCareer,
    profile.requiredSkillsForTarget,
    profile.branch,
  );
  const skillGaps: SkillGapItem[] = [];
  let earnedPoints = 0;
  let totalTargetPoints = 0;

  for (const req of required) {
    const targetVal = SKILL_LEVEL_VALUE[req.level];
    const match = matchSkillEvidence(profile.currentSkills, req.name);
    totalTargetPoints += targetVal;
    earnedPoints += Math.min(match.score, targetVal);

    const gap = Math.max(0, Number((targetVal - match.score).toFixed(2)));
    if (gap > 0) {
      skillGaps.push({
        skill: req.name,
        currentLevel: match.score,
        targetLevel: targetVal,
        gap,
        priority: gap >= 2 ? 'critical' : match.score === 0 ? 'high' : 'moderate',
        matchType: match.matchType,
        ...(match.matchedFrom ? { matchedFrom: match.matchedFrom } : {}),
      });
    }
  }

  skillGaps.sort((a, b) => b.gap - a.gap || a.currentLevel - b.currentLevel);
  const score = totalTargetPoints > 0 ? Math.round((earnedPoints / totalTargetPoints) * 100) : 0;
  return { score, skillGaps, requiredCount: required.length };
}

function computeMilestoneMetrics(nodes: RoadmapNode[]): {
  score: number;
  completedCount: number;
} {
  const totalHours = nodes.reduce((sum, n) => sum + n.estimatedHours, 0);
  const completedNodes = nodes.filter((n) => n.status === 'completed');
  const completedHours = completedNodes.reduce((sum, n) => sum + n.estimatedHours, 0);
  const inProgressPartial = nodes
    .filter((n) => n.status === 'in_progress')
    .reduce((sum, n) => {
      const doneSteps = n.dailyMissionSteps.filter((s) => s.done).length;
      const ratio = n.dailyMissionSteps.length > 0 ? doneSteps / n.dailyMissionSteps.length : 0.3;
      return sum + n.estimatedHours * ratio;
    }, 0);

  const score =
    totalHours > 0
      ? Math.min(100, Math.round(((completedHours + inProgressPartial) / totalHours) * 100))
      : 0;
  return { score, completedCount: completedNodes.length };
}

function computeProjectMetrics(
  projects: ProjectBlueprint[],
  nodes: RoadmapNode[],
): {
  score: number;
  detail: string;
} {
  const allMilestones = projects.flatMap((p) => p.milestones);
  const completedProjectMilestones = allMilestones.filter((m) => m.completed).length;
  const projectNodes = nodes.filter((n) => n.category === 'project');
  const completedProjectNodes = projectNodes.filter((n) => n.status === 'completed').length;

  const totalUnits = allMilestones.length + projectNodes.length;
  const completedUnits = completedProjectMilestones + completedProjectNodes;
  const score = totalUnits > 0 ? Math.round((completedUnits / totalUnits) * 100) : 0;
  const detail =
    allMilestones.length > 0
      ? `${String(completedProjectMilestones)}/${String(allMilestones.length)} project milestones completed`
      : `${String(completedProjectNodes)}/${String(projectNodes.length)} project roadmap nodes done`;

  return { score, detail };
}

function computeConsistencyMetrics(
  nodes: RoadmapNode[],
  weeklyHoursAvailable: number,
): {
  score: number;
  completedSteps: number;
  totalSteps: number;
} {
  const completedSteps = nodes.reduce(
    (sum, n) => sum + n.dailyMissionSteps.filter((s) => s.done).length,
    0,
  );
  const totalSteps = nodes.reduce((sum, n) => sum + n.dailyMissionSteps.length, 0);
  const stepRatio = totalSteps > 0 ? completedSteps / totalSteps : 0;
  const capacitySignal = Math.min(1, weeklyHoursAvailable / 15);
  // Never award consistency credit when zero daily mission steps have been completed.
  const score =
    completedSteps === 0 ? 0 : Math.round((stepRatio * 0.7 + capacitySignal * 0.3) * 100);
  return { score, completedSteps, totalSteps };
}

function pickNextBestStep(nodes: RoadmapNode[]): ReadinessBreakdown['nextBestStep'] {
  const activeNode =
    nodes.find((n) => n.status === 'in_progress') ?? nodes.find((n) => n.status === 'available');

  if (activeNode) {
    const remainingSteps = activeNode.dailyMissionSteps.filter((s) => !s.done).length;
    return {
      title: activeNode.title,
      reason:
        activeNode.status === 'in_progress'
          ? `Continue active Week ${String(activeNode.weekNumber)} milestone (${String(remainingSteps)} mission steps left).`
          : `All prerequisites met for Week ${String(activeNode.weekNumber)} (${String(activeNode.estimatedHours)}h budget).`,
      nodeId: activeNode.id,
    };
  }

  if (nodes.length > 0 && nodes.every((n) => n.status === 'completed')) {
    return {
      title: 'Advance to Capstone Portfolio & Mock Interviews',
      reason:
        'All current roadmap milestones are completed. Generate a 90-day stretch roadmap or verify projects.',
    };
  }

  return {
    title: 'Generate Your Personalized Adaptive Roadmap',
    reason: 'Create a 30-day or 90-day skill tree aligned with your weekly hours and target role.',
  };
}

/**
 * Computes transparent, deterministic career readiness planning metrics across skill coverage (45%),
 * milestone progress (30%), project execution (15%), and mission/capacity consistency (10%).
 */
export function calculateReadiness(params: {
  profile: Pick<
    StudentProfile,
    'currentSkills' | 'targetCareer' | 'weeklyHoursAvailable' | 'requiredSkillsForTarget'
  > & { branch?: EngineeringBranch };
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
}): ReadinessBreakdown {
  const { profile, roadmap, projects } = params;
  const nodes: RoadmapNode[] = roadmap?.nodes ?? [];

  const skills = computeSkillCoverageMetrics(profile);
  const milestones = computeMilestoneMetrics(nodes);
  const project = computeProjectMetrics(projects, nodes);
  const consistency = computeConsistencyMetrics(nodes, profile.weeklyHoursAvailable);

  const weightedSkill = Number((skills.score * 0.45).toFixed(1));
  const weightedMilestone = Number((milestones.score * 0.3).toFixed(1));
  const weightedProject = Number((project.score * 0.15).toFixed(1));
  const weightedConsistency = Number((consistency.score * 0.1).toFixed(1));
  const overallScore = Math.min(
    100,
    Math.round(weightedSkill + weightedMilestone + weightedProject + weightedConsistency),
  );

  return {
    overallScore,
    isPlanningEstimate: true,
    disclaimer:
      'Planning estimate derived transparently from skill coverage (45%), milestone progress (30%), project execution (15%), and mission execution/capacity proxy (10%). Not a guaranteed hiring or career outcome.',
    components: {
      skillCoverage: {
        score: skills.score,
        weight: 0.45,
        weightedContribution: weightedSkill,
        detail: `${String(skills.requiredCount - skills.skillGaps.length)}/${String(skills.requiredCount)} core skills at or near target level`,
      },
      milestoneProgress: {
        score: milestones.score,
        weight: 0.3,
        weightedContribution: weightedMilestone,
        detail: `${String(milestones.completedCount)}/${String(nodes.length)} roadmap nodes completed`,
      },
      projectExecution: {
        score: project.score,
        weight: 0.15,
        weightedContribution: weightedProject,
        detail: project.detail,
      },
      weeklyConsistency: {
        score: consistency.score,
        weight: 0.1,
        weightedContribution: weightedConsistency,
        detail: `${String(consistency.completedSteps)}/${String(consistency.totalSteps)} mission steps checked · ${String(profile.weeklyHoursAvailable)}h/wk budget proxy`,
      },
    },
    skillGaps: skills.skillGaps,
    nextBestStep: pickNextBestStep(nodes),
  };
}
