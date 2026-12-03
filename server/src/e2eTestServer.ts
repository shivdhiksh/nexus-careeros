import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import type {
  AIProvider,
  GroundedSearchRequest,
  StructuredAIRequest,
} from './services/aiProvider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Isolated E2E test server used strictly by Playwright (`playwright.config.ts`).
 * Never shipped or invoked in production (`server/src/index.ts`).
 */
const e2eAIProvider: AIProvider = {
  isGeminiConfigured: () => true,
  isNemotronConfigured: () => true,
  async generateStructured<T>(req: StructuredAIRequest<T>) {
    if (req.operation === 'profile-analyze') {
      const payload = {
        careerRecommendations: [
          {
            role: 'Backend & Distributed Systems Engineer',
            fitScore: 88,
            rationale: 'Aligned with CSE coursework, Java/SQL skills, and API interests.',
            missingCoreSkills: ['System Design', 'Docker', 'Caching'],
            timelineEstimateWeeks: 12,
            strengthsMatched: ['Java/C++', 'SQL Foundations'],
            alternativePathways: ['Site Reliability Engineering', 'API Platform Engineering'],
          },
          {
            role: 'Cloud Platform Engineer',
            fitScore: 79,
            rationale: 'Strong synergy with Linux, containers, and backend reliability.',
            missingCoreSkills: ['Kubernetes', 'Terraform'],
            timelineEstimateWeeks: 14,
            strengthsMatched: ['System Scripting'],
            alternativePathways: ['DevSecOps Engineer'],
          },
          {
            role: 'Full-Stack TypeScript Engineer',
            fitScore: 74,
            rationale: 'Builds naturally on web UI skills alongside REST backend fundamentals.',
            missingCoreSkills: ['State Management', 'End-to-End Testing'],
            timelineEstimateWeeks: 11,
            strengthsMatched: ['Problem Solving'],
            alternativePathways: ['Product Engineer'],
          },
        ],
        requiredSkillsForTarget: [
          { name: 'Data Structures & Algorithms', level: 'intermediate' },
          { name: 'SQL & Database Design', level: 'intermediate' },
          { name: 'REST APIs & Authentication', level: 'intermediate' },
          { name: 'System Design & Caching', level: 'beginner' },
          { name: 'Docker & Cloud Deployment', level: 'beginner' },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          latencyMs: 14,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'roadmap-generate') {
      const payload = {
        rationale: 'Balanced 90-day progression tailored to 14h/week availability.',
        nodes: [
          {
            id: 'dsa-foundations',
            title: 'DSA Arrays, Hashing & Trees',
            description: 'Build algorithmic problem solving speed for technical interviews.',
            horizon: '30_day',
            weekNumber: 1,
            category: 'fundamentals',
            skillsTargeted: ['Data Structures & Algorithms'],
            estimatedHours: 10,
            dependencies: [],
            status: 'available',
            dailyMissionSteps: [
              { id: 'step-1', label: 'Solve 8 sliding-window and hash map problems', done: false },
              { id: 'step-2', label: 'Implement binary tree traversals cleanly', done: false },
            ],
          },
          {
            id: 'sql-modeling',
            title: 'PostgreSQL Indexing & Transactions',
            description: 'Design normalized schemas and analyze EXPLAIN plans.',
            horizon: '30_day',
            weekNumber: 2,
            category: 'core_skill',
            skillsTargeted: ['SQL & Database Design'],
            estimatedHours: 8,
            dependencies: ['dsa-foundations'],
            status: 'locked',
            dailyMissionSteps: [
              { id: 'step-3', label: 'Write B-tree index benchmark queries', done: false },
            ],
          },
          {
            id: 'auth-rest-api',
            title: 'TypeScript REST API with Zod & Auth',
            description: 'Build production-grade input validation and rate limiting.',
            horizon: '30_day',
            weekNumber: 3,
            category: 'project',
            skillsTargeted: ['REST APIs & Authentication'],
            estimatedHours: 12,
            dependencies: ['sql-modeling'],
            status: 'locked',
            dailyMissionSteps: [
              {
                id: 'step-4',
                label: 'Implement Zod schema middleware and unit tests',
                done: false,
              },
            ],
          },
          {
            id: 'caching-architecture',
            title: 'Redis Caching & Queue Patterns',
            description: 'Design cache-aside and bounded TTL eviction.',
            horizon: '90_day',
            weekNumber: 6,
            category: 'core_skill',
            skillsTargeted: ['System Design & Caching'],
            estimatedHours: 10,
            dependencies: ['auth-rest-api'],
            status: 'locked',
            dailyMissionSteps: [
              { id: 'step-5', label: 'Benchmark cache hit latency improvements', done: false },
            ],
          },
          {
            id: 'cloud-run-docker',
            title: 'Dockerize & Deploy on Cloud Run',
            description: 'Package stateless container with health checks.',
            horizon: '90_day',
            weekNumber: 9,
            category: 'portfolio',
            skillsTargeted: ['Docker & Cloud Deployment'],
            estimatedHours: 8,
            dependencies: ['caching-architecture'],
            status: 'locked',
            dailyMissionSteps: [
              {
                id: 'step-6',
                label: 'Build multi-stage Dockerfile and verify /api/health',
                done: false,
              },
            ],
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          latencyMs: 19,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'roadmap-recalculate') {
      const payload = {
        explanation:
          'Recalculated unfinished milestones for revised weekly hours while keeping all completed milestones intact.',
        verificationNotes: req.preferNemotron
          ? 'Nemotron 3 verified acyclic dependencies and weekly hour feasibility.'
          : undefined,
        unfinishedNodes: [
          {
            id: 'sql-modeling',
            title: 'PostgreSQL Indexing & Transactions',
            description: 'Design normalized schemas and analyze EXPLAIN plans.',
            horizon: '30_day',
            weekNumber: 3,
            category: 'core_skill',
            skillsTargeted: ['SQL & Database Design'],
            estimatedHours: 6,
            dependencies: ['dsa-foundations'],
            status: 'available',
            dailyMissionSteps: [
              { id: 'step-3', label: 'Write B-tree index benchmark queries', done: false },
            ],
          },
          {
            id: 'auth-rest-api',
            title: 'TypeScript REST API with Zod & Auth',
            description: 'Build production-grade input validation and rate limiting.',
            horizon: '30_day',
            weekNumber: 5,
            category: 'project',
            skillsTargeted: ['REST APIs & Authentication'],
            estimatedHours: 10,
            dependencies: ['sql-modeling'],
            status: 'locked',
            dailyMissionSteps: [
              {
                id: 'step-4',
                label: 'Implement Zod schema middleware and unit tests',
                done: false,
              },
            ],
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: req.preferNemotron ? 'nvidia-nemotron' : 'gemini',
          model: req.preferNemotron ? 'nvidia/llama-3.1-nemotron-70b-instruct' : 'gemini-2.5-flash',
          latencyMs: 22,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'projects-recommend') {
      const payload = {
        projects: [
          {
            id: 'proj-rate-limiter',
            title: 'Distributed API Rate Limiter & Telemetry Gateway',
            problemStatement:
              'Build a token-bucket API gateway with Zod validation, Redis-style TTL caching, and latency metrics.',
            targetSkillsAddressed: ['System Design & Caching', 'REST APIs & Authentication'],
            techStack: ['TypeScript', 'Node.js', 'Vitest', 'Docker'],
            difficulty: 'intermediate',
            estimatedWeeks: 3,
            milestones: [
              {
                id: 'pm-1',
                title: 'Core Token Bucket Engine',
                deliverable: 'Unit-tested sliding window & token bucket module',
                completed: false,
              },
              {
                id: 'pm-2',
                title: 'Cloud Run Container Package',
                deliverable: 'Multi-stage Dockerfile with /health endpoint',
                completed: false,
              },
            ],
            githubGuidance: {
              repoStructure: [
                'src/limiter.ts',
                'src/server.ts',
                'tests/limiter.test.ts',
                'Dockerfile',
              ],
              readmeChecklist: [
                'Architecture diagram',
                'Load test benchmark table',
                'Local setup steps',
              ],
              deploymentTarget: 'Google Cloud Run',
            },
          },
          {
            id: 'proj-query-analyzer',
            title: 'PostgreSQL Query Plan Visualizer',
            problemStatement:
              'Parse EXPLAIN ANALYZE JSON outputs to surface sequential scan bottlenecks.',
            targetSkillsAddressed: ['SQL & Database Design'],
            techStack: ['TypeScript', 'React', 'PostgreSQL'],
            difficulty: 'foundation',
            estimatedWeeks: 2,
            milestones: [
              {
                id: 'pm-3',
                title: 'JSON Plan Parser',
                deliverable: 'Typed tree parser',
                completed: false,
              },
              {
                id: 'pm-4',
                title: 'Interactive Bottleneck UI',
                deliverable: 'Accessible tree view',
                completed: false,
              },
            ],
            githubGuidance: {
              repoStructure: ['src/parser.ts', 'src/components/Tree.tsx'],
              readmeChecklist: ['Sample EXPLAIN fixtures', 'Screenshot walkthrough'],
              deploymentTarget: 'Cloud Run / Static Hosting',
            },
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          latencyMs: 16,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'agent-advise') {
      const payload = {
        weeklyFocusSummary:
          'Prioritize finishing SQL indexing benchmarks this week before moving into authenticated REST APIs.',
        topActions: [
          {
            title: 'Complete B-tree index lab',
            whyNow: 'Unlocks the REST API project node immediately.',
            estimatedMinutes: 90,
          },
          {
            title: 'Write 3 Zod schema validation tests',
            whyNow: 'Reduces integration debugging overhead next week.',
            estimatedMinutes: 60,
          },
        ],
        proposedChanges: [
          {
            id: 'patch-e2e-1',
            action: 'add_node',
            rationale:
              'Add a focused 3-hour API Security & Rate Limiting drill before Cloud Run deployment.',
            proposedWeek: 4,
            proposedHours: 3,
            proposedNode: {
              id: 'api-sec-drill',
              title: 'API Security & Rate Limiting Drill',
              description: 'Practice Helmet headers, input limits, and error sanitization.',
              category: 'core_skill',
              estimatedHours: 3,
              weekNumber: 4,
            },
            status: 'pending',
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          latencyMs: 15,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'learn-practice') {
      const payload = {
        questions: [
          {
            id: 'lq-1',
            question:
              'Which index structure minimizes range-scan I/O latency in PostgreSQL OLTP workloads?',
            options: [
              'B-Tree index',
              'Random hash array',
              'Unsorted heap log',
              'XML document node',
            ],
            correctIndex: 0,
            explanation:
              'B-Tree indexes keep sorted key pointers enabling efficient equality and range scans.',
          },
          {
            id: 'lq-2',
            question:
              'Why enforce strict Zod validation at the API boundary before caching or persistence?',
            options: [
              'Only to format error strings',
              'To reject malformed or oversized payloads before touching downstream state',
              'To replace TLS encryption',
              'To avoid database indexing',
            ],
            correctIndex: 1,
            explanation:
              'Boundary schema validation prevents invalid types, unexpected keys, and storage corruption.',
          },
          {
            id: 'lq-3',
            question: 'What prevents cross-user cache contamination in multi-tenant API caches?',
            options: [
              'Global shared prompt hash',
              'Prefixing deterministic cache keys with authenticated user UID',
              'Disabling HTTPS headers',
              'Increasing response timeout',
            ],
            correctIndex: 1,
            explanation:
              'Scoping cache keys by verified Firebase UID guarantees strict tenant isolation.',
          },
        ],
        revisionTip: 'Review EXPLAIN ANALYZE output and practice writing bounded TTL middleware.',
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 12,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'identity-resume') {
      const payload = {
        heuristicCompatibilityScore: 76,
        strengths: [
          'Clear coursework and project foundations in TypeScript, SQL, and Git.',
          'Demonstrated practical REST API implementation discipline.',
        ],
        skillAndExperienceGaps: [
          'Quantified production latency/throughput metrics missing on project bullets.',
          'Containerization and distributed caching evidence needs stronger proof.',
        ],
        roleSpecificImprovements: [
          'Rewrite capstone project bullet to state measured p95 latency reduction or test coverage.',
          'Add architecture decision trade-offs (SQL indexing, Zod validation) under technical skills.',
        ],
        portfolioSuggestions: [
          'Pin 2 well-documented backend repositories with clean README benchmarks.',
        ],
        linkedinGuidance: {
          headlineSuggestion: 'CSE Undergraduate | TypeScript, PostgreSQL & Cloud Backend Builder',
          aboutSummaryChecklist: [
            'Highlight top 2 shipped engineering projects with real problem statements',
            'List verified internship availability window cleanly',
          ],
        },
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 14,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'identity-interview-questions') {
      const payload = {
        questions: [
          {
            id: 'iq-1',
            type: 'technical',
            question:
              'How would you prevent N+1 query bottlenecks in an API serving student roadmaps?',
            focusSkill: 'SQL & Database Design',
          },
          {
            id: 'iq-2',
            type: 'system_design',
            question:
              'Design a per-user rate limiter and quota guard for an LLM-backed educational API.',
            focusSkill: 'System Design & Caching',
          },
          {
            id: 'iq-3',
            type: 'behavioral',
            question:
              'Tell me about a time a failing production test changed your architectural design.',
            focusSkill: 'Engineering Judgment',
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 11,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'identity-interview-evaluate') {
      const payload = {
        heuristicClarityScore: 82,
        strengths: ['Clearly structured root cause analysis and concrete mitigation steps.'],
        improvements: [
          'Quantify latency or throughput trade-offs using specific workload numbers.',
        ],
        modelOutline:
          'State bottleneck -> propose bounded caching / batch query -> quantify verification metric -> explain failure fallback.',
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 13,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    if (req.operation === 'jobs-analyze') {
      const payload = {
        heuristicMatchScore: 74,
        extractedRequiredSkills: ['Node.js', 'SQL & Database Design', 'REST APIs', 'Docker'],
        matchedSkills: ['SQL & Database Design', 'REST APIs'],
        missingSkills: ['Docker'],
        eligibilityAssessment:
          'Strong alignment with core backend requirements based on profile skills; close Docker containerization gap prior to interview loop.',
        preparationPlan: [
          'Containerize one existing Express/PostgreSQL service with multi-stage Dockerfile.',
          'Practice 2 SQL query optimization and rate-limiting system scenarios.',
        ],
        interviewPrepFocus: [
          'REST error handling, input validation, and database transactions',
          'Walk through one deployed GitHub repository architecture end-to-end',
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          latencyMs: 14,
          cacheHit: false,
          fallbackUsed: false,
        },
      };
    }

    throw new Error(`Unexpected operation in E2E server: ${req.operation}`);
  },
  async generateWithSearchGrounding<T>(req: GroundedSearchRequest<T>) {
    const now = new Date().toISOString();
    const isOpportunity = req.userPrompt.includes('opportunities');
    const payload = isOpportunity
      ? {
          summary:
            'Grounded search surfaced official developer programs and student engineering initiatives.',
          eligibilityNote: 'Check official organizing portal for active student eligibility dates.',
        }
      : {
          guidanceSummary:
            'Grounded search recommends official documentation and hands-on reference guides for this skill.',
        };

    return {
      data: req.schema.parse(payload),
      sources: isOpportunity
        ? [
            {
              title: 'Google Summer of Code Official Portal',
              url: 'https://summerofcode.withgoogle.com/',
              retrievedAt: now,
            },
          ]
        : [
            {
              title: 'PostgreSQL Official Indexing Documentation',
              url: 'https://www.postgresql.org/docs/current/indexes.html',
              retrievedAt: now,
            },
          ],
      groundingAvailable: true,
      metrics: {
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        latencyMs: 18,
        cacheHit: false,
        fallbackUsed: false,
        groundingUsed: true,
      },
    };
  },
};

const env = { ...loadEnv(), PORT: 4173, NODE_ENV: 'test' as const };
const { app } = createApp({
  env,
  aiProvider: e2eAIProvider,
  verifyToken: async () => ({ uid: 'e2e-student-uid', isAnonymous: true }),
  clientDistDir: path.resolve(__dirname, '../../client/dist-e2e'),
});

app.listen(4173, '127.0.0.1', () => {
  console.log('[NEXUS-E2E-TEST-SERVER] Ready on http://127.0.0.1:4173');
});
