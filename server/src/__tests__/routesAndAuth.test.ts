import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import {
  createAuthMiddleware,
  getAuthenticatedUid,
  isFirebaseAdminConfigured,
} from '../middleware/auth.js';
import type { AIProvider } from '../services/aiProvider.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const SAMPLE_PROFILE = {
  fullName: 'Siddharth Nair',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [
    { name: 'TypeScript', level: 'intermediate' },
    { name: 'SQL', level: 'beginner' },
  ],
  interests: ['Distributed Systems'],
  targetCareer: 'Backend & Distributed Systems Engineer',
  secondaryGoals: ['Open Source'],
  weeklyHoursAvailable: 14,
  constraints: ['Semester labs'],
};

const SAMPLE_ROADMAP = {
  id: 'rm-int-1',
  targetCareer: 'Backend & Distributed Systems Engineer',
  horizonDays: 90 as const,
  weeklyHoursBudget: 14,
  nodes: [
    {
      id: 'n1',
      title: 'REST APIs & Auth',
      description: 'Build verified backend routes.',
      horizon: '30_day' as const,
      weekNumber: 1,
      category: 'core_skill' as const,
      skillsTargeted: ['TypeScript'],
      estimatedHours: 8,
      dependencies: [],
      status: 'available' as const,
      dailyMissionSteps: [{ id: 's1', label: 'Add middleware', done: false }],
    },
  ],
  adaptationHistory: [],
  updatedAt: '2026-12-03T10:00:00.000Z',
};

function makeStubProvider(): AIProvider & {
  calls: Array<{ operation: string; preferNemotron?: boolean; userPrompt: string }>;
} {
  const calls: Array<{ operation: string; preferNemotron?: boolean; userPrompt: string }> = [];
  return {
    calls,
    isGeminiConfigured: () => true,
    isNemotronConfigured: () => true,
    async generateStructured(req) {
      calls.push({
        operation: req.operation,
        preferNemotron: req.preferNemotron,
        userPrompt: req.userPrompt,
      });

      const metrics = {
        provider: req.preferNemotron ? ('nvidia-nemotron' as const) : ('gemini' as const),
        model: req.preferNemotron ? 'nemotron-test' : 'gemini-test',
        latencyMs: 12,
        cacheHit: false,
        fallbackUsed: false,
      };

      if (req.operation === 'agent-advise') {
        return {
          data: req.schema.parse({
            weeklyFocusSummary: 'Prioritize REST API auth milestone and SQL indexing.',
            topActions: [
              {
                title: 'Finish Auth Middleware',
                whyNow: 'Unlocks backend node',
                estimatedMinutes: 90,
              },
              { title: 'Run SQL Lab', whyNow: 'Addresses SQL skill gap', estimatedMinutes: 60 },
            ],
            proposedChanges: [
              {
                id: '',
                action: 'adjust_hours',
                targetNodeId: 'n1',
                rationale: 'Align effort with semester lab constraints',
                proposedHours: 10,
                status: 'rejected',
              },
            ],
            verificationSummary: 'Verified cleanly against cross-OS telemetry.',
          }),
          metrics,
        };
      }

      if (req.operation === 'projects-recommend') {
        return {
          data: req.schema.parse({
            projects: [
              {
                id: 'proj-1',
                title: 'Distributed Rate Limiter',
                problemStatement: 'Prevent burst overload across stateless API replicas.',
                targetSkillsAddressed: ['TypeScript', 'Redis'],
                techStack: ['Node.js', 'Redis', 'Docker'],
                difficulty: 'intermediate',
                estimatedWeeks: 4,
                milestones: [
                  {
                    id: 'm1',
                    title: 'Token bucket core',
                    deliverable: 'Unit-tested limiter',
                    completed: false,
                  },
                  {
                    id: 'm2',
                    title: 'Lua atomic script',
                    deliverable: 'Concurrency bench',
                    completed: false,
                  },
                ],
                githubGuidance: {
                  repoStructure: ['src/', 'tests/', 'README.md'],
                  readmeChecklist: ['Architecture diagram', 'Load test stats'],
                  deploymentTarget: 'Render Docker',
                },
              },
              {
                id: 'proj-2',
                title: 'Query Execution Visualizer',
                problemStatement: 'Explain Postgres query plans and missing indexes.',
                targetSkillsAddressed: ['SQL'],
                techStack: ['PostgreSQL', 'Express'],
                difficulty: 'foundation',
                estimatedWeeks: 3,
                milestones: [
                  {
                    id: 'm3',
                    title: 'EXPLAIN parser',
                    deliverable: 'JSON plan tree',
                    completed: false,
                  },
                  { id: 'm4', title: 'Index advisor', deliverable: 'CLI report', completed: false },
                ],
                githubGuidance: {
                  repoStructure: ['src/', 'examples/'],
                  readmeChecklist: ['Before/after latency table', 'Local setup and CLI flags'],
                  deploymentTarget: 'Railway / Docker',
                },
              },
            ],
          }),
          metrics,
        };
      }

      if (req.operation === 'identity-interview-questions') {
        return {
          data: req.schema.parse({
            questions: [
              {
                id: 'q1',
                type: 'technical',
                question: 'How do B-Tree indexes speed up SQL queries?',
                focusSkill: 'SQL',
              },
              {
                id: 'q2',
                type: 'system_design',
                question: 'Design a distributed token-bucket rate limiter.',
                focusSkill: 'System Design',
              },
              {
                id: 'q3',
                type: 'behavioral',
                question: 'Describe debugging a difficult concurrency race.',
                focusSkill: 'Reliability',
              },
            ],
          }),
          metrics,
        };
      }

      if (req.operation === 'identity-interview-evaluate') {
        return {
          data: req.schema.parse({
            heuristicClarityScore: 84,
            strengths: ['Clear trade-off reasoning on atomic increments'],
            improvements: ['Quantify tail-latency budget targets explicitly'],
            modelOutline:
              'Open with requirements -> token-bucket math -> Redis Lua atomicity -> failure modes.',
          }),
          metrics,
        };
      }

      throw new Error(`Unexpected test operation: ${req.operation}`);
    },
    async generateWithSearchGrounding(req) {
      return {
        data: req.schema.parse({
          guidanceSummary: 'Start with official PostgreSQL indexing docs before query tuning labs.',
        }),
        sources: [
          {
            title: 'PostgreSQL Indexes Official Documentation',
            url: 'https://www.postgresql.org/docs/current/indexes.html',
            retrievedAt: '2026-12-03T12:00:00.000Z',
          },
        ],
        groundingAvailable: true,
        metrics: {
          provider: 'gemini',
          model: 'gemini-test',
          latencyMs: 18,
          cacheHit: false,
          fallbackUsed: false,
          groundingUsed: true,
        },
      };
    },
  };
}

describe('Auth Middleware & Previously Undertested Routes Coverage', () => {
  it('validates Firebase admin configuration detection and auth middleware error responses', async () => {
    const baseEnv = {
      ...loadEnv(),
      FIREBASE_PROJECT_ID: '',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      FIREBASE_AUTH_EMULATOR_HOST: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
    };
    expect(isFirebaseAdminConfigured(baseEnv)).toBe(false);
    expect(isFirebaseAdminConfigured({ ...baseEnv, FIREBASE_PROJECT_ID: 'demo-proj' })).toBe(true);
    expect(() => getAuthenticatedUid({} as never)).toThrow(/Authenticated user identity/);

    const appNoAuth = createApp({
      env: { ...baseEnv, NODE_ENV: 'test' },
      aiProvider: makeStubProvider(),
      verifyToken: null,
    }).app;
    const noConfigRes = await request(appNoAuth).post('/api/agent/advise').send({});
    expect(noConfigRes.status).toBe(503);
    expect(noConfigRes.body.error).toBe('FIREBASE_AUTH_UNCONFIGURED');

    const { app } = createApp({
      env: { ...baseEnv, NODE_ENV: 'test' },
      aiProvider: makeStubProvider(),
      verifyToken: async (tok) => {
        if (tok === 'bad') throw new Error('expired');
        return { uid: 'uid-auth-ok', isAnonymous: true };
      },
    });

    const missingHdr = await request(app).post('/api/agent/advise').send({});
    expect(missingHdr.status).toBe(401);

    const emptyToken = await request(app)
      .post('/api/agent/advise')
      .set('Authorization', 'Bearer   ')
      .send({});
    expect(emptyToken.status).toBe(401);

    const badToken = await request(app)
      .post('/api/agent/advise')
      .set('Authorization', 'Bearer bad')
      .send({});
    expect(badToken.status).toBe(401);
    expect(badToken.body.error).toBe('INVALID_TOKEN');

    const mw = createAuthMiddleware(null);
    expect(typeof mw).toBe('function');
  });

  it('serves /api/agent/advise with forced pending proposal statuses and Nemotron toggle', async () => {
    const stub = makeStubProvider();
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: stub,
      verifyToken: async () => ({ uid: 'u-agent', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/agent/advise')
      .set('Authorization', 'Bearer ok')
      .send({
        profile: SAMPLE_PROFILE,
        roadmap: SAMPLE_ROADMAP,
        useVerificationAgent: true,
        crossOsContext: {
          projectsSummary: { total: 1, completedMilestones: 2, topLanguages: ['TypeScript'] },
          learningSummary: { quizAttemptsCount: 1, averageQuizScore: 80, weakSkills: ['SQL'] },
          opportunitiesSummary: { savedCount: 1, titles: ['GSoC'] },
          identitySummary: {
            heuristicResumeScore: 78,
            topGap: 'Caching',
            interviewFeedbackCount: 1,
          },
          applicationsSummary: { total: 1, interviewingCount: 0, targetRoles: ['Backend Intern'] },
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.session.proposedChanges[0].status).toBe('pending');
    expect(res.body.session.proposedChanges[0].id).toMatch(/^patch-/);
    expect(stub.calls[0]?.preferNemotron).toBe(true);
    expect(stub.calls[0]?.userPrompt).toContain('crossOsContext');
  });

  it('serves /api/projects/recommend, /api/github/analyze, /api/identity/interview/*, and /api/learn/resources with caching', async () => {
    const stub = makeStubProvider();
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: stub,
      verifyToken: async () => ({ uid: 'u-multi', isAnonymous: true }),
    });

    // Projects recommend + cache hit
    const p1 = await request(app)
      .post('/api/projects/recommend')
      .set('Authorization', 'Bearer ok')
      .send({ profile: SAMPLE_PROFILE, missingSkills: ['Docker'] });
    const p2 = await request(app)
      .post('/api/projects/recommend')
      .set('Authorization', 'Bearer ok')
      .send({ profile: SAMPLE_PROFILE, missingSkills: ['Docker'] });
    expect(p1.status).toBe(200);
    expect(p1.body.projects).toHaveLength(2);
    expect(p2.body.metrics.cacheHit).toBe(true);

    // Identity interview questions (cached) & evaluate (PII scrubbed)
    const q1 = await request(app)
      .post('/api/identity/interview/questions')
      .set('Authorization', 'Bearer ok')
      .send({ targetCareer: 'Backend Engineer', missingSkills: ['SQL'] });
    const q2 = await request(app)
      .post('/api/identity/interview/questions')
      .set('Authorization', 'Bearer ok')
      .send({ targetCareer: 'Backend Engineer', missingSkills: ['SQL'] });
    expect(q1.status).toBe(200);
    expect(q1.body.questions).toHaveLength(3);
    expect(q2.body.metrics.cacheHit).toBe(true);

    const ev = await request(app)
      .post('/api/identity/interview/evaluate')
      .set('Authorization', 'Bearer ok')
      .send({
        targetCareer: 'Backend Engineer',
        question: 'Design a distributed token-bucket rate limiter.',
        studentAnswer:
          'Reach me at me@example.com — we store tokens atomically in Redis via Lua script.',
      });
    expect(ev.status).toBe(200);
    expect(ev.body.feedback.heuristicClarityScore).toBe(84);
    const evCall = stub.calls.find((c) => c.operation === 'identity-interview-evaluate');
    expect(evCall?.userPrompt).not.toContain('me@example.com');
    expect(evCall?.userPrompt).toContain('[REDACTED_EMAIL]');

    // Learn grounded resources + cache hit
    const lr1 = await request(app)
      .post('/api/learn/resources')
      .set('Authorization', 'Bearer ok')
      .send({ skill: 'SQL', targetCareer: 'Backend Engineer' });
    const lr2 = await request(app)
      .post('/api/learn/resources')
      .set('Authorization', 'Bearer ok')
      .send({ skill: 'SQL', targetCareer: 'Backend Engineer' });
    expect(lr1.status).toBe(200);
    expect(lr1.body.groundingAvailable).toBe(true);
    expect(lr2.body.metrics.cacheHit).toBe(true);

    // GitHub analyze route + repeat cache hit
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const s = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      if (s.endsWith('/repos?sort=updated&per_page=15')) {
        return new Response(
          JSON.stringify([
            {
              name: 'distributed-cache',
              html_url: 'https://github.com/octocat/distributed-cache',
              description: 'TypeScript token bucket and LRU engine',
              language: 'TypeScript',
              stargazers_count: 14,
              updated_at: '2026-12-01T00:00:00Z',
              fork: false,
            },
          ]),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          login: 'octocat',
          html_url: 'https://github.com/octocat',
          public_repos: 1,
        }),
        { status: 200 },
      );
    });

    const gh1 = await request(app)
      .post('/api/github/analyze')
      .set('Authorization', 'Bearer ok')
      .send({ username: 'octocat', targetCareer: 'Backend Engineer', missingSkills: ['Docker'] });
    const gh2 = await request(app)
      .post('/api/github/analyze')
      .set('Authorization', 'Bearer ok')
      .send({ username: 'octocat', targetCareer: 'Backend Engineer', missingSkills: ['Docker'] });
    expect(gh1.status).toBe(200);
    expect(gh1.body.username).toBe('octocat');
    expect(gh2.body.username).toBe('octocat');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
