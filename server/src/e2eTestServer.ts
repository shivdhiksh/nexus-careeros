import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import type { AIProvider, GroundedSearchRequest, StructuredAIRequest } from './services/aiProvider.js';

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
          },
          {
            role: 'Cloud Platform Engineer',
            fitScore: 79,
            rationale: 'Strong synergy with Linux, containers, and backend reliability.',
            missingCoreSkills: ['Kubernetes', 'Terraform'],
            timelineEstimateWeeks: 14,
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
              { id: 'step-4', label: 'Implement Zod schema middleware and unit tests', done: false },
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
              { id: 'step-6', label: 'Build multi-stage Dockerfile and verify /api/health', done: false },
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
              { id: 'step-4', label: 'Implement Zod schema middleware and unit tests', done: false },
            ],
          },
        ],
      };
      return {
        data: req.schema.parse(payload),
        metrics: {
          provider: req.preferNemotron ? 'nvidia-nemotron' : 'gemini',
          model: req.preferNemotron
            ? 'nvidia/llama-3.1-nemotron-70b-instruct'
            : 'gemini-2.5-flash',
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
              repoStructure: ['src/limiter.ts', 'src/server.ts', 'tests/limiter.test.ts', 'Dockerfile'],
              readmeChecklist: ['Architecture diagram', 'Load test benchmark table', 'Local setup steps'],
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
              { id: 'pm-3', title: 'JSON Plan Parser', deliverable: 'Typed tree parser', completed: false },
              { id: 'pm-4', title: 'Interactive Bottleneck UI', deliverable: 'Accessible tree view', completed: false },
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
            rationale: 'Add a focused 3-hour API Security & Rate Limiting drill before Cloud Run deployment.',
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

    throw new Error(`Unexpected operation in E2E server: ${req.operation}`);
  },
  async generateWithSearchGrounding<T>(_req: GroundedSearchRequest<T>) {
    throw new Error('Not needed in offline E2E');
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
