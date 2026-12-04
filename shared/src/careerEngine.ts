import { normalizeAndValidateRoadmapGraph } from './roadmapGraph.js';
import type {
  AdaptationRecord,
  AdaptiveRoadmap,
  AptitudeProfile,
  CareerRecommendation,
  EngineeringBranch,
  RoadmapNode,
  SkillLevel,
  StudentProfile,
  StudentSkill,
} from './schemas.js';

export type SkillMatchType = 'exact' | 'partial' | 'none';

export interface SkillMatchResult {
  score: number;
  matchType: SkillMatchType;
  matchedFrom?: string;
}

export interface CareerTrackTemplate {
  id: string;
  role: string;
  branches: EngineeringBranch[];
  pattern: RegExp;
  aptitudeFocus: keyof Pick<
    AptitudeProfile,
    'systemsThinking' | 'analyticalModeling' | 'productDesign' | 'infrastructureSecurity'
  >;
  preferredStyle: AptitudeProfile['preferredWorkStyle'];
  requiredSkills: StudentSkill[];
}

export interface ConstraintAnalysis {
  examMode: boolean;
  partTimeMode: boolean;
  effectiveWeeklyHours: number;
  maxNodeHours: number;
  constraintNotes: string[];
}

export const SKILL_LEVEL_VALUE: Record<SkillLevel, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};

const STOP_WORDS = new Set(['and', 'or', 'the', 'for', 'with', 'core', 'fundamentals', 'design']);

const DEFAULT_TRACK: CareerTrackTemplate = {
  id: 'backend',
  role: 'Backend & Distributed Systems Engineer',
  branches: ['CSE', 'IT', 'OTHER'],
  pattern:
    /\b(backend|back-end|distributed|api|microservice|server|software engineer|sde|full[- ]?stack)\b/i,
  aptitudeFocus: 'systemsThinking',
  preferredStyle: 'architect',
  requiredSkills: [
    { name: 'Data Structures & Algorithms', level: 'intermediate' },
    { name: 'TypeScript / Node.js or Java / Go', level: 'intermediate' },
    { name: 'SQL & Database Design', level: 'intermediate' },
    { name: 'REST APIs & Authentication', level: 'intermediate' },
    { name: 'System Design & Caching', level: 'beginner' },
    { name: 'Docker & Cloud Deployment', level: 'beginner' },
  ],
};

export const CAREER_TRACK_CATALOG: readonly CareerTrackTemplate[] = [
  DEFAULT_TRACK,
  {
    id: 'ai',
    role: 'AI / Machine Learning & Data Engineer',
    branches: ['AI_DS', 'CSE', 'IT'],
    pattern:
      /\b(ai|ml|machine learning|deep learning|data science|data engineer|nlp|llm|gen ?ai)\b/i,
    aptitudeFocus: 'analyticalModeling',
    preferredStyle: 'researcher',
    requiredSkills: [
      { name: 'Python & NumPy/Pandas', level: 'intermediate' },
      { name: 'Machine Learning Fundamentals', level: 'intermediate' },
      { name: 'LLM & Prompt Engineering', level: 'intermediate' },
      { name: 'Data Structures & Algorithms', level: 'intermediate' },
      { name: 'APIs & Model Serving', level: 'beginner' },
    ],
  },
  {
    id: 'frontend',
    role: 'Frontend & Product UI Engineer',
    branches: ['CSE', 'IT', 'OTHER'],
    pattern: /\b(front|frontend|front-end|ui|ux|react|web design)\b/i,
    aptitudeFocus: 'productDesign',
    preferredStyle: 'builder',
    requiredSkills: [
      { name: 'TypeScript & Modern JavaScript', level: 'intermediate' },
      { name: 'React & State Architecture', level: 'intermediate' },
      { name: 'Accessibility (WCAG) & CSS', level: 'intermediate' },
      { name: 'Testing (Unit & E2E)', level: 'beginner' },
      { name: 'Data Structures & Algorithms', level: 'intermediate' },
    ],
  },
  {
    id: 'cloud',
    role: 'Cloud Platform & DevOps Engineer',
    branches: ['CSE', 'IT', 'ECE'],
    pattern: /\b(cloud|devops|sre|platform|kubernetes|docker|infrastructure|terraform)\b/i,
    aptitudeFocus: 'infrastructureSecurity',
    preferredStyle: 'operator',
    requiredSkills: [
      { name: 'Linux & Shell Scripting', level: 'intermediate' },
      { name: 'Docker & Container Orchestration', level: 'intermediate' },
      { name: 'CI/CD Pipelines & Git', level: 'intermediate' },
      { name: 'Networking & Cloud Architecture', level: 'intermediate' },
      { name: 'Observability & Reliability', level: 'beginner' },
    ],
  },
  {
    id: 'security',
    role: 'Cybersecurity & Application Security Engineer',
    branches: ['CSE', 'IT', 'ECE'],
    pattern: /\b(security|cybersecurity|infosec|appsec|soc|penetration|zero[- ]?trust)\b/i,
    aptitudeFocus: 'infrastructureSecurity',
    preferredStyle: 'operator',
    requiredSkills: [
      { name: 'Network Security & TLS/HTTP', level: 'intermediate' },
      { name: 'OWASP AppSec & Threat Modeling', level: 'intermediate' },
      { name: 'Linux Systems & IAM Auditing', level: 'intermediate' },
      { name: 'Python / Bash Security Automation', level: 'beginner' },
      { name: 'Secure Coding & Cryptography', level: 'beginner' },
    ],
  },
  {
    id: 'embedded',
    role: 'Embedded Systems & Edge AI Engineer',
    branches: ['ECE', 'EEE'],
    pattern: /\b(embed|embedded|vlsi|iot|ece|firmware|rtos|fpga|microcontroller)\b/i,
    aptitudeFocus: 'systemsThinking',
    preferredStyle: 'builder',
    requiredSkills: [
      { name: 'C / Embedded C', level: 'intermediate' },
      { name: 'Computer Architecture & RTOS', level: 'intermediate' },
      { name: 'Communication Protocols (I2C/SPI/UART)', level: 'intermediate' },
      { name: 'Digital Electronics & Debugging', level: 'beginner' },
    ],
  },
  {
    id: 'eee',
    role: 'Power Electronics, Controls & Smart Grid Engineer',
    branches: ['EEE', 'ECE'],
    pattern: /\b(power|smart grid|eee|electrical|ev|motor|control systems|plc|pcb)\b/i,
    aptitudeFocus: 'analyticalModeling',
    preferredStyle: 'architect',
    requiredSkills: [
      { name: 'Power Electronics & Converter Design', level: 'intermediate' },
      { name: 'Control Systems & MATLAB/Simulink', level: 'intermediate' },
      { name: 'Embedded C & Microcontroller Interfacing', level: 'intermediate' },
      { name: 'PCB Schematic & Safety Testing', level: 'beginner' },
    ],
  },
  {
    id: 'mech',
    role: 'Robotics, CAD/FEA & Mechatronics Engineer',
    branches: ['MECH', 'EEE'],
    pattern:
      /\b(mech|mechanical|cad|fea|ansys|solidworks|robotics|automotive|thermal|mechatronics)\b/i,
    aptitudeFocus: 'productDesign',
    preferredStyle: 'builder',
    requiredSkills: [
      { name: 'CAD Modeling (SolidWorks / Fusion 360)', level: 'intermediate' },
      { name: 'FEA & Thermal Simulation Basics', level: 'intermediate' },
      { name: 'Thermodynamics & Mechanics of Materials', level: 'intermediate' },
      { name: 'Python / ROS Mechatronics Automation', level: 'beginner' },
    ],
  },
  {
    id: 'civil',
    role: 'Structural Analysis, BIM & Infrastructure Engineer',
    branches: ['CIVIL'],
    pattern: /\b(civil|structural|bim|revit|autocad|staad|etabs|construction|geotech|hydro)\b/i,
    aptitudeFocus: 'systemsThinking',
    preferredStyle: 'architect',
    requiredSkills: [
      { name: 'Structural Analysis & Design Codes', level: 'intermediate' },
      { name: 'AutoCAD / Revit BIM Modeling', level: 'intermediate' },
      { name: 'ETABS / STAAD.Pro Structural Simulation', level: 'intermediate' },
      { name: 'Geotechnical & Project Estimation', level: 'beginner' },
    ],
  },
];

export function tokenizeSkill(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9+#]+/)
    .filter(
      (token) => (token.length >= 2 || token === 'c' || token === 'r') && !STOP_WORDS.has(token),
    );
}

function resolveBranchFallbackTrack(branch?: EngineeringBranch): CareerTrackTemplate {
  if (!branch) return DEFAULT_TRACK;
  return CAREER_TRACK_CATALOG.find((t) => t.branches.includes(branch)) ?? DEFAULT_TRACK;
}

/**
 * Evaluates domain specificity so specialized branch tracks (e.g., "Embedded Systems & Edge AI")
 * take precedence over broader keyword matches like standalone "AI".
 */
const TRACK_MATCH_PRIORITY = [
  'embedded',
  'eee',
  'mech',
  'civil',
  'security',
  'cloud',
  'frontend',
  'ai',
  'backend',
] as const;

/**
 * Selects required baseline skills for a target career using keyword specificity first,
 * then the student's academic branch, and finally general software backend defaults.
 */
export function inferRequiredSkills(
  targetCareer: string,
  explicitSkills?: StudentSkill[],
  branch?: EngineeringBranch,
): StudentSkill[] {
  if (explicitSkills && explicitSkills.length > 0) {
    return explicitSkills;
  }
  for (const trackId of TRACK_MATCH_PRIORITY) {
    const candidate = CAREER_TRACK_CATALOG.find((t) => t.id === trackId);
    if (candidate?.pattern.test(targetCareer)) {
      return candidate.requiredSkills;
    }
  }
  return resolveBranchFallbackTrack(branch).requiredSkills;
}

function evaluateSingleSkillCandidate(
  candidate: StudentSkill,
  normReq: string,
  reqTokens: string[],
): SkillMatchResult | null {
  const normCandidate = candidate.name.toLowerCase().trim();
  const levelPoints = SKILL_LEVEL_VALUE[candidate.level];
  const sourceLabel = `${candidate.name} (${candidate.level})`;

  if (normCandidate === normReq) {
    return { score: levelPoints, matchType: 'exact', matchedFrom: sourceLabel };
  }
  if (reqTokens.length === 0) return null;

  const candidateTokens = new Set(tokenizeSkill(normCandidate));
  const matchedCount = reqTokens.filter((token) => candidateTokens.has(token)).length;
  if (matchedCount === 0) return null;

  if (matchedCount === reqTokens.length) {
    return { score: levelPoints, matchType: 'exact', matchedFrom: sourceLabel };
  }
  const partialScore = Math.min(
    levelPoints,
    Number(((levelPoints * matchedCount) / reqTokens.length).toFixed(2)),
  );
  return { score: partialScore, matchType: 'partial', matchedFrom: sourceLabel };
}

/**
 * Evaluates student proficiency against a target skill name while distinguishing
 * confirmed full-token proficiency from fractional keyword overlap.
 */
export function matchSkillEvidence(
  studentSkills: StudentSkill[],
  requiredName: string,
): SkillMatchResult {
  const normReq = requiredName.toLowerCase().trim();
  const reqTokens = tokenizeSkill(normReq);
  let best: SkillMatchResult = { score: 0, matchType: 'none' };

  for (const skill of studentSkills) {
    const next = evaluateSingleSkillCandidate(skill, normReq, reqTokens);
    if (!next) continue;
    const isStronger =
      next.score > best.score || (next.score === best.score && next.matchType === 'exact');
    if (isStronger) best = next;
  }
  return best;
}

/**
 * Interprets student academic/time constraints into concrete weekly hour ceilings
 * and per-milestone effort caps without overwriting stored user inputs.
 */
export function analyzeStudentConstraints(
  weeklyHoursAvailable: number,
  constraints: string[],
): ConstraintAnalysis {
  const joined = constraints.join(' ');
  const examMode = /\b(exam|midsem|endsem|finals|semester|viva)\b/i.test(joined);
  const partTimeMode = /\b(internship|part[- ]?time|evening|job|commute|lab)\b/i.test(joined);

  let effectiveWeeklyHours = Math.max(2, Math.min(60, weeklyHoursAvailable));
  const constraintNotes: string[] = [];

  if (examMode) {
    effectiveWeeklyHours = Math.max(2, Math.round(effectiveWeeklyHours * 0.75));
    constraintNotes.push(
      'Exam constraint active: scaled weekly study pacing to 75% to protect GPA.',
    );
  }
  if (partTimeMode) {
    constraintNotes.push(
      'Busy schedule constraint: split deliverables into smaller focused sessions.',
    );
  }

  const maxNodeHours = examMode
    ? Math.min(8, effectiveWeeklyHours)
    : Math.min(14, effectiveWeeklyHours);
  return { examMode, partTimeMode, effectiveWeeklyHours, maxNodeHours, constraintNotes };
}

function evaluateTrackSkillGap(
  req: StudentSkill,
  studentSkills: StudentSkill[],
): {
  attainment: number;
  gapWeight: number;
  matchedLabel?: string;
  missingLabel?: string;
} {
  const evidence = matchSkillEvidence(studentSkills, req.name);
  const requiredPts = SKILL_LEVEL_VALUE[req.level];
  const attainment = Math.min(1, evidence.score / requiredPts);
  const gapWeight = Math.max(0, 1 - attainment);

  if (evidence.matchType === 'exact' && evidence.score >= requiredPts && evidence.matchedFrom) {
    return { attainment: 1, gapWeight: 0, matchedLabel: evidence.matchedFrom };
  }
  if (evidence.score > 0 && evidence.matchedFrom) {
    const label = `${req.name} (partial: ${evidence.matchedFrom}; target ${req.level})`.slice(
      0,
      80,
    );
    return { attainment, gapWeight, missingLabel: label };
  }
  return { attainment: 0, gapWeight: 1, missingLabel: req.name };
}

function scoreTrackForProfile(
  track: CareerTrackTemplate,
  profile: Pick<
    StudentProfile,
    | 'branch'
    | 'currentSkills'
    | 'interests'
    | 'targetCareer'
    | 'weeklyHoursAvailable'
    | 'aptitudeProfile'
  >,
): { score: number; matched: string[]; missing: string[]; remainingGapUnits: number } {
  const matched: string[] = [];
  const missing: string[] = [];
  let skillPoints = 0;
  let remainingGapUnits = 0;

  for (const req of track.requiredSkills) {
    const res = evaluateTrackSkillGap(req, profile.currentSkills);
    skillPoints += res.attainment;
    remainingGapUnits += res.gapWeight;
    if (res.matchedLabel) matched.push(res.matchedLabel);
    if (res.missingLabel) missing.push(res.missingLabel);
  }

  const skillPct =
    track.requiredSkills.length > 0 ? (skillPoints / track.requiredSkills.length) * 45 : 0;
  const branchBonus = track.branches.includes(profile.branch) ? 20 : 6;
  const targetMatch = track.pattern.test(profile.targetCareer) ? 18 : 0;
  const interestMatch = profile.interests.some((i) => track.pattern.test(i)) ? 9 : 0;
  const aptitudeScore = computeAptitudeTrackBonus(track, profile.aptitudeProfile);

  const raw = Math.round(skillPct + branchBonus + targetMatch + interestMatch + aptitudeScore);
  return {
    score: Math.max(25, Math.min(98, raw)),
    matched: matched.slice(0, 6),
    missing: missing.slice(0, 6),
    remainingGapUnits,
  };
}

function computeAptitudeTrackBonus(track: CareerTrackTemplate, aptitude?: AptitudeProfile): number {
  if (!aptitude) return 4;
  const axisBonus = (aptitude[track.aptitudeFocus] / 5) * 6;
  const styleBonus = aptitude.preferredWorkStyle === track.preferredStyle ? 2 : 0;
  return axisBonus + styleBonus;
}

/**
 * Produces deterministic, reproducible top career fit recommendations strictly from
 * skills, branch, interests, weekly budget, and aptitude metrics.
 */
export function evaluateCareerFitDeterministic(
  profile: Pick<
    StudentProfile,
    | 'branch'
    | 'currentSkills'
    | 'interests'
    | 'targetCareer'
    | 'weeklyHoursAvailable'
    | 'aptitudeProfile'
  >,
): {
  careerRecommendations: CareerRecommendation[];
  requiredSkillsForTarget: StudentSkill[];
} {
  const ranked = CAREER_TRACK_CATALOG.map((track) => {
    const evalRes = scoreTrackForProfile(track, profile);
    const totalNeededHours =
      evalRes.remainingGapUnits > 0 ? Math.max(6, Math.ceil(evalRes.remainingGapUnits * 10)) : 4;
    const timelineEstimateWeeks = Math.max(
      2,
      Math.min(52, Math.ceil(totalNeededHours / Math.max(2, profile.weeklyHoursAvailable))),
    );
    return {
      track,
      rec: {
        role: track.role,
        fitScore: evalRes.score,
        rationale: `Matches ${profile.branch} foundation with ${String(evalRes.matched.length)} confirmed full skill match(es) and ${String(evalRes.missing.length)} prioritized proficiency/coverage gap(s) at ${String(profile.weeklyHoursAvailable)}h/wk.`,
        missingCoreSkills: evalRes.missing,
        timelineEstimateWeeks,
        strengthsMatched: evalRes.matched,
        alternativePathways: [],
      } satisfies CareerRecommendation,
    };
  }).sort((a, b) => b.rec.fitScore - a.rec.fitScore);

  const topThree = ranked.slice(0, 3).map((item, idx, arr) => ({
    ...item.rec,
    alternativePathways: arr
      .filter((_, otherIdx) => otherIdx !== idx)
      .map((alt) => alt.track.role)
      .slice(0, 2),
  }));

  return {
    careerRecommendations: topThree,
    requiredSkillsForTarget: inferRequiredSkills(profile.targetCareer, undefined, profile.branch),
  };
}

function buildSplitChunksForNode(
  node: RoadmapNode,
  safeBudget: number,
): { chunks: RoadmapNode[]; lastId: string } {
  const totalHours = Math.max(1, Math.round(node.estimatedHours));
  const partCount = Math.max(2, Math.ceil(totalHours / safeBudget));
  const chunkHours = Math.max(1, Math.ceil(totalHours / partCount));
  const chunks: RoadmapNode[] = [];
  let prevId: string | null = null;
  let remaining = totalHours;

  for (let i = 0; i < partCount && remaining > 0; i++) {
    const hoursForPart =
      i === partCount - 1 ? Math.min(safeBudget, remaining) : Math.min(safeBudget, chunkHours);
    remaining -= hoursForPart;
    const partId = i === 0 ? node.id : `${node.id}-p${String(i + 1)}`;
    const deps = i === 0 ? node.dependencies : [prevId ?? node.id];
    const stepSlice = node.dailyMissionSteps[i];
    const steps =
      stepSlice !== undefined
        ? [stepSlice]
        : [
            {
              id: `${partId}-step`,
              label: `Continue milestone part ${String(i + 1)}: ${node.title}`,
              done: false,
            },
          ];
    chunks.push({
      ...node,
      id: partId,
      title: `${node.title} (${String(i + 1)}/${String(partCount)})`.slice(0, 140),
      estimatedHours: Math.max(1, hoursForPart),
      dependencies: deps,
      status: i === 0 ? node.status : 'locked',
      dailyMissionSteps: steps,
    });
    prevId = partId;
  }

  return { chunks, lastId: prevId ?? node.id };
}

function splitOversizedNodesForBudget(nodes: RoadmapNode[], safeBudget: number): RoadmapNode[] {
  const remapEndId = new Map<string, string>();
  const expanded: RoadmapNode[] = [];

  for (const node of nodes) {
    if (node.status === 'completed' || node.estimatedHours <= safeBudget) {
      expanded.push(node);
      continue;
    }
    const { chunks, lastId } = buildSplitChunksForNode(node, safeBudget);
    remapEndId.set(node.id, lastId);
    expanded.push(...chunks);
  }

  if (remapEndId.size === 0) return expanded;
  return expanded.map((node) => ({
    ...node,
    dependencies: node.dependencies.map((d) =>
      node.id.startsWith(`${d}-p`) ? d : (remapEndId.get(d) ?? d),
    ),
  }));
}

function findSchedulableWeek(
  weekLoad: Map<number, number>,
  startWeek: number,
  nodeHours: number,
  safeBudget: number,
  maxCapWeek: number,
): number {
  let w = Math.max(1, startWeek);
  while (w < maxCapWeek && (weekLoad.get(w) ?? 0) + nodeHours > safeBudget) {
    w += 1;
  }
  return w;
}

function scheduleNodesByWeeklyBudget(
  nodes: RoadmapNode[],
  effectiveWeeklyHours: number,
  maxWeeks: number,
  allowExtendBeyondHorizon = true,
): { nodes: RoadmapNode[]; extendedBeyondHorizon: boolean } {
  const weekOfId = new Map<string, number>();
  const weekLoad = new Map<number, number>();
  const safeBudget = Math.max(2, effectiveWeeklyHours);
  const weekCeiling = allowExtendBeyondHorizon ? 26 : maxWeeks;
  let extendedBeyondHorizon = false;

  const scheduled = nodes.map((node) => {
    if (node.status === 'completed') {
      weekOfId.set(node.id, node.weekNumber);
      weekLoad.set(node.weekNumber, (weekLoad.get(node.weekNumber) ?? 0) + node.estimatedHours);
      return node;
    }

    const depEndWeek = node.dependencies.reduce(
      (maxW, depId) => Math.max(maxW, weekOfId.get(depId) ?? 1),
      0,
    );
    const chosen = findSchedulableWeek(
      weekLoad,
      Math.max(1, depEndWeek > 0 ? depEndWeek : 1),
      node.estimatedHours,
      safeBudget,
      weekCeiling,
    );
    if (chosen > maxWeeks) extendedBeyondHorizon = true;
    weekLoad.set(chosen, (weekLoad.get(chosen) ?? 0) + node.estimatedHours);
    weekOfId.set(node.id, chosen);
    return { ...node, weekNumber: chosen };
  });

  return { nodes: scheduled, extendedBeyondHorizon };
}

function selectPositiveGapSkills(
  required: StudentSkill[],
  currentSkills: StudentSkill[],
): StudentSkill[] {
  return required
    .map((req) => {
      const evidence = matchSkillEvidence(currentSkills, req.name);
      const reqPts = SKILL_LEVEL_VALUE[req.level];
      const gap =
        evidence.matchType === 'exact'
          ? Math.max(0, reqPts - evidence.score)
          : Math.max(0.5, reqPts - evidence.score);
      return { req, gap };
    })
    .filter((item) => item.gap > 0)
    .sort((a, b) => b.gap - a.gap)
    .map((item) => item.req);
}

function selectSkillsForStarter(
  required: StudentSkill[],
  currentSkills: StudentSkill[],
  maxSkillCount: number,
): StudentSkill[] {
  const gaps = selectPositiveGapSkills(required, currentSkills);
  const picked = [...gaps];
  if (picked.length < maxSkillCount) {
    for (const req of required) {
      if (!picked.some((p) => p.name.toLowerCase() === req.name.toLowerCase())) {
        picked.push(req);
      }
      if (picked.length >= maxSkillCount) break;
    }
  }
  return picked.slice(0, maxSkillCount);
}

function buildStarterSkillNode(
  skill: StudentSkill,
  index: number,
  prevId: string | null,
  horizonTag: RoadmapNode['horizon'],
  maxNodeHours: number,
  targetCareer: string,
): RoadmapNode {
  const rawHours = SKILL_LEVEL_VALUE[skill.level] * 4;
  return {
    id: `starter-skill-${String(index + 1)}`,
    title: `Core Practice: ${skill.name}`,
    description: `Build verified hands-on fluency in ${skill.name} aligned with ${targetCareer}.`,
    horizon: horizonTag,
    weekNumber: index + 1,
    category: index === 0 ? 'fundamentals' : 'core_skill',
    skillsTargeted: [skill.name],
    estimatedHours: Math.max(1, Math.min(maxNodeHours, rawHours)),
    dependencies: prevId ? [prevId] : [],
    status: prevId ? 'locked' : 'available',
    dailyMissionSteps: [
      {
        id: `starter-${String(index + 1)}-step-1`,
        label: `Study core fundamentals and reference patterns for ${skill.name}`,
        done: false,
      },
      {
        id: `starter-${String(index + 1)}-step-2`,
        label: `Complete one scoped mini-exercise applying ${skill.name}`,
        done: false,
      },
    ],
  };
}

/**
 * Builds an explicitly labeled, non-AI deterministic starter roadmap respecting the
 * student's engineering branch, career target, existing skill gaps, study budget,
 * schedule constraints, and prerequisite dependencies.
 */
export function buildDeterministicStarterRoadmap(
  profile: Pick<
    StudentProfile,
    | 'branch'
    | 'targetCareer'
    | 'currentSkills'
    | 'requiredSkillsForTarget'
    | 'weeklyHoursAvailable'
    | 'constraints'
    | 'targetCompletionDate'
  >,
  horizonDays: 30 | 90,
): AdaptiveRoadmap {
  const maxWeeks = horizonDays === 30 ? 4 : 12;
  const horizonTag: RoadmapNode['horizon'] = horizonDays === 30 ? '30_day' : '90_day';
  const analysis = analyzeStudentConstraints(profile.weeklyHoursAvailable, profile.constraints);
  const nodesPerWeek = Math.max(1, Math.floor(analysis.effectiveWeeklyHours / 2));
  const maxFitNodes = Math.min(5, Math.max(3, maxWeeks * nodesPerWeek));
  const perNodeCap =
    maxFitNodes > maxWeeks
      ? Math.min(analysis.maxNodeHours, Math.max(2, Math.floor(analysis.effectiveWeeklyHours / 2)))
      : analysis.maxNodeHours;
  const required = inferRequiredSkills(
    profile.targetCareer,
    profile.requiredSkillsForTarget,
    profile.branch,
  );
  const chosenSkills = selectSkillsForStarter(required, profile.currentSkills, maxFitNodes - 1);

  const skillNodes = chosenSkills.map((skill, idx) =>
    buildStarterSkillNode(
      skill,
      idx,
      idx >= 2 ? `starter-skill-${String(idx - 1)}` : null,
      horizonTag,
      perNodeCap,
      profile.targetCareer,
    ),
  );

  const capstoneDeps = skillNodes.slice(-2).map((n) => n.id);
  const capstoneNode: RoadmapNode = {
    id: 'starter-capstone',
    title: `${profile.targetCareer} Portfolio Capstone`,
    description: `Synthesize prior starter skills into a testable portfolio deliverable documented on GitHub.`,
    horizon: horizonTag,
    weekNumber: maxWeeks,
    category: analysis.examMode ? 'interview_prep' : 'project',
    skillsTargeted: chosenSkills.map((s) => s.name).slice(0, 3),
    estimatedHours: Math.max(1, Math.min(perNodeCap, 10)),
    dependencies: capstoneDeps,
    status: capstoneDeps.length > 0 ? 'locked' : 'available',
    dailyMissionSteps: [
      {
        id: 'starter-cap-step-1',
        label: 'Implement scoped capstone deliverable with automated verification tests',
        done: false,
      },
      {
        id: 'starter-cap-step-2',
        label: 'Document architecture decisions and verified benchmark outputs in README',
        done: false,
      },
    ],
  };

  const validated = normalizeAndValidateRoadmapGraph(
    [...skillNodes, capstoneNode],
    analysis.effectiveWeeklyHours,
  );
  const scheduled = scheduleNodesByWeeklyBudget(
    validated.nodes,
    analysis.effectiveWeeklyHours,
    maxWeeks,
    false,
  );
  const now = new Date().toISOString();
  const constraintSuffix =
    analysis.constraintNotes.length > 0
      ? ` Constraints applied: ${analysis.constraintNotes.join(' ')}`
      : '';

  return {
    id: `starter-roadmap-${horizonTag}`,
    targetCareer: profile.targetCareer,
    horizonDays,
    weeklyHoursBudget: profile.weeklyHoursAvailable,
    ...(profile.targetCompletionDate ? { targetCompletionDate: profile.targetCompletionDate } : {}),
    nodes: scheduled.nodes,
    adaptationHistory: [
      {
        id: `adapt-starter-${horizonTag}`,
        timestamp: now,
        trigger: 'initial',
        explanation: `OFFLINE DETERMINISTIC STARTER PLAN (Non-AI Template) — Built deterministically from your ${profile.branch} background and prioritized skill gaps at ${String(analysis.effectiveWeeklyHours)}h/wk.${constraintSuffix}`,
        preservedCompletedCount: 0,
        addedNodeTitles: scheduled.nodes.map((n) => n.title),
        modifiedNodeTitles: [],
        removedNodeTitles: [],
      },
    ],
    updatedAt: now,
  };
}

function partitionNodesByCompletion(nodes: RoadmapNode[]): {
  completedNodes: RoadmapNode[];
  unfinishedNodes: RoadmapNode[];
} {
  const completedNodes: RoadmapNode[] = [];
  const unfinishedNodes: RoadmapNode[] = [];
  for (const n of nodes) {
    if (n.status === 'completed') {
      completedNodes.push({
        ...n,
        dailyMissionSteps: n.dailyMissionSteps.map((s) => ({ ...s, done: true })),
      });
    } else {
      unfinishedNodes.push(n);
    }
  }
  return { completedNodes, unfinishedNodes };
}

function resolveCareerTransition(
  currentCareer: string,
  requestedCareer: string | undefined,
): { effectiveCareer: string; careerChanged: boolean } {
  const clean = requestedCareer ? requestedCareer.trim() : '';
  if (!clean) {
    return { effectiveCareer: currentCareer, careerChanged: false };
  }
  return {
    effectiveCareer: clean,
    careerChanged: clean.toLowerCase() !== currentCareer.trim().toLowerCase(),
  };
}

function mergeReconciledNodeList(
  completedNodes: RoadmapNode[],
  splitUnfinished: RoadmapNode[],
  addedNodes: RoadmapNode[],
): RoadmapNode[] {
  const completedIds = new Set(completedNodes.map((n) => n.id));
  const seen = new Set<string>();
  const out: RoadmapNode[] = [];
  for (const node of [...completedNodes, ...splitUnfinished, ...addedNodes]) {
    if (seen.has(node.id)) continue;
    if (!completedIds.has(node.id) && node.status === 'completed') continue;
    seen.add(node.id);
    out.push(node);
  }
  return out;
}

/**
 * Deterministically adapts an existing roadmap when weekly hours, constraints, or target career
 * change without discarding any completed milestones or mission checkboxes.
 */
export function reconcileDeterministicRoadmap(params: {
  existingRoadmap: AdaptiveRoadmap;
  profile: Pick<
    StudentProfile,
    | 'branch'
    | 'targetCareer'
    | 'currentSkills'
    | 'requiredSkillsForTarget'
    | 'weeklyHoursAvailable'
    | 'constraints'
    | 'targetCompletionDate'
  >;
  newWeeklyHours: number;
  newTargetCareer?: string;
  trigger: AdaptationRecord['trigger'];
}): AdaptiveRoadmap {
  const { existingRoadmap, profile, newWeeklyHours, newTargetCareer, trigger } = params;
  const maxWeeks = existingRoadmap.horizonDays === 30 ? 4 : 12;
  const horizonTag: RoadmapNode['horizon'] =
    existingRoadmap.horizonDays === 30 ? '30_day' : '90_day';
  const { effectiveCareer, careerChanged } = resolveCareerTransition(
    existingRoadmap.targetCareer,
    newTargetCareer,
  );
  const analysis = analyzeStudentConstraints(newWeeklyHours, profile.constraints);

  const { completedNodes, unfinishedNodes } = partitionNodesByCompletion(existingRoadmap.nodes);
  const splitUnfinished = splitOversizedNodesForBudget(
    unfinishedNodes,
    analysis.effectiveWeeklyHours,
  );
  const addedNodes = careerChanged
    ? buildCareerBridgeNodes(
        existingRoadmap.nodes,
        completedNodes.map((n) => n.id),
        effectiveCareer,
        profile,
        horizonTag,
        analysis.maxNodeHours,
      )
    : [];

  const combined = mergeReconciledNodeList(completedNodes, splitUnfinished, addedNodes);
  const validated = normalizeAndValidateRoadmapGraph(combined, analysis.effectiveWeeklyHours);
  const rescheduled = scheduleNodesByWeeklyBudget(
    validated.nodes,
    analysis.effectiveWeeklyHours,
    maxWeeks,
    true,
  );
  const now = new Date().toISOString();
  const overloadNote = rescheduled.extendedBeyondHorizon
    ? ` Schedule extended beyond ${String(maxWeeks)} nominal weeks to preserve your ${String(analysis.effectiveWeeklyHours)}h/wk limit without overloading any week.`
    : '';
  const { targetCompletionDate: _omittedDate, ...roadmapBase } = existingRoadmap;
  const cleanTargetDate = profile.targetCompletionDate ? profile.targetCompletionDate.trim() : '';

  return {
    ...roadmapBase,
    targetCareer: effectiveCareer,
    weeklyHoursBudget: newWeeklyHours,
    ...(cleanTargetDate ? { targetCompletionDate: cleanTargetDate } : {}),
    nodes: rescheduled.nodes,
    adaptationHistory: [
      ...existingRoadmap.adaptationHistory,
      {
        id: `adapt-det-${String(existingRoadmap.adaptationHistory.length + 1)}`,
        timestamp: now,
        trigger,
        explanation: `Deterministic Digital Twin adaptation applied for ${effectiveCareer} at ${String(analysis.effectiveWeeklyHours)}h/wk while preserving all ${String(completedNodes.length)} completed milestones.${overloadNote}`,
        preservedCompletedCount: completedNodes.length,
        addedNodeTitles: addedNodes.map((n) => n.title),
        modifiedNodeTitles: splitUnfinished.map((n) => n.title),
        removedNodeTitles: [],
      },
    ],
    updatedAt: now,
  };
}

function buildCareerBridgeNodes(
  existingNodes: RoadmapNode[],
  anchorIds: string[],
  effectiveCareer: string,
  profile: Pick<
    StudentProfile,
    'branch' | 'currentSkills' | 'requiredSkillsForTarget' | 'weeklyHoursAvailable' | 'constraints'
  >,
  horizonTag: RoadmapNode['horizon'],
  maxNodeHours: number,
): RoadmapNode[] {
  const required = inferRequiredSkills(effectiveCareer, undefined, profile.branch);
  const existingTitles = new Set(existingNodes.map((n) => n.title.toLowerCase()));
  const gapSkills = selectPositiveGapSkills(required, profile.currentSkills);

  return gapSkills
    .filter((skill) => !existingTitles.has(`core practice: ${skill.name}`.toLowerCase()))
    .slice(0, 2)
    .map((skill, idx) => ({
      id: `bridge-${skill.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 20)}-${String(idx + 1)}`,
      title: `Core Practice: ${skill.name}`,
      description: `Bridge transition skill required for ${effectiveCareer}.`,
      horizon: horizonTag,
      weekNumber: idx + 1,
      category: 'core_skill',
      skillsTargeted: [skill.name],
      estimatedHours: Math.max(1, Math.min(maxNodeHours, SKILL_LEVEL_VALUE[skill.level] * 4)),
      dependencies: anchorIds.slice(0, 1),
      status: 'available',
      dailyMissionSteps: [
        {
          id: `bridge-${String(idx + 1)}-step-1`,
          label: `Complete core transition exercises for ${skill.name}`,
          done: false,
        },
      ],
    }));
}
