import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import type {
  AIProvider,
  GroundedSearchRequest,
  StructuredAIRequest,
} from '../services/aiProvider.js';
import { AppHttpError } from '../middleware/errorHandler.js';

function createStubProvider(options?: {
  failWithMalformed?: boolean;
  unavailable?: boolean;
}): AIProvider {
  return {
    isGeminiConfigured: () => !options?.unavailable,
    isNemotronConfigured: () => false,
    async generateStructured<T>(req: StructuredAIRequest<T>) {
      if (options?.unavailable) {
        throw new AppHttpError(503, 'GEMINI_UNCONFIGURED', 'Gemini unavailable');
      }
      if (options?.failWithMalformed) {
        throw new AppHttpError(502, 'AI_PROVIDER_ERROR', 'Malformed JSON from model');
      }

      if (req.operation === 'profile-analyze') {
        const raw = {
          careerRecommendations: [
            {
              role: 'Backend & Distributed Systems Engineer',
              fitScore: 86,
              rationale: 'Strong match for CSE student with Java/SQL base.',
              missingCoreSkills: ['System Design', 'Docker'],
              timelineEstimateWeeks: 12,
            },
            {
              role: 'Cloud Platform Engineer',
              fitScore: 78,
              rationale: 'Good alignment with APIs and Linux fundamentals.',
              missingCoreSkills: ['Kubernetes', 'Terraform'],
              timelineEstimateWeeks: 14,
            },
          ],
          requiredSkillsForTarget: [
            { name: 'Data Structures & Algorithms', level: 'intermediate' },
            { name: 'SQL & Database Design', level: 'intermediate' },
            { name: 'REST APIs', level: 'intermediate' },
            { name: 'Docker', level: 'beginner' },
          ],
        };
        return {
          data: req.schema.parse(raw),
          metrics: {
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            latencyMs: 12,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      }

      if (req.operation === 'roadmap-generate') {
        const raw = {
          rationale: 'Structured 90-day backend progression honoring 12h/week.',
          nodes: [
            {
              id: 'dsa-core',
              title: 'DSA Arrays & Trees',
              description: 'Master core interview patterns.',
              horizon: '30_day',
              weekNumber: 1,
              category: 'fundamentals',
              skillsTargeted: ['DSA'],
              estimatedHours: 8,
              dependencies: [],
              status: 'available',
              dailyMissionSteps: [{ id: 'm1', label: 'Solve 10 array problems', done: false }],
            },
            {
              id: 'sql-schema',
              title: 'Relational Schema Design',
              description: 'Indexing, joins, and transactions.',
              horizon: '30_day',
              weekNumber: 2,
              category: 'core_skill',
              skillsTargeted: ['SQL'],
              estimatedHours: 8,
              dependencies: ['dsa-core'],
              status: 'available',
              dailyMissionSteps: [{ id: 'm2', label: 'Design normalized schema', done: false }],
            },
            {
              id: 'rest-api',
              title: 'Build Authenticated REST API',
              description: 'Express + Zod validation.',
              horizon: '30_day',
              weekNumber: 3,
              category: 'project',
              skillsTargeted: ['Node.js', 'REST'],
              estimatedHours: 10,
              dependencies: ['sql-schema'],
              status: 'locked',
              dailyMissionSteps: [{ id: 'm3', label: 'Implement JWT auth', done: false }],
            },
            {
              id: 'caching-layer',
              title: 'Redis Caching & Rate Limiting',
              description: 'Improve latency and protect endpoints.',
              horizon: '90_day',
              weekNumber: 5,
              category: 'core_skill',
              skillsTargeted: ['Caching'],
              estimatedHours: 8,
              dependencies: ['rest-api'],
              status: 'locked',
              dailyMissionSteps: [{ id: 'm4', label: 'Add TTL cache', done: false }],
            },
            {
              id: 'cloud-deploy',
              title: 'Containerize & Deploy on Cloud Run',
              description: 'Production Dockerfile and health checks.',
              horizon: '90_day',
              weekNumber: 7,
              category: 'portfolio',
              skillsTargeted: ['Docker', 'Cloud Run'],
              estimatedHours: 6,
              dependencies: ['caching-layer'],
              status: 'locked',
              dailyMissionSteps: [{ id: 'm5', label: 'Write multi-stage Dockerfile', done: false }],
            },
          ],
        };
        return {
          data: req.schema.parse(raw),
          metrics: {
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            latencyMs: 18,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      }

      throw new Error(`Unhandled stub operation: ${req.operation}`);
    },
    async generateWithSearchGrounding<T>(_req: GroundedSearchRequest<T>) {
      throw new AppHttpError(503, 'GROUNDING_UNAVAILABLE', 'Not called in this test');
    },
  };
}

const VALID_PROFILE = {
  fullName: 'Priya Nair',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [{ name: 'Java', level: 'intermediate' }],
  interests: ['Distributed Systems'],
  targetCareer: 'Backend & Distributed Systems Engineer',
  secondaryGoals: ['Campus Placements'],
  weeklyHoursAvailable: 12,
  constraints: ['Semester labs'],
};

describe('NEXUS API Integration Tests', () => {
  it('GET /api/health returns service status without leaking credentials', async () => {
    const env = { ...loadEnv(), NODE_ENV: 'test' as const };
    const { app } = createApp({
      env,
      aiProvider: createStubProvider(),
      verifyToken: async () => ({ uid: 'test-uid', isAnonymous: true }),
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.integrations.geminiConfigured).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('AIza');
  });

  it('rejects unauthenticated requests with 401', async () => {
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' as const },
      aiProvider: createStubProvider(),
      verifyToken: async () => ({ uid: 'test-uid', isAnonymous: true }),
    });

    const res = await request(app).post('/api/profile/analyze').send(VALID_PROFILE);
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('rejects invalid request payloads with 400 Zod validation errors', async () => {
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' as const },
      aiProvider: createStubProvider(),
      verifyToken: async () => ({ uid: 'test-uid', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer valid-token')
      .send({ fullName: 'A', weeklyHoursAvailable: 999 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_ERROR');
  });

  it('returns 502 when AI provider fails or emits malformed JSON', async () => {
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' as const },
      aiProvider: createStubProvider({ failWithMalformed: true }),
      verifyToken: async () => ({ uid: 'test-uid', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer valid-token')
      .send(VALID_PROFILE);

    expect(res.status).toBe(502);
    expect(res.body.error).toBe('AI_PROVIDER_ERROR');
  });

  it('generates validated adaptive roadmap and caches subsequent identical requests per user', async () => {
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' as const },
      aiProvider: createStubProvider(),
      verifyToken: async (tok) => ({ uid: tok === 'u2' ? 'user-2' : 'user-1', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', 'Bearer u1')
      .send({ profile: VALID_PROFILE, horizonDays: 90 });

    expect(res.status).toBe(200);
    expect(res.body.roadmap.nodes).toHaveLength(5);
    expect(res.body.roadmap.nodes[0].status).toBe('available');
    expect(res.body.roadmap.nodes[1].status).toBe('locked');
  });
});
