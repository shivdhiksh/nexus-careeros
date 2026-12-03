import type {
  AdaptationRecord,
  AdaptiveRoadmap,
  AgentAdviceSession,
  AgentAdviseRequest,
  CareerRecommendation,
  GenerateRoadmapRequest,
  GitHubAnalyzeRequest,
  GitHubPortfolioAnalysis,
  IdentityState,
  InterviewEvaluateRequest,
  InterviewFeedback,
  InterviewQuestion,
  InterviewQuestionsRequest,
  JobAnalyzeRequest,
  JobMatchAnalysis,
  LearnPracticeRequest,
  LearnPracticeResponse,
  LearnResourcesRequest,
  LearnResourcesResponse,
  LiveCareerIntelligence,
  LiveIntelligenceRequest,
  OpportunityDiscoverRequest,
  OpportunityDiscoverResponse,
  ProjectBlueprint,
  RecalculateRoadmapRequest,
  RecommendProjectsRequest,
  ResumeAnalysisResult,
  ResumeAnalyzeRequest,
  StudentProfileInput,
  StudentSkill,
  AIMetrics,
} from '@nexus/shared';

export type { IdentityState };

export interface SystemHealthStatus {
  status: string;
  service: string;
  environment: string;
  uptimeSeconds: number;
  integrations: {
    geminiConfigured: boolean;
    geminiModel: string;
    nemotronConfigured: boolean;
    nemotronModel: string;
    firebaseAdminConfigured: boolean;
    githubTokenConfigured: boolean;
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function apiRequest<TResponse>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    getIdToken?: () => Promise<string | null>;
  } = {},
): Promise<TResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (options.getIdToken) {
    const token = await options.getIdToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      data.error ?? 'API_ERROR',
      data.message ?? `Request failed with status ${String(res.status)}`,
    );
  }

  return data as TResponse;
}

export function fetchSystemHealth(): Promise<SystemHealthStatus> {
  return apiRequest<SystemHealthStatus>('/api/health');
}

export function analyzeStudentProfile(
  profile: StudentProfileInput,
  getIdToken: () => Promise<string | null>,
): Promise<{
  careerRecommendations: CareerRecommendation[];
  requiredSkillsForTarget: StudentSkill[];
  metrics: AIMetrics;
}> {
  return apiRequest('/api/profile/analyze', {
    method: 'POST',
    body: profile,
    getIdToken,
  });
}

export function generateAdaptiveRoadmap(
  payload: GenerateRoadmapRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{
  roadmap: AdaptiveRoadmap;
  graphStats: {
    totalEstimatedHours: number;
    estimatedCompletionWeeks: number;
    removedCycles: number;
    prunedDependencies: number;
  };
  metrics: AIMetrics;
}> {
  return apiRequest('/api/roadmap/generate', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function recalculateAdaptiveRoadmap(
  payload: RecalculateRoadmapRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{
  roadmap: AdaptiveRoadmap;
  adaptationRecord: AdaptationRecord;
  verificationNotes?: string;
  metrics: AIMetrics;
}> {
  return apiRequest('/api/roadmap/recalculate', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function recommendProjects(
  payload: RecommendProjectsRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{
  projects: ProjectBlueprint[];
  metrics: AIMetrics;
}> {
  return apiRequest('/api/projects/recommend', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function adviseStudentAgent(
  payload: AgentAdviseRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{
  session: AgentAdviceSession;
}> {
  return apiRequest('/api/agent/advise', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function fetchLiveCareerTrends(
  payload: LiveIntelligenceRequest,
  getIdToken: () => Promise<string | null>,
): Promise<LiveCareerIntelligence> {
  return apiRequest('/api/intelligence/live-trends', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function analyzeGitHubPortfolio(
  payload: GitHubAnalyzeRequest,
  getIdToken: () => Promise<string | null>,
): Promise<GitHubPortfolioAnalysis> {
  return apiRequest('/api/github/analyze', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function fetchLearnPractice(
  payload: LearnPracticeRequest,
  getIdToken: () => Promise<string | null>,
): Promise<LearnPracticeResponse> {
  return apiRequest('/api/learn/practice', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function fetchLearnResources(
  payload: LearnResourcesRequest,
  getIdToken: () => Promise<string | null>,
): Promise<LearnResourcesResponse> {
  return apiRequest('/api/learn/resources', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function discoverOpportunities(
  payload: OpportunityDiscoverRequest,
  getIdToken: () => Promise<string | null>,
): Promise<OpportunityDiscoverResponse> {
  return apiRequest('/api/opportunities/discover', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function analyzeResumeIdentity(
  payload: ResumeAnalyzeRequest,
  getIdToken: () => Promise<string | null>,
): Promise<ResumeAnalysisResult> {
  return apiRequest('/api/identity/analyze-resume', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function generateInterviewQuestions(
  payload: InterviewQuestionsRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{ questions: InterviewQuestion[]; metrics: AIMetrics }> {
  return apiRequest('/api/identity/interview/questions', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function evaluateInterviewAnswer(
  payload: InterviewEvaluateRequest,
  getIdToken: () => Promise<string | null>,
): Promise<{ feedback: InterviewFeedback }> {
  return apiRequest('/api/identity/interview/evaluate', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}

export function analyzeJobDescription(
  payload: JobAnalyzeRequest,
  getIdToken: () => Promise<string | null>,
): Promise<JobMatchAnalysis> {
  return apiRequest('/api/jobs/analyze', {
    method: 'POST',
    body: payload,
    getIdToken,
  });
}
