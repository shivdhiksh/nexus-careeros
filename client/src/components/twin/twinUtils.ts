import {
  calculateReadiness,
  type AdaptiveRoadmap,
  type DigitalTwinScenarioInput,
  type ProjectBlueprint,
  type StudentProfile,
} from '@nexus/shared';

export type TwinPresetId = 'custom' | 'exams' | 'career_switch' | 'skill_boost' | 'internship_prep';

/** Parses comma-separated constraints into a bounded list for Digital Twin scenarios. */
export function parseConstraintsList(constraintsText: string): string[] {
  return constraintsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** Merges baseline student skills with any newly acquired simulated gap skills. */
export function buildMergedSimulatedSkills(
  currentSkills: StudentProfile['currentSkills'],
  simulatedAddedSkills: string[],
) {
  const existing = new Set(currentSkills.map((s) => s.name.toLowerCase()));
  const additions = simulatedAddedSkills
    .filter((name) => !existing.has(name.toLowerCase()))
    .map((name) => ({ name, level: 'intermediate' as const }));
  return [...currentSkills, ...additions];
}

/** Derives a simulated StudentProfile preview for Readiness calculation without mutating state. */
export function buildSimulatedProfilePreview(
  profile: StudentProfile,
  scenario: DigitalTwinScenarioInput | null,
): StudentProfile | null {
  if (!scenario) return null;
  const trimmedCareer = scenario.targetCareer.trim() || profile.targetCareer;
  const careerChanged = trimmedCareer !== profile.targetCareer;
  const next: StudentProfile = {
    ...profile,
    weeklyHoursAvailable: scenario.weeklyHoursAvailable,
    targetCareer: trimmedCareer,
    currentSkills: scenario.currentSkills,
    requiredSkillsForTarget: careerChanged ? [] : profile.requiredSkillsForTarget,
    constraints: scenario.constraints,
  };
  if (scenario.targetCompletionDate) {
    next.targetCompletionDate = scenario.targetCompletionDate;
  } else {
    delete next.targetCompletionDate;
  }
  return next;
}

/** Detects whether editable Digital Twin inputs diverged after the last simulation run. */
export function hasScenarioDiverged(params: {
  simulatedScenario: DigitalTwinScenarioInput | null;
  weeklyHours: number;
  targetCareer: string;
  targetDate: string;
  parsedConstraints: string[];
  mergedSkills: StudentProfile['currentSkills'];
}): boolean {
  const {
    simulatedScenario,
    weeklyHours,
    targetCareer,
    targetDate,
    parsedConstraints,
    mergedSkills,
  } = params;
  if (!simulatedScenario) return false;
  const skillsKey = mergedSkills.map((s) => `${s.name}:${s.level}`).join('|');
  const scenarioSkillsKey = simulatedScenario.currentSkills
    .map((s) => `${s.name}:${s.level}`)
    .join('|');
  return (
    weeklyHours !== simulatedScenario.weeklyHoursAvailable ||
    targetCareer.trim() !== simulatedScenario.targetCareer ||
    targetDate !== (simulatedScenario.targetCompletionDate ?? '') ||
    parsedConstraints.join('|') !== simulatedScenario.constraints.join('|') ||
    skillsKey !== scenarioSkillsKey
  );
}

/** Computes Before vs. After Digital Twin schedule and readiness metrics deterministically. */
export function computeTwinComparisonSummary(params: {
  profile: StudentProfile;
  roadmap: AdaptiveRoadmap;
  projects: ProjectBlueprint[];
  simulatedRoadmap: AdaptiveRoadmap | null;
  simulatedScenario: DigitalTwinScenarioInput | null;
  weeklyHours: number;
}) {
  const { profile, roadmap, projects, simulatedRoadmap, simulatedScenario, weeklyHours } = params;
  const baselineReadiness = calculateReadiness({ profile, roadmap, projects });
  const simProfile = buildSimulatedProfilePreview(profile, simulatedScenario);
  const simulatedReadiness =
    simulatedRoadmap && simProfile
      ? calculateReadiness({ profile: simProfile, roadmap: simulatedRoadmap, projects })
      : null;

  const sumRemainingHours = (rm: AdaptiveRoadmap) =>
    rm.nodes.filter((n) => n.status !== 'completed').reduce((s, n) => s + n.estimatedHours, 0);

  const originalRemainingHours = sumRemainingHours(roadmap);
  const originalWeeks = Math.ceil(originalRemainingHours / Math.max(2, roadmap.weeklyHoursBudget));
  const simRemainingHours = simulatedRoadmap ? sumRemainingHours(simulatedRoadmap) : 0;
  const simHoursBudget = simulatedScenario?.weeklyHoursAvailable ?? weeklyHours;
  const simWeeks = simulatedRoadmap
    ? Math.ceil(simRemainingHours / Math.max(2, simHoursBudget))
    : 0;

  return {
    baselineReadiness,
    simulatedReadiness,
    originalRemainingHours,
    originalWeeks,
    simRemainingHours,
    simHoursBudget,
    simWeeks,
  };
}
