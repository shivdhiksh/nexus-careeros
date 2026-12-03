import { z } from 'zod';

// ============================================================================
// Common Enums & Sanitization Helpers
// ============================================================================

export const EngineeringBranchSchema = z.enum([
  'CSE',
  'IT',
  'AI_DS',
  'ECE',
  'EEE',
  'MECH',
  'CIVIL',
  'OTHER',
]);
export type EngineeringBranch = z.infer<typeof EngineeringBranchSchema>;

export const SkillLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type SkillLevel = z.infer<typeof SkillLevelSchema>;

export const RoadmapNodeStatusSchema = z.enum(['locked', 'available', 'in_progress', 'completed']);
export type RoadmapNodeStatus = z.infer<typeof RoadmapNodeStatusSchema>;

export const RoadmapHorizonSchema = z.enum(['30_day', '90_day']);
export type RoadmapHorizon = z.infer<typeof RoadmapHorizonSchema>;

export const RoadmapCategorySchema = z.enum([
  'fundamentals',
  'core_skill',
  'project',
  'interview_prep',
  'portfolio',
]);
export type RoadmapCategory = z.infer<typeof RoadmapCategorySchema>;

export const AIProviderNameSchema = z.enum(['gemini', 'nvidia-nemotron']);
export type AIProviderName = z.infer<typeof AIProviderNameSchema>;

export const AIMetricsSchema = z.object({
  provider: AIProviderNameSchema,
  model: z.string().min(1).max(120),
  latencyMs: z.number().nonnegative(),
  cacheHit: z.boolean(),
  fallbackUsed: z.boolean(),
  fallbackReason: z.string().max(240).optional(),
  groundingUsed: z.boolean().optional(),
});
export type AIMetrics = z.infer<typeof AIMetricsSchema>;

export const GroundingSourceSchema = z.object({
  title: z.string().min(1).max(200),
  url: z.url().max(500),
  retrievedAt: z.string().min(1).max(60),
});
export type GroundingSource = z.infer<typeof GroundingSourceSchema>;

// ============================================================================
// 1. Student Intelligence Profile
// ============================================================================

export const StudentSkillSchema = z.object({
  name: z.string().trim().min(1).max(60),
  level: SkillLevelSchema,
});
export type StudentSkill = z.infer<typeof StudentSkillSchema>;

export const AptitudeProfileSchema = z.object({
  systemsThinking: z.number().int().min(1).max(5).default(3),
  analyticalModeling: z.number().int().min(1).max(5).default(3),
  productDesign: z.number().int().min(1).max(5).default(3),
  infrastructureSecurity: z.number().int().min(1).max(5).default(3),
  preferredWorkStyle: z.enum(['builder', 'researcher', 'architect', 'operator']).default('builder'),
});
export type AptitudeProfile = z.infer<typeof AptitudeProfileSchema>;

export const CareerRecommendationSchema = z.object({
  role: z.string().trim().min(2).max(120),
  fitScore: z.number().min(0).max(100),
  rationale: z.string().trim().min(10).max(600),
  missingCoreSkills: z.array(z.string().trim().min(1).max(60)).max(12),
  timelineEstimateWeeks: z.number().int().min(1).max(104),
  strengthsMatched: z.array(z.string().trim().min(1).max(80)).max(6).optional(),
  alternativePathways: z.array(z.string().trim().min(2).max(120)).max(3).optional(),
});
export type CareerRecommendation = z.infer<typeof CareerRecommendationSchema>;

export const StudentProfileInputSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  institution: z.string().trim().max(140).optional(),
  branch: EngineeringBranchSchema,
  yearOfStudy: z.number().int().min(1).max(4),
  cgpa: z.number().min(0).max(10).optional(),
  currentSkills: z.array(StudentSkillSchema).max(30),
  interests: z.array(z.string().trim().min(1).max(60)).min(1).max(15),
  targetCareer: z.string().trim().min(2).max(120),
  secondaryGoals: z.array(z.string().trim().min(1).max(80)).max(10),
  weeklyHoursAvailable: z.number().min(2).max(60),
  targetCompletionDate: z.string().trim().max(40).optional(),
  constraints: z.array(z.string().trim().min(1).max(120)).max(12),
  githubUsername: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9-]{0,39}$/, 'Invalid GitHub username format')
    .optional(),
  aptitudeProfile: AptitudeProfileSchema.optional(),
});
export type StudentProfileInput = z.infer<typeof StudentProfileInputSchema>;

export const StudentProfileSchema = StudentProfileInputSchema.extend({
  uid: z.string().min(1).max(128),
  careerRecommendations: z.array(CareerRecommendationSchema).max(5).default([]),
  requiredSkillsForTarget: z.array(StudentSkillSchema).max(20).default([]),
  updatedAt: z.string().min(1).max(60),
});
export type StudentProfile = z.infer<typeof StudentProfileSchema>;

// ============================================================================
// 2. Adaptive Roadmap Engine
// ============================================================================

export const DailyMissionStepSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().trim().min(2).max(200),
  done: z.boolean(),
});
export type DailyMissionStep = z.infer<typeof DailyMissionStepSchema>;

export const RoadmapNodeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(4).max(500),
  horizon: RoadmapHorizonSchema,
  weekNumber: z.number().int().min(1).max(26),
  category: RoadmapCategorySchema,
  skillsTargeted: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
  estimatedHours: z.number().min(1).max(80),
  dependencies: z.array(z.string().trim().min(1).max(80)).max(8),
  status: RoadmapNodeStatusSchema,
  completedAt: z.string().max(60).optional(),
  dailyMissionSteps: z.array(DailyMissionStepSchema).min(1).max(8),
});
export type RoadmapNode = z.infer<typeof RoadmapNodeSchema>;

export const AdaptationTriggerSchema = z.enum([
  'initial',
  'availability_change',
  'goal_change',
  'skill_update',
  'digital_twin_commit',
  'agent_patch',
]);
export type AdaptationTrigger = z.infer<typeof AdaptationTriggerSchema>;

export const AdaptationRecordSchema = z.object({
  id: z.string().min(1).max(80),
  timestamp: z.string().min(1).max(60),
  trigger: AdaptationTriggerSchema,
  explanation: z.string().trim().min(5).max(800),
  preservedCompletedCount: z.number().int().nonnegative(),
  addedNodeTitles: z.array(z.string().max(140)).max(30),
  modifiedNodeTitles: z.array(z.string().max(140)).max(30),
  removedNodeTitles: z.array(z.string().max(140)).max(30),
});
export type AdaptationRecord = z.infer<typeof AdaptationRecordSchema>;

export const AdaptiveRoadmapSchema = z.object({
  id: z.string().min(1).max(80),
  targetCareer: z.string().min(2).max(120),
  horizonDays: z.union([z.literal(30), z.literal(90)]),
  weeklyHoursBudget: z.number().min(2).max(60),
  targetCompletionDate: z.string().max(40).optional(),
  nodes: z.array(RoadmapNodeSchema).min(1).max(60),
  adaptationHistory: z.array(AdaptationRecordSchema).max(40),
  updatedAt: z.string().min(1).max(60),
});
export type AdaptiveRoadmap = z.infer<typeof AdaptiveRoadmapSchema>;

// ============================================================================
// 3. Project Intelligence
// ============================================================================

export const ProjectMilestoneSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(2).max(140),
  deliverable: z.string().trim().min(2).max(260),
  completed: z.boolean(),
});
export type ProjectMilestone = z.infer<typeof ProjectMilestoneSchema>;

export const ProjectBlueprintSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(2).max(140),
  problemStatement: z.string().trim().min(10).max(500),
  targetSkillsAddressed: z.array(z.string().trim().min(1).max(60)).min(1).max(10),
  techStack: z.array(z.string().trim().min(1).max(50)).min(1).max(12),
  difficulty: z.enum(['foundation', 'intermediate', 'capstone']),
  estimatedWeeks: z.number().int().min(1).max(16),
  milestones: z.array(ProjectMilestoneSchema).min(2).max(8),
  githubGuidance: z.object({
    repoStructure: z.array(z.string().trim().min(1).max(120)).min(2).max(10),
    readmeChecklist: z.array(z.string().trim().min(1).max(160)).min(2).max(8),
    deploymentTarget: z.string().trim().min(2).max(120),
  }),
  evidenceUrl: z
    .url()
    .regex(/^https:\/\//i)
    .max(300)
    .optional(),
  evidenceNote: z.string().trim().max(240).optional(),
});
export type ProjectBlueprint = z.infer<typeof ProjectBlueprintSchema>;

// ============================================================================
// 4. Personal AI Career Agent & Hybrid Verification
// ============================================================================

export const ProposedRoadmapChangeSchema = z.object({
  id: z.string().min(1).max(80),
  action: z.enum(['add_node', 'adjust_hours', 'reprioritize', 'replace_node']),
  targetNodeId: z.string().max(80).optional(),
  rationale: z.string().trim().min(5).max(500),
  proposedNode: RoadmapNodeSchema.partial().optional(),
  proposedHours: z.number().min(1).max(80).optional(),
  proposedWeek: z.number().int().min(1).max(26).optional(),
  status: z.enum(['pending', 'accepted', 'rejected']).default('pending'),
});
export type ProposedRoadmapChange = z.infer<typeof ProposedRoadmapChangeSchema>;

export const AgentAdviceSessionSchema = z.object({
  id: z.string().min(1).max(80),
  generatedAt: z.string().min(1).max(60),
  weeklyFocusSummary: z.string().trim().min(10).max(700),
  topActions: z
    .array(
      z.object({
        title: z.string().trim().min(2).max(140),
        whyNow: z.string().trim().min(5).max(300),
        estimatedMinutes: z.number().int().min(10).max(600),
      }),
    )
    .min(1)
    .max(6),
  proposedChanges: z.array(ProposedRoadmapChangeSchema).max(6),
  verificationSummary: z.string().max(800).optional(),
  metrics: AIMetricsSchema.optional(),
});
export type AgentAdviceSession = z.infer<typeof AgentAdviceSessionSchema>;

// ============================================================================
// 5. Career Digital Twin Simulation
// ============================================================================

export const DigitalTwinScenarioInputSchema = z.object({
  weeklyHoursAvailable: z.number().min(2).max(60),
  targetCareer: z.string().trim().min(2).max(120),
  currentSkills: z.array(StudentSkillSchema).max(30),
  constraints: z.array(z.string().trim().min(1).max(120)).max(12),
  targetCompletionDate: z.string().trim().max(40).optional(),
});
export type DigitalTwinScenarioInput = z.infer<typeof DigitalTwinScenarioInputSchema>;

// ============================================================================
// 6. Live Career Intelligence & GitHub Portfolio Intelligence
// ============================================================================

export const LiveTrendItemSchema = z.object({
  topic: z.string().trim().min(2).max(140),
  relevanceNote: z.string().trim().min(5).max(400),
  recommendedAction: z.string().trim().min(5).max(260),
});

export const LiveCareerIntelligenceSchema = z.object({
  targetCareer: z.string().min(2).max(120),
  retrievedAt: z.string().min(1).max(60),
  summary: z.string().trim().min(10).max(800),
  trends: z.array(LiveTrendItemSchema).min(1).max(6),
  sources: z.array(GroundingSourceSchema).max(10),
  groundingAvailable: z.boolean(),
  metrics: AIMetricsSchema,
});
export type LiveCareerIntelligence = z.infer<typeof LiveCareerIntelligenceSchema>;

export const GitHubRepoSummarySchema = z.object({
  name: z.string().max(120),
  url: z
    .url()
    .regex(/^https:\/\//i)
    .max(300),
  description: z.string().max(300),
  primaryLanguage: z.string().max(60).nullable(),
  stars: z.number().int().nonnegative(),
  updatedAt: z.string().max(60),
  hasDescription: z.boolean(),
  topics: z.array(z.string().max(50)).max(10),
});
export type GitHubRepoSummary = z.infer<typeof GitHubRepoSummarySchema>;

export const GitHubPortfolioAnalysisSchema = z.object({
  username: z.string().min(1).max(39),
  profileUrl: z
    .url()
    .regex(/^https:\/\//i)
    .max(300),
  analyzedAt: z.string().min(1).max(60),
  publicRepoCount: z.number().int().nonnegative(),
  topLanguages: z
    .array(z.object({ language: z.string(), count: z.number().int().positive() }))
    .max(10),
  documentationScore: z.number().min(0).max(100),
  observedRepos: z.array(GitHubRepoSummarySchema).max(12),
  roadmapConnections: z.array(z.string().max(260)).max(6),
  portfolioGaps: z.array(z.string().max(260)).max(6),
  disclaimer: z.string().max(300),
});
export type GitHubPortfolioAnalysis = z.infer<typeof GitHubPortfolioAnalysisSchema>;

// ============================================================================
// 7. API Request Payloads
// ============================================================================

export const GenerateRoadmapRequestSchema = z.object({
  profile: StudentProfileInputSchema,
  horizonDays: z.union([z.literal(30), z.literal(90)]).default(90),
  forceRefresh: z.boolean().optional(),
});
export type GenerateRoadmapRequest = z.infer<typeof GenerateRoadmapRequestSchema>;

export const RecalculateRoadmapRequestSchema = z.object({
  profile: StudentProfileInputSchema,
  existingRoadmap: AdaptiveRoadmapSchema,
  trigger: AdaptationTriggerSchema.default('availability_change'),
  changeReason: z.string().trim().min(2).max(240),
  simulationMode: z
    .enum(['availability', 'exams', 'career_switch', 'skill_boost', 'internship_prep', 'custom'])
    .optional(),
  useVerificationAgent: z.boolean().default(false),
});
export type RecalculateRoadmapRequest = z.infer<typeof RecalculateRoadmapRequestSchema>;

export const AgentCrossOsContextSchema = z.object({
  projectsSummary: z
    .object({
      total: z.number().int().nonnegative(),
      completedMilestones: z.number().int().nonnegative(),
      githubUsername: z.string().max(39).optional(),
      topLanguages: z.array(z.string().max(40)).max(6),
    })
    .optional(),
  learningSummary: z
    .object({
      quizAttemptsCount: z.number().int().nonnegative(),
      averageQuizScore: z.number().min(0).max(100),
      weakSkills: z.array(z.string().max(60)).max(8),
    })
    .optional(),
  opportunitiesSummary: z
    .object({
      savedCount: z.number().int().nonnegative(),
      nearestDeadline: z.string().max(40).optional(),
      titles: z.array(z.string().max(120)).max(5),
    })
    .optional(),
  identitySummary: z
    .object({
      heuristicResumeScore: z.number().min(0).max(100).optional(),
      topGap: z.string().max(140).optional(),
      interviewFeedbackCount: z.number().int().nonnegative(),
    })
    .optional(),
  applicationsSummary: z
    .object({
      total: z.number().int().nonnegative(),
      interviewingCount: z.number().int().nonnegative(),
      targetRoles: z.array(z.string().max(120)).max(5),
    })
    .optional(),
});
export type AgentCrossOsContext = z.infer<typeof AgentCrossOsContextSchema>;

export const AgentAdviseRequestSchema = z.object({
  profile: StudentProfileInputSchema,
  roadmap: AdaptiveRoadmapSchema,
  studentQuestion: z.string().trim().max(400).optional(),
  crossOsContext: AgentCrossOsContextSchema.optional(),
  useVerificationAgent: z.boolean().default(false),
});
export type AgentAdviseRequest = z.infer<typeof AgentAdviseRequestSchema>;

// ============================================================================
// 8. Block 3 (Learn & Upskill), Block 5 (Opportunity Radar),
//    Block 6 (Professional Identity), Block 7 (Internship & Job Intelligence)
// ============================================================================

export const PracticeQuestionSchema = z.object({
  id: z.string().min(1).max(60),
  question: z.string().trim().min(10).max(400),
  options: z.array(z.string().trim().min(1).max(200)).min(4).max(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(10).max(400),
});
export type PracticeQuestion = z.infer<typeof PracticeQuestionSchema>;

export const LearnPracticeRequestSchema = z.object({
  skill: z.string().trim().min(2).max(80),
  targetCareer: z.string().trim().min(2).max(120),
  level: SkillLevelSchema.default('beginner'),
});
export type LearnPracticeRequest = z.infer<typeof LearnPracticeRequestSchema>;

export const LearnPracticeResponseSchema = z.object({
  skill: z.string().min(1).max(80),
  questions: z.array(PracticeQuestionSchema).min(3).max(4),
  revisionTip: z.string().trim().min(10).max(400),
  metrics: AIMetricsSchema,
});
export type LearnPracticeResponse = z.infer<typeof LearnPracticeResponseSchema>;

export const LearnResourcesRequestSchema = z.object({
  skill: z.string().trim().min(2).max(80),
  targetCareer: z.string().trim().min(2).max(120),
});
export type LearnResourcesRequest = z.infer<typeof LearnResourcesRequestSchema>;

export const LearnResourcesResponseSchema = z.object({
  skill: z.string().min(1).max(80),
  guidanceSummary: z.string().trim().min(10).max(600),
  sources: z.array(GroundingSourceSchema).max(8),
  groundingAvailable: z.boolean(),
  metrics: AIMetricsSchema,
});
export type LearnResourcesResponse = z.infer<typeof LearnResourcesResponseSchema>;

export const QuizAttemptSchema = z.object({
  id: z.string().min(1).max(80),
  skill: z.string().min(1).max(80),
  scorePct: z.number().min(0).max(100),
  correctCount: z.number().int().nonnegative(),
  totalQuestions: z.number().int().positive(),
  revisionNote: z.string().max(400),
  completedAt: z.string().min(1).max(60),
});
export type QuizAttempt = z.infer<typeof QuizAttemptSchema>;

export const LearnStateSchema = z.object({
  quizAttempts: z.array(QuizAttemptSchema).max(25),
  weakSkills: z.array(z.string().max(80)).max(12),
  updatedAt: z.string().min(1).max(60),
});
export type LearnState = z.infer<typeof LearnStateSchema>;

export const OpportunityCategorySchema = z.enum([
  'hackathon',
  'scholarship',
  'competition',
  'developer_event',
  'workshop_certification',
  'open_source',
]);
export type OpportunityCategory = z.infer<typeof OpportunityCategorySchema>;

export const OpportunityDiscoverRequestSchema = z.object({
  category: OpportunityCategorySchema,
  targetCareer: z.string().trim().min(2).max(120),
  branch: EngineeringBranchSchema,
});
export type OpportunityDiscoverRequest = z.infer<typeof OpportunityDiscoverRequestSchema>;

export const DiscoveredOpportunityLeadSchema = z.object({
  title: z.string().trim().min(2).max(160),
  url: z
    .url()
    .regex(/^https?:\/\//i)
    .max(500),
  eligibilityNote: z.string().trim().min(5).max(280),
  retrievedAt: z.string().min(1).max(60),
});
export type DiscoveredOpportunityLead = z.infer<typeof DiscoveredOpportunityLeadSchema>;

export const OpportunityDiscoverResponseSchema = z.object({
  category: OpportunityCategorySchema,
  summary: z.string().trim().min(10).max(600),
  leads: z.array(DiscoveredOpportunityLeadSchema).max(8),
  groundingAvailable: z.boolean(),
  retrievedAt: z.string().min(1).max(60),
  metrics: AIMetricsSchema,
});
export type OpportunityDiscoverResponse = z.infer<typeof OpportunityDiscoverResponseSchema>;

export const SavedOpportunitySchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(2).max(160),
  category: OpportunityCategorySchema,
  url: z
    .url()
    .regex(/^https?:\/\//i)
    .max(500),
  retrievedAt: z.string().min(1).max(60),
  deadline: z.string().trim().max(40).optional(),
  eligibility: z.string().trim().max(280),
  status: z.enum(['saved', 'applied', 'completed']),
  isGrounded: z.boolean(),
});
export type SavedOpportunity = z.infer<typeof SavedOpportunitySchema>;

export const OpportunitiesStateSchema = z.object({
  items: z.array(SavedOpportunitySchema).max(30),
  updatedAt: z.string().min(1).max(60),
});
export type OpportunitiesState = z.infer<typeof OpportunitiesStateSchema>;

export const ResumeAnalyzeRequestSchema = z.object({
  resumeText: z.string().trim().min(60).max(8000),
  targetCareer: z.string().trim().min(2).max(120),
  currentSkills: z.array(z.string().max(60)).max(30),
  missingSkills: z.array(z.string().max(60)).max(15),
});
export type ResumeAnalyzeRequest = z.infer<typeof ResumeAnalyzeRequestSchema>;

export const ResumeAnalysisResultSchema = z.object({
  heuristicCompatibilityScore: z.number().min(0).max(100),
  heuristicDisclaimer: z.string().min(10).max(260),
  strengths: z.array(z.string().max(240)).min(1).max(6),
  skillAndExperienceGaps: z.array(z.string().max(240)).min(1).max(6),
  roleSpecificImprovements: z.array(z.string().max(280)).min(2).max(6),
  portfolioSuggestions: z.array(z.string().max(240)).min(1).max(5),
  linkedinGuidance: z.object({
    headlineSuggestion: z.string().max(220),
    aboutSummaryChecklist: z.array(z.string().max(220)).min(2).max(5),
  }),
  analyzedAt: z.string().min(1).max(60),
  metrics: AIMetricsSchema,
});
export type ResumeAnalysisResult = z.infer<typeof ResumeAnalysisResultSchema>;

export const InterviewQuestionsRequestSchema = z.object({
  targetCareer: z.string().trim().min(2).max(120),
  missingSkills: z.array(z.string().max(60)).max(15),
});
export type InterviewQuestionsRequest = z.infer<typeof InterviewQuestionsRequestSchema>;

export const InterviewQuestionSchema = z.object({
  id: z.string().min(1).max(60),
  type: z.enum(['technical', 'behavioral', 'system_design']),
  question: z.string().trim().min(10).max(400),
  focusSkill: z.string().trim().min(1).max(80),
});
export type InterviewQuestion = z.infer<typeof InterviewQuestionSchema>;

export const InterviewEvaluateRequestSchema = z.object({
  targetCareer: z.string().trim().min(2).max(120),
  question: z.string().trim().min(10).max(400),
  studentAnswer: z.string().trim().min(20).max(3000),
});
export type InterviewEvaluateRequest = z.infer<typeof InterviewEvaluateRequestSchema>;

export const InterviewFeedbackSchema = z.object({
  id: z.string().min(1).max(80),
  question: z.string().max(400),
  heuristicClarityScore: z.number().min(0).max(100),
  strengths: z.array(z.string().max(240)).min(1).max(4),
  improvements: z.array(z.string().max(240)).min(1).max(4),
  modelOutline: z.string().max(500),
  evaluatedAt: z.string().min(1).max(60),
  metrics: AIMetricsSchema,
});
export type InterviewFeedback = z.infer<typeof InterviewFeedbackSchema>;

export const IdentityStateSchema = z.object({
  resumeAnalysis: ResumeAnalysisResultSchema.optional(),
  interviewQuestions: z.array(InterviewQuestionSchema).max(6).default([]),
  interviewFeedbacks: z.array(InterviewFeedbackSchema).max(10).default([]),
  updatedAt: z.string().min(1).max(60),
});
export type IdentityState = z.infer<typeof IdentityStateSchema>;

export const JobAnalyzeRequestSchema = z.object({
  roleTitle: z.string().trim().min(2).max(140),
  companyOrOrg: z.string().trim().min(1).max(140),
  jobDescription: z.string().trim().min(50).max(8000),
  postingUrl: z
    .url()
    .regex(/^https?:\/\//i)
    .max(500)
    .optional(),
  profile: StudentProfileInputSchema,
});
export type JobAnalyzeRequest = z.infer<typeof JobAnalyzeRequestSchema>;

export const JobMatchAnalysisSchema = z.object({
  roleTitle: z.string().max(140),
  companyOrOrg: z.string().max(140),
  heuristicMatchScore: z.number().min(0).max(100),
  heuristicDisclaimer: z.string().max(260),
  extractedRequiredSkills: z.array(z.string().max(80)).min(1).max(15),
  matchedSkills: z.array(z.string().max(80)).max(15),
  missingSkills: z.array(z.string().max(80)).max(15),
  eligibilityAssessment: z.string().max(500),
  preparationPlan: z.array(z.string().max(260)).min(2).max(6),
  interviewPrepFocus: z.array(z.string().max(240)).min(2).max(5),
  analyzedAt: z.string().min(1).max(60),
  metrics: AIMetricsSchema,
});
export type JobMatchAnalysis = z.infer<typeof JobMatchAnalysisSchema>;

export const ApplicationStatusSchema = z.enum([
  'researching',
  'preparing',
  'applied',
  'interviewing',
  'offer',
  'rejected',
]);
export type ApplicationStatus = z.infer<typeof ApplicationStatusSchema>;

export const TrackedApplicationSchema = z.object({
  id: z.string().min(1).max(80),
  roleTitle: z.string().trim().min(2).max(140),
  companyOrOrg: z.string().trim().min(1).max(140),
  postingUrl: z
    .url()
    .regex(/^https?:\/\//i)
    .max(500)
    .optional(),
  status: ApplicationStatusSchema,
  deadline: z.string().trim().max(40).optional(),
  heuristicMatchScore: z.number().min(0).max(100).optional(),
  missingSkills: z.array(z.string().max(80)).max(12).default([]),
  prepPlan: z.array(z.string().max(260)).max(6).default([]),
  notes: z.string().trim().max(400).default(''),
  updatedAt: z.string().min(1).max(60),
});
export type TrackedApplication = z.infer<typeof TrackedApplicationSchema>;

export const JobsStateSchema = z.object({
  lastAnalysis: JobMatchAnalysisSchema.optional(),
  applications: z.array(TrackedApplicationSchema).max(30).default([]),
  updatedAt: z.string().min(1).max(60),
});
export type JobsState = z.infer<typeof JobsStateSchema>;

export const RecommendProjectsRequestSchema = z.object({
  profile: StudentProfileInputSchema,
  missingSkills: z.array(z.string().trim().min(1).max(60)).max(15),
});
export type RecommendProjectsRequest = z.infer<typeof RecommendProjectsRequestSchema>;

export const LiveIntelligenceRequestSchema = z.object({
  targetCareer: z.string().trim().min(2).max(120),
  branch: EngineeringBranchSchema,
});
export type LiveIntelligenceRequest = z.infer<typeof LiveIntelligenceRequestSchema>;

export const GitHubAnalyzeRequestSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1)
    .max(39)
    .regex(/^[a-zA-Z0-9-]+$/, 'Invalid GitHub username'),
  targetCareer: z.string().trim().min(2).max(120),
  missingSkills: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
});
export type GitHubAnalyzeRequest = z.infer<typeof GitHubAnalyzeRequestSchema>;
