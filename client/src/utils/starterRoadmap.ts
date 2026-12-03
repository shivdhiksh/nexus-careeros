import {
  inferRequiredSkills,
  normalizeAndValidateRoadmapGraph,
  type AdaptiveRoadmap,
  type RoadmapNode,
  type StudentProfile,
} from '@nexus/shared';

/**
 * Builds an explicitly labeled, non-AI deterministic starter roadmap derived solely from
 * the student's target career skill baseline and weekly capacity when live AI is unreachable.
 */
export function buildDeterministicStarterRoadmap(
  profile: StudentProfile,
  horizonDays: 30 | 90,
): AdaptiveRoadmap {
  const maxWeeks = horizonDays === 30 ? 4 : 12;
  const requiredSkills = inferRequiredSkills(
    profile.targetCareer,
    profile.requiredSkillsForTarget,
  ).slice(0, 4);
  const horizonTag = horizonDays === 30 ? '30_day' : '90_day';

  const coreNodes: RoadmapNode[] = requiredSkills.map((skill, idx) => {
    const stepWeek = Math.min(maxWeeks, Math.max(1, idx + 1));
    const prevId = idx > 0 ? `starter-skill-${String(idx)}` : null;
    return {
      id: `starter-skill-${String(idx + 1)}`,
      title: `Core Practice: ${skill.name}`,
      description: `Build foundational hands-on proficiency in ${skill.name} toward ${profile.targetCareer}.`,
      horizon: horizonTag,
      weekNumber: stepWeek,
      category: idx === 0 ? 'fundamentals' : 'core_skill',
      skillsTargeted: [skill.name],
      estimatedHours: Math.max(4, Math.min(12, Math.round(profile.weeklyHoursAvailable * 0.6))),
      dependencies: prevId ? [prevId] : [],
      status: idx === 0 ? 'available' : 'locked',
      dailyMissionSteps: [
        {
          id: `starter-${String(idx + 1)}-step-1`,
          label: `Review core concepts and documentation for ${skill.name}`,
          done: false,
        },
        {
          id: `starter-${String(idx + 1)}-step-2`,
          label: `Complete one scoped mini-exercise applying ${skill.name}`,
          done: false,
        },
      ],
    };
  });

  const lastSkillId = coreNodes.length > 0 ? coreNodes[coreNodes.length - 1]?.id : undefined;
  const capstoneNode: RoadmapNode = {
    id: 'starter-capstone',
    title: `${profile.targetCareer} Starter Portfolio Project`,
    description: `Combine your starter modules into a documented GitHub repository demonstrating practical execution.`,
    horizon: horizonTag,
    weekNumber: Math.min(maxWeeks, Math.max(2, coreNodes.length + 1)),
    category: 'project',
    skillsTargeted: requiredSkills.map((s) => s.name).slice(0, 3),
    estimatedHours: 10,
    dependencies: lastSkillId ? [lastSkillId] : [],
    status: lastSkillId ? 'locked' : 'available',
    dailyMissionSteps: [
      {
        id: 'starter-cap-step-1',
        label: 'Implement core project deliverable and add automated tests',
        done: false,
      },
      {
        id: 'starter-cap-step-2',
        label: 'Publish clean README documenting architecture and trade-offs',
        done: false,
      },
    ],
  };

  const validated = normalizeAndValidateRoadmapGraph(
    [...coreNodes, capstoneNode],
    profile.weeklyHoursAvailable,
  );
  const now = new Date().toISOString();

  return {
    id: `starter-roadmap-${String(Date.now())}`,
    targetCareer: profile.targetCareer,
    horizonDays,
    weeklyHoursBudget: profile.weeklyHoursAvailable,
    ...(profile.targetCompletionDate ? { targetCompletionDate: profile.targetCompletionDate } : {}),
    nodes: validated.nodes,
    adaptationHistory: [
      {
        id: `adapt-starter-${String(Date.now())}`,
        timestamp: now,
        trigger: 'initial',
        explanation:
          'OFFLINE DETERMINISTIC STARTER PLAN (Non-AI Template) — Live AI providers were temporarily unavailable. You can track milestones or re-generate a full AI roadmap anytime.',
        preservedCompletedCount: 0,
        addedNodeTitles: validated.nodes.map((n) => n.title),
        modifiedNodeTitles: [],
        removedNodeTitles: [],
      },
    ],
    updatedAt: now,
  };
}
