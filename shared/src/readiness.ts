import type {
  AdaptiveRoadmap,
  ProjectBlueprint,
  RoadmapNode,
  SkillLevel,
  StudentProfile,
  StudentSkill,
} from './schemas.js';

export interface ReadinessComponent {
  score: number;
  weight: number;
  weightedContribution: number;
  detail: string;
}

export type SkillMatchType = 'exact' | 'partial' | 'none';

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

const LEVEL_VALUE: Record<SkillLevel, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};

const DEFAULT_REQUIRED_SKILLS: Record<string, StudentSkill[]> = {
  backend: [
    { name: 'Data Structures & Algorithms', level: 'intermediate' },
    { name: 'TypeScript / Node.js or Java / Go', level: 'intermediate' },
    { name: 'SQL & Database Design', level: 'intermediate' },
    { name: 'REST APIs & Authentication', level: 'intermediate' },
    { name: 'System Design & Caching', level: 'beginner' },
    { name: 'Docker & Cloud Deployment', level: 'beginner' },
  ],
  ai: [
    { name: 'Python & NumPy/Pandas', level: 'intermediate' },
    { name: 'Machine Learning Fundamentals', level: 'intermediate' },
    { name: 'LLM & Prompt Engineering', level: 'intermediate' },
    { name: 'Data Structures & Algorithms', level: 'intermediate' },
    { name: 'APIs & Model Serving', level: 'beginner' },
  ],
  frontend: [
    { name: 'TypeScript & Modern JavaScript', level: 'intermediate' },
    { name: 'React & State Architecture', level: 'intermediate' },
    { name: 'Accessibility (WCAG) & CSS', level: 'intermediate' },
    { name: 'Testing (Unit & E2E)', level: 'beginner' },
    { name: 'Data Structures & Algorithms', level: 'intermediate' },
  ],
  embedded: [
    { name: 'C / Embedded C', level: 'intermediate' },
    { name: 'Computer Architecture & RTOS', level: 'intermediate' },
    { name: 'Communication Protocols (I2C/SPI/UART)', level: 'intermediate' },
    { name: 'Digital Electronics & Debugging', level: 'beginner' },
  ],
};

export function inferRequiredSkills(targetCareer: string, explicitSkills?: StudentSkill[]): StudentSkill[] {
  if (explicitSkills && explicitSkills.length > 0) {
    return explicitSkills;
  }
  const lower = targetCareer.toLowerCase();
  if (/\b(embed|embedded|vlsi|iot|ece|firmware)\b/.test(lower)) {
    return DEFAULT_REQUIRED_SKILLS.embedded ?? [];
  }
  if (/\b(ai|ml|machine learning|data science|data engineer)\b/.test(lower)) {
    return DEFAULT_REQUIRED_SKILLS.ai ?? [];
  }
  if (/\b(front|frontend|front-end|ui|ux|react)\b/.test(lower)) {
    return DEFAULT_REQUIRED_SKILLS.frontend ?? [];
  }
  return DEFAULT_REQUIRED_SKILLS.backend ?? [];
}

const STOP_WORDS = new Set(['and', 'or', 'the', 'for', 'with', 'core', 'fundamentals', 'design']);

function tokenizeSkill(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .filter((t) => (t.length >= 2 || t === 'c' || t === 'r') && !STOP_WORDS.has(t));
}

interface SkillMatchResult {
  score: number;
  matchType: SkillMatchType;
  matchedFrom?: string;
}

/**
 * Evaluates student proficiency against a target skill name while distinguishing
 * confirmed exact/full-token proficiency from fractional keyword overlap.
 */
function matchSkillEvidence(studentSkills: StudentSkill[], requiredName: string): SkillMatchResult {
  const normReq = requiredName.toLowerCase().trim();
  const reqTokens = tokenizeSkill(normReq);
  let bestScore = 0;
  let bestType: SkillMatchType = 'none';
  let bestSource: string | undefined;

  for (const s of studentSkills) {
    const normStudent = s.name.toLowerCase().trim();
    const levelPoints = LEVEL_VALUE[s.level];

    if (normStudent === normReq) {
      if (levelPoints >= bestScore) {
        bestScore = levelPoints;
        bestType = 'exact';
        bestSource = `${s.name} (${s.level})`;
      }
      continue;
    }

    if (reqTokens.length === 0) continue;
    const studentTokenSet = new Set(tokenizeSkill(normStudent));
    const matchedCount = reqTokens.filter((tok) => studentTokenSet.has(tok)).length;

    if (matchedCount === reqTokens.length && levelPoints >= bestScore) {
      bestScore = levelPoints;
      bestType = 'exact';
      bestSource = `${s.name} (${s.level})`;
    } else if (matchedCount > 0) {
      const partial = Number(((levelPoints * matchedCount) / reqTokens.length).toFixed(2));
      const bounded = Math.min(levelPoints, partial);
      if (bounded > bestScore) {
        bestScore = bounded;
        bestType = 'partial';
        bestSource = `${s.name} (${s.level})`;
      }
    }
  }

  return {
    score: bestScore,
    matchType: bestType,
    ...(bestSource ? { matchedFrom: bestSource } : {}),
  };
}

export function calculateReadiness(params: {
  profile: Pick<StudentProfile, 'currentSkills' | 'targetCareer' | 'weeklyHoursAvailable' | 'requiredSkillsForTarget'>;
  roadmap: AdaptiveRoadmap | null;
  projects: ProjectBlueprint[];
}): ReadinessBreakdown {
  const { profile, roadmap, projects } = params;
  const required = inferRequiredSkills(profile.targetCareer, profile.requiredSkillsForTarget);

  // 1. Skill Coverage (45%)
  const skillGaps: SkillGapItem[] = [];
  let earnedSkillPoints = 0;
  let totalTargetPoints = 0;

  for (const req of required) {
    const targetVal = LEVEL_VALUE[req.level];
    const match = matchSkillEvidence(profile.currentSkills, req.name);
    totalTargetPoints += targetVal;
    earnedSkillPoints += Math.min(match.score, targetVal);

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

  const skillCoverageScore =
    totalTargetPoints > 0 ? Math.round((earnedSkillPoints / totalTargetPoints) * 100) : 0;

  // 2. Milestone Progress (30%)
  const nodes: RoadmapNode[] = roadmap?.nodes ?? [];
  const totalHours = nodes.reduce((sum, n) => sum + n.estimatedHours, 0);
  const completedHours = nodes
    .filter((n) => n.status === 'completed')
    .reduce((sum, n) => sum + n.estimatedHours, 0);
  const inProgressPartial = nodes
    .filter((n) => n.status === 'in_progress')
    .reduce((sum, n) => {
      const doneSteps = n.dailyMissionSteps.filter((s) => s.done).length;
      const ratio = n.dailyMissionSteps.length > 0 ? doneSteps / n.dailyMissionSteps.length : 0.3;
      return sum + n.estimatedHours * ratio;
    }, 0);

  const milestoneScore =
    totalHours > 0 ? Math.min(100, Math.round(((completedHours + inProgressPartial) / totalHours) * 100)) : 0;

  // 3. Project Execution (15%)
  const allMilestones = projects.flatMap((p) => p.milestones);
  const completedProjectMilestones = allMilestones.filter((m) => m.completed).length;
  const projectRoadmapNodes = nodes.filter((n) => n.category === 'project');
  const completedProjectNodes = projectRoadmapNodes.filter((n) => n.status === 'completed').length;

  const totalProjectUnits = allMilestones.length + projectRoadmapNodes.length;
  const completedProjectUnits = completedProjectMilestones + completedProjectNodes;
  const projectScore =
    totalProjectUnits > 0 ? Math.round((completedProjectUnits / totalProjectUnits) * 100) : 0;

  // 4. Weekly Consistency & Capacity Alignment (10%)
  // Never award consistency points when zero daily mission steps have been completed.
  const completedMissionSteps = nodes.reduce(
    (sum, n) => sum + n.dailyMissionSteps.filter((s) => s.done).length,
    0,
  );
  const totalMissionSteps = nodes.reduce((sum, n) => sum + n.dailyMissionSteps.length, 0);
  const stepRatio = totalMissionSteps > 0 ? completedMissionSteps / totalMissionSteps : 0;
  const capacitySignal = Math.min(1, profile.weeklyHoursAvailable / 15);
  const consistencyScore =
    completedMissionSteps === 0 ? 0 : Math.round((stepRatio * 0.7 + capacitySignal * 0.3) * 100);

  const weightedSkill = Number((skillCoverageScore * 0.45).toFixed(1));
  const weightedMilestone = Number((milestoneScore * 0.3).toFixed(1));
  const weightedProject = Number((projectScore * 0.15).toFixed(1));
  const weightedConsistency = Number((consistencyScore * 0.1).toFixed(1));

  const overallScore = Math.min(
    100,
    Math.round(weightedSkill + weightedMilestone + weightedProject + weightedConsistency),
  );

  // Next best step recommendation (transparent & deterministic)
  const activeNode =
    nodes.find((n) => n.status === 'in_progress') ??
    nodes.find((n) => n.status === 'available');

  const nextBestStep = activeNode
    ? {
        title: activeNode.title,
        reason:
          activeNode.status === 'in_progress'
            ? `Continue active Week ${String(activeNode.weekNumber)} milestone (${String(activeNode.dailyMissionSteps.filter((s) => !s.done).length)} mission steps left).`
            : `All prerequisites met for Week ${String(activeNode.weekNumber)} (${String(activeNode.estimatedHours)}h budget).`,
        nodeId: activeNode.id,
      }
    : nodes.length > 0 && nodes.every((n) => n.status === 'completed')
      ? {
          title: 'Advance to Capstone Portfolio & Mock Interviews',
          reason: 'All current roadmap milestones are completed. Generate a 90-day stretch roadmap or verify projects.',
        }
      : {
          title: 'Generate Your Personalized Adaptive Roadmap',
          reason: 'Create a 30-day or 90-day skill tree aligned with your weekly hours and target role.',
        };

  return {
    overallScore,
    isPlanningEstimate: true,
    disclaimer:
      'Planning estimate derived transparently from skill coverage (45%), milestone progress (30%), project execution (15%), and mission execution/capacity proxy (10%). Not a guaranteed hiring or career outcome.',
    components: {
      skillCoverage: {
        score: skillCoverageScore,
        weight: 0.45,
        weightedContribution: weightedSkill,
        detail: `${String(required.length - skillGaps.length)}/${String(required.length)} core skills at or near target level`,
      },
      milestoneProgress: {
        score: milestoneScore,
        weight: 0.3,
        weightedContribution: weightedMilestone,
        detail: `${String(nodes.filter((n) => n.status === 'completed').length)}/${String(nodes.length)} roadmap nodes completed`,
      },
      projectExecution: {
        score: projectScore,
        weight: 0.15,
        weightedContribution: weightedProject,
        detail:
          allMilestones.length > 0
            ? `${String(completedProjectMilestones)}/${String(allMilestones.length)} project milestones completed`
            : `${String(completedProjectNodes)}/${String(projectRoadmapNodes.length)} project roadmap nodes done`,
      },
      weeklyConsistency: {
        score: consistencyScore,
        weight: 0.1,
        weightedContribution: weightedConsistency,
        detail: `${String(completedMissionSteps)}/${String(totalMissionSteps)} mission steps checked · ${String(profile.weeklyHoursAvailable)}h/wk budget proxy`,
      },
    },
    skillGaps,
    nextBestStep,
  };
}
