import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  calculateReadiness,
  normalizeAndValidateRoadmapGraph,
  type AdaptiveRoadmap,
  type RoadmapNode,
} from '@nexus/shared';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createAuthMiddleware } from '../middleware/auth.js';
import {
  HybridAIProvider,
  type AIProvider,
  type GroundedSearchRequest,
  type StructuredAIRequest,
} from '../services/aiProvider.js';
import { UserScopedCache } from '../services/cache.js';

function makeNode(overrides: Partial<RoadmapNode> & { id: string }): RoadmapNode {
  return {
    title: `Milestone ${overrides.id}`,
    description: 'Practice engineering skills systematically.',
    horizon: '90_day',
    weekNumber: 1,
    category: 'core_skill',
    skillsTargeted: ['TypeScript'],
    estimatedHours: 5,
    dependencies: [],
    status: 'available',
    dailyMissionSteps: [{ id: 's1', label: 'Complete drill', done: false }],
    ...overrides,
  };
}

describe('Firebase User Isolation & Auth Boundaries', () => {
  it('isolates cached AI responses strictly per authenticated UID', async () => {
    let aiCallCount = 0;
    const provider: AIProvider = {
      isGeminiConfigured: () => true,
      isNemotronConfigured: () => false,
      async generateStructured<T>(req: StructuredAIRequest<T>) {
        aiCallCount += 1;
        const payload = {
          careerRecommendations: [
            {
              role: `Role for ${req.uid} #${String(aiCallCount)}`,
              fitScore: 85,
              rationale: 'Tailored recommendation grounded in user profile.',
              missingCoreSkills: ['Docker'],
              timelineEstimateWeeks: 10,
            },
            {
              role: `Secondary Role for ${req.uid}`,
              fitScore: 75,
              rationale: 'Backup alignment track for engineering student.',
              missingCoreSkills: ['Kubernetes'],
              timelineEstimateWeeks: 14,
            },
          ],
          requiredSkillsForTarget: [
            { name: 'DSA', level: 'intermediate' },
            { name: 'SQL', level: 'intermediate' },
            { name: 'Node.js', level: 'intermediate' },
            { name: 'Docker', level: 'beginner' },
          ],
        };
        return {
          data: req.schema.parse(payload),
          metrics: {
            provider: 'gemini',
            model: 'gemini-2.5-flash',
            latencyMs: 10,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      },
      async generateWithSearchGrounding<T>(_req: GroundedSearchRequest<T>) {
        throw new Error('Unused');
      },
    };

    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: provider,
      verifyToken: async (tok) => ({ uid: tok, isAnonymous: true }),
      cache: new UserScopedCache({ maxEntries: 50, ttlMs: 60_000 }),
    });

    const profile = {
      fullName: 'Test Student',
      branch: 'CSE',
      yearOfStudy: 3,
      currentSkills: [{ name: 'Java', level: 'intermediate' }],
      interests: ['Backend'],
      targetCareer: 'Backend Engineer',
      secondaryGoals: ['Placements'],
      weeklyHoursAvailable: 12,
      constraints: ['Semester exams'],
    };

    const resUserA1 = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer uid-alpha')
      .send(profile);
    const resUserA2 = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer uid-alpha')
      .send(profile);
    const resUserB = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer uid-beta')
      .send(profile);

    expect(resUserA1.status).toBe(200);
    expect(resUserA2.status).toBe(200);
    expect(resUserB.status).toBe(200);
    expect(resUserA2.body.metrics.cacheHit).toBe(true);
    expect(resUserB.body.metrics.cacheHit).toBe(false);
    expect(resUserB.body.careerRecommendations[0].role).toContain('uid-beta');
    expect(aiCallCount).toBe(2);
  });

  it('rejects expired/invalid tokens and unconfigured Firebase Admin cleanly', async () => {
    const unconfigured = createAuthMiddleware(null);
    const appUnconf = express();
    appUnconf.get('/test', unconfigured, (_req, res) => res.json({ ok: true }));
    const res503 = await request(appUnconf).get('/test');
    expect(res503.status).toBe(503);
    expect(res503.body.error).toBe('FIREBASE_AUTH_UNCONFIGURED');

    const failingAuth = createAuthMiddleware(async () => {
      throw new Error('Token expired');
    });
    const appFail = express();
    appFail.get('/test', failingAuth, (_req, res) => res.json({ ok: true }));
    const res401 = await request(appFail).get('/test').set('Authorization', 'Bearer bad-jwt');
    expect(res401.status).toBe(401);
    expect(res401.body.error).toBe('INVALID_TOKEN');
  });

  it('enforces strict CORS allowlist even when NODE_ENV is production', async () => {
    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'production', CLIENT_ORIGIN: 'https://nexus.example.com' },
      aiProvider: {
        isGeminiConfigured: () => false,
        isNemotronConfigured: () => false,
        generateStructured: async () => {
          throw new Error('Unused');
        },
        generateWithSearchGrounding: async () => {
          throw new Error('Unused');
        },
      },
      verifyToken: async () => ({ uid: 'u1', isAnonymous: true }),
    });

    const blocked = await request(app)
      .get('/api/health')
      .set('Host', 'nexus-api.run.app')
      .set('Origin', 'https://evil.attacker.com');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe('CORS_FORBIDDEN');

    const allowed = await request(app)
      .get('/api/health')
      .set('Host', 'nexus-api.run.app')
      .set('Origin', 'https://nexus-api.run.app');
    expect(allowed.status).toBe(200);
  });
});

describe('Rate Limiting & AI Timeout Resilience', () => {
  it('enforces per-UID rate limits and returns 429 when exceeded', async () => {
    const app = express();
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 2,
      keyGenerator: (req) => req.headers['x-test-uid']?.toString() ?? 'anon',
      message: { error: 'AI_RATE_LIMIT_EXCEEDED', message: 'Quota exceeded' },
    });
    app.post('/ai', limiter, (_req, res) => res.json({ ok: true }));

    expect((await request(app).post('/ai').set('x-test-uid', 'u1')).status).toBe(200);
    expect((await request(app).post('/ai').set('x-test-uid', 'u1')).status).toBe(200);
    const limited = await request(app).post('/ai').set('x-test-uid', 'u1');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('AI_RATE_LIMIT_EXCEEDED');

    // Separate user retains independent quota
    const otherUser = await request(app).post('/ai').set('x-test-uid', 'u2');
    expect(otherUser.status).toBe(200);
  });

  it('aborts slow AI provider calls on timeout and surfaces 502', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: 'fake-key', NVIDIA_API_KEY: '' };
    const provider = new HybridAIProvider(env, 40);
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

    vi.spyOn(client.models, 'generateContent').mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ text: '{"ok":true}' }), 250)),
    );

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'timeout-test',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toThrow(/timed out/);

    vi.restoreAllMocks();
  });
});

describe('Roadmap & Readiness Edge Cases', () => {
  it('breaks multi-node cycles and self-dependencies safely', () => {
    const nodes: RoadmapNode[] = [
      makeNode({ id: 'n1', weekNumber: 1, dependencies: ['n1', 'n3'], status: 'available' }),
      makeNode({ id: 'n2', weekNumber: 2, dependencies: ['n1'], status: 'available' }),
      makeNode({ id: 'n3', weekNumber: 3, dependencies: ['n2'], status: 'available' }),
    ];

    const res = normalizeAndValidateRoadmapGraph(nodes, 10);
    expect(res.prunedDanglingDependencies).toContain('n1->n1');
    expect(res.removedCycles.length).toBeGreaterThanOrEqual(1);
    expect(res.totalEstimatedHours).toBe(15);
    expect(res.estimatedCompletionWeeks).toBe(2);
  });

  it('computes 100% milestone progress and advances nextBestStep when all nodes complete', () => {
    const roadmap: AdaptiveRoadmap = {
      id: 'rm-done',
      targetCareer: 'Backend Engineer',
      horizonDays: 30,
      weeklyHoursBudget: 12,
      nodes: [
        makeNode({
          id: 'n1',
          status: 'completed',
          dailyMissionSteps: [{ id: 's1', label: 'Done', done: true }],
        }),
      ],
      adaptationHistory: [],
      updatedAt: '2026-12-03T00:00:00.000Z',
    };

    const readiness = calculateReadiness({
      profile: {
        targetCareer: 'Backend Engineer',
        weeklyHoursAvailable: 12,
        currentSkills: [],
        requiredSkillsForTarget: [{ name: 'SQL', level: 'beginner' }],
      },
      roadmap,
      projects: [],
    });

    expect(readiness.components.milestoneProgress.score).toBe(100);
    expect(readiness.nextBestStep.title).toContain('Capstone Portfolio');
  });
});
