import { describe, expect, it } from 'vitest';
import {
  analyzeStudentConstraints,
  buildDeterministicStarterRoadmap,
  calculateReadiness,
  evaluateCareerFitDeterministic,
  reconcileDeterministicRoadmap,
  type AdaptiveRoadmap,
  type EngineeringBranch,
  type RoadmapNode,
  type StudentSkill,
} from '../index.js';

interface BenchmarkScenario {
  id: string;
  split: 'dev' | 'holdout';
  description: string;
  branch: EngineeringBranch;
  yearOfStudy: 1 | 2 | 3 | 4;
  weeklyHoursAvailable: number;
  horizonDays: 30 | 90;
  targetCareer: string;
  skills: StudentSkill[];
  interests: string[];
  constraints: string[];
  simulateAdaptation?: {
    trigger: 'availability_change' | 'goal_change' | 'digital_twin_commit';
    newWeeklyHours: number;
    newTargetCareer?: string;
    completedCount: number;
  };
}

function hasCycle(nodes: RoadmapNode[]): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const state = new Map<string, 0 | 1 | 2>();
  const dfs = (id: string): boolean => {
    const cur = state.get(id) ?? 0;
    if (cur === 1) return true;
    if (cur === 2) return false;
    state.set(id, 1);
    for (const dep of byId.get(id)?.dependencies ?? []) {
      if (dfs(dep)) return true;
    }
    state.set(id, 2);
    return false;
  };
  return nodes.some((n) => dfs(n.id));
}

function assertObjectiveInvariants(roadmap: AdaptiveRoadmap, sc: BenchmarkScenario): void {
  expect(roadmap.nodes.length, `${sc.id}: non-empty nodes`).toBeGreaterThanOrEqual(3);
  expect(hasCycle(roadmap.nodes), `${sc.id}: strictly acyclic DAG`).toBe(false);

  const explanation = roadmap.adaptationHistory[0]?.explanation ?? '';
  expect(explanation).toContain('OFFLINE DETERMINISTIC STARTER PLAN (Non-AI Template)');

  const indexMap = new Map(roadmap.nodes.map((n, i) => [n.id, i]));
  const nodeMap = new Map(roadmap.nodes.map((n) => [n.id, n]));
  const maxWeeks = sc.horizonDays === 30 ? 4 : 12;
  const effectiveWeekly = analyzeStudentConstraints(
    sc.weeklyHoursAvailable,
    sc.constraints,
  ).effectiveWeeklyHours;
  const weekTotals = new Map<number, number>();

  for (const node of roadmap.nodes) {
    expect(node.weekNumber).toBeGreaterThanOrEqual(1);
    expect(node.weekNumber).toBeLessThanOrEqual(maxWeeks);
    expect(node.estimatedHours).toBeGreaterThanOrEqual(1);
    expect(node.estimatedHours).toBeLessThanOrEqual(Math.min(14, effectiveWeekly));
    expect(node.dailyMissionSteps.length).toBeGreaterThan(0);
    weekTotals.set(node.weekNumber, (weekTotals.get(node.weekNumber) ?? 0) + node.estimatedHours);

    const nodeIdx = indexMap.get(node.id) ?? -1;
    for (const depId of node.dependencies) {
      const depIdx = indexMap.get(depId) ?? -1;
      const depNode = nodeMap.get(depId);
      expect(depNode, `${sc.id}: valid dependency ${depId}`).toBeDefined();
      expect(depIdx, `${sc.id}: topological order for ${node.id}->${depId}`).toBeLessThan(nodeIdx);
      expect(depNode?.weekNumber ?? 1).toBeLessThanOrEqual(node.weekNumber);
    }

    const allDepsCompleted = node.dependencies.every((d) => nodeMap.get(d)?.status === 'completed');
    if (node.status === 'locked') {
      expect(allDepsCompleted).toBe(false);
    }
  }

  for (const [week, hours] of weekTotals.entries()) {
    expect(
      hours,
      `${sc.id}: week ${String(week)} exceeds ${String(effectiveWeekly)}h/wk`,
    ).toBeLessThanOrEqual(effectiveWeekly);
  }
}

function buildScenarioSuite(): BenchmarkScenario[] {
  const branches: EngineeringBranch[] = [
    'CSE',
    'IT',
    'AI_DS',
    'ECE',
    'EEE',
    'MECH',
    'CIVIL',
    'OTHER',
  ];
  const targetsByBranch: Record<EngineeringBranch, string[]> = {
    CSE: [
      'Backend & Distributed Systems Engineer',
      'Cybersecurity & Application Security Engineer',
      'Cloud Platform & DevOps Engineer',
    ],
    IT: [
      'Full-Stack Product UI Engineer',
      'Backend & Distributed Systems Engineer',
      'Cloud Platform & DevOps Engineer',
    ],
    AI_DS: [
      'AI / Machine Learning & Data Engineer',
      'Backend & Distributed Systems Engineer',
      'Cloud Platform & DevOps Engineer',
    ],
    ECE: [
      'Embedded Systems & Edge AI Engineer',
      'Power Electronics & Control Systems Engineer',
      'Cloud Platform & DevOps Engineer',
    ],
    EEE: [
      'Power Electronics, Controls & Smart Grid Engineer',
      'Embedded Systems Engineer',
      'Robotics & Automation Engineer',
    ],
    MECH: [
      'Robotics, CAD/FEA & Mechatronics Engineer',
      'Automotive Thermal Simulation Engineer',
      'Embedded Mechatronics Engineer',
    ],
    CIVIL: [
      'Structural Analysis, BIM & Infrastructure Engineer',
      'Geotechnical & BIM Engineer',
      'Smart Infrastructure Engineer',
    ],
    OTHER: [
      'Backend & Distributed Systems Engineer',
      'Full-Stack Product UI Engineer',
      'Embedded Systems & Edge AI Engineer',
    ],
  };

  const scenarios: BenchmarkScenario[] = [];
  let counter = 1;

  // 36 Development scenarios spanning all 8 branches, years 1-4, capacities, constraints, and adaptations
  for (const branch of branches) {
    const roles = targetsByBranch[branch];
    const devVariants: Array<{
      year: 1 | 2 | 3 | 4;
      hours: number;
      horizon: 30 | 90;
      skills: StudentSkill[];
      constraints: string[];
      desc: string;
      adapt?: BenchmarkScenario['simulateAdaptation'];
    }> = [
      {
        year: 1,
        hours: 6,
        horizon: 30,
        skills: [{ name: 'C', level: 'beginner' }],
        constraints: ['Evening classes'],
        desc: '1st year minimal baseline 30-day sprint',
      },
      {
        year: 2,
        hours: 14,
        horizon: 90,
        skills: [
          { name: 'SQL', level: 'intermediate' },
          { name: 'Git', level: 'beginner' },
        ],
        constraints: ['End-semester exams in 3 weeks'],
        desc: '2nd year exam crunch with partial SQL skill overlap',
        adapt: { trigger: 'availability_change', newWeeklyHours: 8, completedCount: 1 },
      },
      {
        year: 3,
        hours: 20,
        horizon: 90,
        skills: [
          { name: 'Python', level: 'advanced' },
          { name: 'Data Structures & Algorithms', level: 'intermediate' },
        ],
        constraints: ['Internship interviews next month'],
        desc: '3rd year career switch & milestone preservation',
        adapt: {
          trigger: 'goal_change',
          newWeeklyHours: 24,
          newTargetCareer: roles[1] ?? roles[0],
          completedCount: 2,
        },
      },
      {
        year: 4,
        hours: 10,
        horizon: 30,
        skills: [{ name: 'System Design', level: 'beginner' }],
        constraints: ['Semester project', 'Final viva exams'],
        desc: '4th year conflicting capstone & exam load',
        adapt: { trigger: 'digital_twin_commit', newWeeklyHours: 16, completedCount: 1 },
      },
    ];

    devVariants.forEach((v, idx) => {
      scenarios.push({
        id: `DEV-${String(counter++).padStart(2, '0')}-${branch}`,
        split: 'dev',
        description: `${branch}: ${v.desc}`,
        branch,
        yearOfStudy: v.year,
        weeklyHoursAvailable: v.hours,
        horizonDays: v.horizon,
        targetCareer:
          roles[idx % roles.length] ?? roles[0] ?? 'Backend & Distributed Systems Engineer',
        skills: v.skills,
        interests: [roles[0] ?? 'Engineering'],
        constraints: v.constraints,
        ...(v.adapt ? { simulateAdaptation: v.adapt } : {}),
      });
    });
  }

  // Add 4 extra challenging dev scenarios (minimal budget 2h/wk, high budget 45h/wk, zero match, advanced mastery)
  scenarios.push(
    {
      id: `DEV-${String(counter++).padStart(2, '0')}-EXTREME-LOW-BUDGET`,
      split: 'dev',
      description: 'Extreme conflicting constraint: 2h/wk + exam mode',
      branch: 'MECH',
      yearOfStudy: 2,
      weeklyHoursAvailable: 2,
      horizonDays: 30,
      targetCareer: 'Robotics, CAD/FEA & Mechatronics Engineer',
      skills: [{ name: 'AutoCAD', level: 'beginner' }],
      interests: ['Robotics'],
      constraints: ['End-semester exams', 'Hostel commute'],
    },
    {
      id: `DEV-${String(counter++).padStart(2, '0')}-HIGH-CAPACITY`,
      split: 'dev',
      description: 'Vacation bootcamp high capacity 45h/wk',
      branch: 'CSE',
      yearOfStudy: 3,
      weeklyHoursAvailable: 45,
      horizonDays: 90,
      targetCareer: 'Backend & Distributed Systems Engineer',
      skills: [
        { name: 'Data Structures & Algorithms', level: 'advanced' },
        { name: 'SQL & Database Design', level: 'advanced' },
        { name: 'REST APIs & Authentication', level: 'intermediate' },
      ],
      interests: ['Distributed Systems'],
      constraints: [],
      simulateAdaptation: {
        trigger: 'availability_change',
        newWeeklyHours: 12,
        completedCount: 3,
      },
    },
    {
      id: `DEV-${String(counter++).padStart(2, '0')}-SWITCH-CROSS-DOMAIN`,
      split: 'dev',
      description: 'Cross-domain switch from CIVIL to Cloud Platform Engineering',
      branch: 'CIVIL',
      yearOfStudy: 4,
      weeklyHoursAvailable: 15,
      horizonDays: 90,
      targetCareer: 'Cloud Platform & DevOps Engineer',
      skills: [
        { name: 'AutoCAD', level: 'intermediate' },
        { name: 'Linux', level: 'beginner' },
      ],
      interests: ['Cloud Infrastructure'],
      constraints: ['Thesis submission'],
      simulateAdaptation: {
        trigger: 'goal_change',
        newWeeklyHours: 18,
        newTargetCareer: 'Cybersecurity & Application Security Engineer',
        completedCount: 2,
      },
    },
    {
      id: `DEV-${String(counter++).padStart(2, '0')}-EEE-MICROCONTROLLERS`,
      split: 'dev',
      description: 'EEE embedded + smart grid transition with increased weekly time',
      branch: 'EEE',
      yearOfStudy: 3,
      weeklyHoursAvailable: 12,
      horizonDays: 30,
      targetCareer: 'Power Electronics, Controls & Smart Grid Engineer',
      skills: [{ name: 'Embedded C', level: 'intermediate' }],
      interests: ['Power Electronics', 'EV'],
      constraints: ['Evening lab work'],
      simulateAdaptation: {
        trigger: 'availability_change',
        newWeeklyHours: 22,
        completedCount: 1,
      },
    },
  );

  // 18 Unseen Holdout Scenarios testing generalization across edge profiles without overfitting
  const holdoutTemplates: Array<Omit<BenchmarkScenario, 'id' | 'split'>> = [
    {
      description: 'Holdout H01: CSE Y2 low-hour exam prep for Security',
      branch: 'CSE',
      yearOfStudy: 2,
      weeklyHoursAvailable: 5,
      horizonDays: 30,
      targetCareer: 'Cybersecurity & Application Security Engineer',
      skills: [{ name: 'Linux', level: 'beginner' }],
      interests: ['AppSec'],
      constraints: ['Midsem exams'],
    },
    {
      description: 'Holdout H02: AI_DS Y3 LLM infrastructure track with partial Python match',
      branch: 'AI_DS',
      yearOfStudy: 3,
      weeklyHoursAvailable: 18,
      horizonDays: 90,
      targetCareer: 'AI / Machine Learning & Data Engineer',
      skills: [
        { name: 'Python', level: 'intermediate' },
        { name: 'SQL', level: 'beginner' },
      ],
      interests: ['LLM'],
      constraints: ['Evening coursework'],
      simulateAdaptation: { trigger: 'availability_change', newWeeklyHours: 9, completedCount: 2 },
    },
    {
      description: 'Holdout H03: ECE Y1 firmware beginner',
      branch: 'ECE',
      yearOfStudy: 1,
      weeklyHoursAvailable: 8,
      horizonDays: 90,
      targetCareer: 'Embedded Systems & Edge AI Engineer',
      skills: [{ name: 'C', level: 'beginner' }],
      interests: ['IoT'],
      constraints: [],
    },
    {
      description: 'Holdout H04: MECH Y3 SolidWorks to Robotics switch',
      branch: 'MECH',
      yearOfStudy: 3,
      weeklyHoursAvailable: 14,
      horizonDays: 90,
      targetCareer: 'Robotics, CAD/FEA & Mechatronics Engineer',
      skills: [{ name: 'SolidWorks', level: 'intermediate' }],
      interests: ['Robotics'],
      constraints: ['Workshop labs'],
      simulateAdaptation: {
        trigger: 'goal_change',
        newWeeklyHours: 16,
        newTargetCareer: 'Embedded Systems & Edge AI Engineer',
        completedCount: 1,
      },
    },
    {
      description: 'Holdout H05: CIVIL Y4 BIM Structural sprint',
      branch: 'CIVIL',
      yearOfStudy: 4,
      weeklyHoursAvailable: 12,
      horizonDays: 30,
      targetCareer: 'Structural Analysis, BIM & Infrastructure Engineer',
      skills: [
        { name: 'AutoCAD', level: 'intermediate' },
        { name: 'ETABS', level: 'beginner' },
      ],
      interests: ['Structural'],
      constraints: ['Final year project'],
    },
    {
      description: 'Holdout H06: IT Y4 Frontend WCAG specialist',
      branch: 'IT',
      yearOfStudy: 4,
      weeklyHoursAvailable: 20,
      horizonDays: 30,
      targetCareer: 'Frontend & Product UI Engineer',
      skills: [
        { name: 'React', level: 'intermediate' },
        { name: 'TypeScript', level: 'intermediate' },
      ],
      interests: ['Accessibility', 'UI'],
      constraints: [],
      simulateAdaptation: { trigger: 'digital_twin_commit', newWeeklyHours: 12, completedCount: 2 },
    },
    {
      description: 'Holdout H07: EEE Y2 EV Motor Controls with tight budget',
      branch: 'EEE',
      yearOfStudy: 2,
      weeklyHoursAvailable: 4,
      horizonDays: 90,
      targetCareer: 'Power Electronics, Controls & Smart Grid Engineer',
      skills: [{ name: 'MATLAB', level: 'beginner' }],
      interests: ['EV'],
      constraints: ['Part-time tutoring', 'Semester exams'],
    },
    {
      description: 'Holdout H08: OTHER Y3 interdisciplinary Backend track',
      branch: 'OTHER',
      yearOfStudy: 3,
      weeklyHoursAvailable: 16,
      horizonDays: 90,
      targetCareer: 'Backend & Distributed Systems Engineer',
      skills: [{ name: 'Docker', level: 'beginner' }],
      interests: ['APIs'],
      constraints: ['Internship commute'],
    },
    {
      description: 'Holdout H09: CSE Y4 SRE increased availability',
      branch: 'CSE',
      yearOfStudy: 4,
      weeklyHoursAvailable: 10,
      horizonDays: 30,
      targetCareer: 'Cloud Platform & DevOps Engineer',
      skills: [
        { name: 'Docker', level: 'intermediate' },
        { name: 'CI/CD', level: 'beginner' },
      ],
      interests: ['DevOps'],
      constraints: [],
      simulateAdaptation: { trigger: 'availability_change', newWeeklyHours: 28, completedCount: 1 },
    },
    {
      description: 'Holdout H10: AI_DS Y1 Python starter',
      branch: 'AI_DS',
      yearOfStudy: 1,
      weeklyHoursAvailable: 7,
      horizonDays: 30,
      targetCareer: 'Data Science & ML Engineer',
      skills: [{ name: 'R', level: 'beginner' }],
      interests: ['Data Science'],
      constraints: ['1st year foundational exams'],
    },
    {
      description: 'Holdout H11: ECE Y4 VLSI + Embedded C switch to Backend',
      branch: 'ECE',
      yearOfStudy: 4,
      weeklyHoursAvailable: 15,
      horizonDays: 90,
      targetCareer: 'Embedded Systems & Edge AI Engineer',
      skills: [{ name: 'C / Embedded C', level: 'advanced' }],
      interests: ['Edge AI'],
      constraints: [],
      simulateAdaptation: {
        trigger: 'goal_change',
        newWeeklyHours: 15,
        newTargetCareer: 'Backend & Distributed Systems Engineer',
        completedCount: 2,
      },
    },
    {
      description: 'Holdout H12: IT Y2 Minimal single skill profile',
      branch: 'IT',
      yearOfStudy: 2,
      weeklyHoursAvailable: 9,
      horizonDays: 90,
      targetCareer: 'Software Development Engineer',
      skills: [{ name: 'Java', level: 'beginner' }],
      interests: ['Software'],
      constraints: ['College schedule'],
    },
    {
      description: 'Holdout H13: MECH Y4 Thermal FEA under exam pressure',
      branch: 'MECH',
      yearOfStudy: 4,
      weeklyHoursAvailable: 12,
      horizonDays: 30,
      targetCareer: 'Thermal FEA & CAD Engineer',
      skills: [{ name: 'ANSYS', level: 'beginner' }],
      interests: ['Thermal'],
      constraints: ['Endsem viva'],
    },
    {
      description: 'Holdout H14: CIVIL Y2 minimal hours BIM foundation',
      branch: 'CIVIL',
      yearOfStudy: 2,
      weeklyHoursAvailable: 3,
      horizonDays: 30,
      targetCareer: 'BIM Infrastructure Engineer',
      skills: [{ name: 'Revit', level: 'beginner' }],
      interests: ['BIM'],
      constraints: ['Long commute'],
    },
    {
      description: 'Holdout H15: EEE Y3 Control systems + PCB intermediate',
      branch: 'EEE',
      yearOfStudy: 3,
      weeklyHoursAvailable: 18,
      horizonDays: 90,
      targetCareer: 'Power Electronics, Controls & Smart Grid Engineer',
      skills: [
        { name: 'PCB', level: 'intermediate' },
        { name: 'Control Systems', level: 'intermediate' },
      ],
      interests: ['Smart Grid'],
      constraints: [],
    },
    {
      description: 'Holdout H16: CSE Y3 Cybersecurity all prerequisites completed simulation',
      branch: 'CSE',
      yearOfStudy: 3,
      weeklyHoursAvailable: 14,
      horizonDays: 30,
      targetCareer: 'Cybersecurity & Application Security Engineer',
      skills: [{ name: 'OWASP', level: 'intermediate' }],
      interests: ['Security'],
      constraints: ['CTF prep'],
      simulateAdaptation: { trigger: 'availability_change', newWeeklyHours: 7, completedCount: 4 },
    },
    {
      description: 'Holdout H17: AI_DS Y4 high intensity model serving',
      branch: 'AI_DS',
      yearOfStudy: 4,
      weeklyHoursAvailable: 35,
      horizonDays: 30,
      targetCareer: 'LLM & ML Engineer',
      skills: [
        { name: 'Python & NumPy/Pandas', level: 'advanced' },
        { name: 'APIs', level: 'intermediate' },
      ],
      interests: ['GenAI'],
      constraints: [],
    },
    {
      description: 'Holdout H18: OTHER Y2 maximum study budget 60h/wk capstone focus',
      branch: 'OTHER',
      yearOfStudy: 2,
      weeklyHoursAvailable: 60,
      horizonDays: 90,
      targetCareer: 'Full-Stack Product UI Engineer',
      skills: [{ name: 'CSS', level: 'beginner' }],
      interests: ['Product'],
      constraints: [],
    },
  ];

  holdoutTemplates.forEach((t, idx) => {
    scenarios.push({
      ...t,
      id: `HOLDOUT-${String(idx + 1).padStart(2, '0')}-${t.branch}`,
      split: 'holdout',
    });
  });

  return scenarios;
}

const ALL_SCENARIOS = buildScenarioSuite();

describe('NEXUS Original Scenario Evaluation Benchmark (36 Dev + 18 Holdout = 54 Scenarios)', () => {
  it('verifies benchmark dataset cardinality (54 distinct scenarios across all 8 branches)', () => {
    const devCount = ALL_SCENARIOS.filter((s) => s.split === 'dev').length;
    const holdoutCount = ALL_SCENARIOS.filter((s) => s.split === 'holdout').length;
    const branches = new Set(ALL_SCENARIOS.map((s) => s.branch));
    expect(devCount).toBe(36);
    expect(holdoutCount).toBe(18);
    expect(ALL_SCENARIOS.length).toBe(54);
    expect(branches.size).toBe(8);
  });

  it.each(ALL_SCENARIOS)(
    '$id ($split): satisfies deterministic fit, constraint scaling, DAG invariants, adaptation, and readiness math',
    (sc) => {
      const profileBase = {
        branch: sc.branch,
        targetCareer: sc.targetCareer,
        currentSkills: sc.skills,
        interests: sc.interests,
        weeklyHoursAvailable: sc.weeklyHoursAvailable,
        constraints: sc.constraints,
        requiredSkillsForTarget: [] as StudentSkill[],
        aptitudeProfile: {
          systemsThinking: 4,
          analyticalModeling: 3,
          productDesign: 3,
          infrastructureSecurity: 3,
          preferredWorkStyle: 'builder' as const,
        },
      };

      // 1. Constraint scaling consistency & reproducibility
      const cA = analyzeStudentConstraints(sc.weeklyHoursAvailable, sc.constraints);
      const cB = analyzeStudentConstraints(sc.weeklyHoursAvailable, sc.constraints);
      expect(cA).toEqual(cB);
      if (cA.examMode && sc.weeklyHoursAvailable >= 4) {
        expect(cA.effectiveWeeklyHours).toBeLessThan(sc.weeklyHoursAvailable);
      }

      // 2. Deterministic career fit consistency & branch alignment
      const fitA = evaluateCareerFitDeterministic(profileBase);
      const fitB = evaluateCareerFitDeterministic(profileBase);
      expect(fitA).toEqual(fitB);
      expect(fitA.careerRecommendations).toHaveLength(3);
      for (const rec of fitA.careerRecommendations) {
        expect(rec.fitScore).toBeGreaterThanOrEqual(25);
        expect(rec.fitScore).toBeLessThanOrEqual(98);
      }

      // 3. Deterministic offline starter roadmap invariants
      const starterA = buildDeterministicStarterRoadmap(profileBase, sc.horizonDays);
      const starterB = buildDeterministicStarterRoadmap(profileBase, sc.horizonDays);
      expect(starterA.nodes).toEqual(starterB.nodes);
      assertObjectiveInvariants(starterA, sc);

      // 4. Readiness math baseline: zero checked mission steps -> strictly 0 consistency score
      const readiness = calculateReadiness({
        profile: profileBase,
        roadmap: starterA,
        projects: [],
      });
      expect(readiness.isPlanningEstimate).toBe(true);
      expect(readiness.overallScore).toBeGreaterThanOrEqual(0);
      expect(readiness.overallScore).toBeLessThanOrEqual(100);
      expect(readiness.components.weeklyConsistency.score).toBe(0);
      expect(readiness.nextBestStep.nodeId).toBe(starterA.nodes[0]?.id);

      // 5. Completed-work preservation under Digital Twin reconciliation when configured
      if (sc.simulateAdaptation) {
        const doneCount = Math.min(sc.simulateAdaptation.completedCount, starterA.nodes.length);
        const progressed: AdaptiveRoadmap = {
          ...starterA,
          nodes: starterA.nodes.map((node, i) =>
            i < doneCount
              ? {
                  ...node,
                  status: 'completed' as const,
                  completedAt: '2026-12-03T10:00:00.000Z',
                  dailyMissionSteps: node.dailyMissionSteps.map((s) => ({ ...s, done: true })),
                }
              : node,
          ),
        };

        const adapted = reconcileDeterministicRoadmap({
          existingRoadmap: progressed,
          profile: { ...profileBase, weeklyHoursAvailable: sc.simulateAdaptation.newWeeklyHours },
          newWeeklyHours: sc.simulateAdaptation.newWeeklyHours,
          ...(sc.simulateAdaptation.newTargetCareer
            ? { newTargetCareer: sc.simulateAdaptation.newTargetCareer }
            : {}),
          trigger: sc.simulateAdaptation.trigger,
        });

        expect(hasCycle(adapted.nodes)).toBe(false);
        const preservedIds = adapted.nodes.filter((n) => n.status === 'completed').map((n) => n.id);
        for (let i = 0; i < doneCount; i++) {
          const expectedId = progressed.nodes[i]?.id;
          expect(preservedIds).toContain(expectedId);
        }

        const afterReadiness = calculateReadiness({
          profile: {
            ...profileBase,
            weeklyHoursAvailable: sc.simulateAdaptation.newWeeklyHours,
            ...(sc.simulateAdaptation.newTargetCareer
              ? { targetCareer: sc.simulateAdaptation.newTargetCareer }
              : {}),
          },
          roadmap: adapted,
          projects: [],
        });
        expect(afterReadiness.components.milestoneProgress.score).toBeGreaterThan(0);
        expect(afterReadiness.components.weeklyConsistency.score).toBeGreaterThan(0);
      }
    },
  );

  it('ENGINE-01: honors 2h/wk budgets without overloading weeks and splits oversized nodes cleanly', () => {
    const tightProfile = {
      branch: 'CSE' as const,
      targetCareer: 'Backend & Distributed Systems Engineer',
      currentSkills: [],
      interests: ['Backend'],
      weeklyHoursAvailable: 2,
      constraints: ['Endsem exams'],
    };
    const starter30 = buildDeterministicStarterRoadmap(tightProfile, 30);
    const starterWeekLoads = new Map<number, number>();
    for (const node of starter30.nodes) {
      expect(node.estimatedHours).toBeLessThanOrEqual(2);
      starterWeekLoads.set(
        node.weekNumber,
        (starterWeekLoads.get(node.weekNumber) ?? 0) + node.estimatedHours,
      );
    }
    for (const total of starterWeekLoads.values()) {
      expect(total).toBeLessThanOrEqual(2);
    }

    // Adapting a 10h unfinished node down to 2h/wk splits & schedules within <= 2h/wk
    const roomy = buildDeterministicStarterRoadmap(
      { ...tightProfile, weeklyHoursAvailable: 14, constraints: [] },
      30,
    );
    const oversized: AdaptiveRoadmap = {
      ...roomy,
      nodes: [
        {
          id: 'big-node',
          title: 'Distributed Consensus Implementation',
          description: 'Build Raft log replication.',
          horizon: '30_day',
          weekNumber: 1,
          category: 'project',
          skillsTargeted: ['Distributed Systems'],
          estimatedHours: 10,
          dependencies: [],
          status: 'available',
          dailyMissionSteps: [{ id: 's1', label: 'Implement election', done: false }],
        },
      ],
    };
    const adaptedDown = reconcileDeterministicRoadmap({
      existingRoadmap: oversized,
      profile: { ...tightProfile, constraints: [] },
      newWeeklyHours: 2,
      trigger: 'availability_change',
    });
    const adaptedLoads = new Map<number, number>();
    for (const n of adaptedDown.nodes) {
      expect(n.estimatedHours).toBeLessThanOrEqual(2);
      adaptedLoads.set(n.weekNumber, (adaptedLoads.get(n.weekNumber) ?? 0) + n.estimatedHours);
    }
    for (const total of adaptedLoads.values()) {
      expect(total).toBeLessThanOrEqual(2);
    }
    expect(adaptedDown.adaptationHistory.at(-1)?.explanation).toContain('Schedule extended');
  });

  it('ENGINE-02 & ENGINE-03: adds 0 spurious tasks when target/skills need none and clears targetDate cleanly', () => {
    const masteredProfile = {
      branch: 'CSE' as const,
      targetCareer: 'Backend & Distributed Systems Engineer',
      currentSkills: [
        { name: 'SQL & Database Design', level: 'advanced' as const },
        { name: 'REST APIs & Node.js/Java', level: 'advanced' as const },
        { name: 'Docker & Cloud Deployment', level: 'advanced' as const },
        { name: 'Data Structures & Algorithms', level: 'advanced' as const },
        { name: 'System Design & Caching', level: 'advanced' as const },
      ],
      requiredSkillsForTarget: [],
      interests: ['Backend'],
      weeklyHoursAvailable: 14,
      constraints: [],
      targetCompletionDate: '2027-06-01',
    };
    const base = buildDeterministicStarterRoadmap(masteredProfile, 90);
    const allCompleted: AdaptiveRoadmap = {
      ...base,
      nodes: base.nodes.map((n) => ({
        ...n,
        status: 'completed' as const,
        completedAt: '2026-12-03T10:00:00.000Z',
        dailyMissionSteps: n.dailyMissionSteps.map((s) => ({ ...s, done: true })),
      })),
    };

    // Unchanged target + hours adjustment adds 0 new tasks and preserves cleared targetCompletionDate
    const clearedDateProfile = { ...masteredProfile };
    delete (clearedDateProfile as { targetCompletionDate?: string }).targetCompletionDate;
    const hoursAdjusted = reconcileDeterministicRoadmap({
      existingRoadmap: allCompleted,
      profile: clearedDateProfile,
      newWeeklyHours: 10,
      trigger: 'availability_change',
    });
    expect(hoursAdjusted.nodes).toHaveLength(allCompleted.nodes.length);
    expect(hoursAdjusted.adaptationHistory.at(-1)?.addedNodeTitles).toEqual([]);
    expect('targetCompletionDate' in hoursAdjusted).toBe(false);

    // Career switch when target role skills are all satisfied still adds 0 redundant bridge nodes
    const careerSwitchedMastered = reconcileDeterministicRoadmap({
      existingRoadmap: allCompleted,
      profile: {
        ...masteredProfile,
        currentSkills: [
          ...masteredProfile.currentSkills,
          { name: 'Network Security & TLS/HTTP', level: 'advanced' as const },
          { name: 'OWASP AppSec & Threat Modeling', level: 'advanced' as const },
          { name: 'Linux Systems & IAM Auditing', level: 'advanced' as const },
          { name: 'Python / Bash Security Automation', level: 'advanced' as const },
          { name: 'Secure Coding & Cryptography', level: 'advanced' as const },
        ],
      },
      newWeeklyHours: 12,
      newTargetCareer: 'Cybersecurity & Application Security Engineer',
      trigger: 'goal_change',
    });
    expect(careerSwitchedMastered.adaptationHistory.at(-1)?.addedNodeTitles).toEqual([]);
  });

  it('ENGINE-04: classifies beginner/partial overlaps as proficiency gaps in fit recommendations', () => {
    const partialProfile = {
      branch: 'CSE' as const,
      currentSkills: [
        { name: 'SQL', level: 'beginner' as const },
        { name: 'REST APIs & Authentication', level: 'advanced' as const },
      ],
      interests: ['Backend Systems'],
      targetCareer: 'Backend & Distributed Systems Engineer',
      weeklyHoursAvailable: 12,
    };
    const res = evaluateCareerFitDeterministic(partialProfile);
    const backendRec = res.careerRecommendations.find(
      (r) => r.role === 'Backend & Distributed Systems Engineer',
    );
    expect(backendRec).toBeDefined();
    expect(backendRec?.strengthsMatched).toContain('REST APIs & Authentication (advanced)');
    expect(backendRec?.strengthsMatched.some((s) => /SQL/i.test(s))).toBe(false);
    expect(backendRec?.missingCoreSkills.some((m) => /SQL & Database Design/i.test(m))).toBe(true);
  });
});
