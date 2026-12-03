import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { HybridAIProvider, TempFileQuotaStore, type AIProvider } from '../services/aiProvider.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const SAMPLE_PROFILE = {
  fullName: 'Riya Verma',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [{ name: 'Java', level: 'intermediate' }],
  interests: ['Cloud'],
  targetCareer: 'Backend Engineer',
  secondaryGoals: ['Placements'],
  weeklyHoursAvailable: 12,
  constraints: ['Semester labs'],
};

describe('Audit Bug Report Regressions (B-01, H-01..H-03, M-07, M-08, L-01)', () => {
  it('B-01 & M-08: classifies fallback failure as 502 (never 500) and redacts secrets in logs/responses', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: 'AIzaTestSecret123456', NVIDIA_API_KEY: 'nvapi-Secret654321' };
    const provider = new HybridAIProvider(env, 2000, null);
    const client = (provider as unknown as {
      geminiClient: { models: { generateContent: () => Promise<unknown> } };
    }).geminiClient;

    vi.spyOn(client.models, 'generateContent').mockRejectedValue(
      new Error('Upstream failed using key AIzaFakeLeakSecret99999'),
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Not found', { status: 404 }));

    const { app } = createApp({
      env: { ...env, NODE_ENV: 'production' },
      aiProvider: provider,
      verifyToken: async () => ({ uid: 'u1', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/profile/analyze')
      .set('Authorization', 'Bearer tok')
      .send(SAMPLE_PROFILE);

    expect(res.status).toBe(502);
    expect(res.body.error).toBe('AI_PROVIDER_UNAVAILABLE');
    expect(res.body.requestId).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain('AIza');
    expect(JSON.stringify(res.body)).not.toContain('nvapi-');
    // H-03: permanent 404 on NVIDIA must NOT retry twice
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('H-01: accounts for grounded search and Nemotron fallback-to-Gemini against quota', async () => {
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'test-key',
      NVIDIA_API_KEY: '',
      GEMINI_RPD_LIMIT: 1,
      GEMINI_RPM_LIMIT: 5,
    };
    const provider = new HybridAIProvider(env, 2000, null);
    const client = (provider as unknown as {
      geminiClient: { models: { generateContent: () => Promise<unknown> } };
    }).geminiClient;

    vi.spyOn(client.models, 'generateContent').mockResolvedValue({
      text: JSON.stringify({
        summary: 'Current backend trends.',
        trends: [
          { topic: 'Go', relevanceNote: 'High cloud adoption', recommendedAction: 'Learn Go' },
          { topic: 'Postgres', relevanceNote: 'Core DB', recommendedAction: 'Practice SQL' },
        ],
      }),
      candidates: [],
    });

    const ok = await provider.generateWithSearchGrounding({
      uid: 'u1',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({
        summary: z.string(),
        trends: z.array(
          z.object({ topic: z.string(), relevanceNote: z.string(), recommendedAction: z.string() }),
        ),
      }),
    });
    expect(ok.metrics.provider).toBe('gemini');

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'agent',
        preferNemotron: true,
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toThrow(/Daily Gemini free-tier quota/);
  });

  it('H-02: persists quota state across provider restarts via TempFileQuotaStore', async () => {
    const tmpFile = path.join(os.tmpdir(), `nexus-quota-test-${String(Date.now())}.json`);
    const store1 = new TempFileQuotaStore(tmpFile);
    const env = { ...loadEnv(), GEMINI_API_KEY: 'k', NVIDIA_API_KEY: '', GEMINI_RPD_LIMIT: 1 };
    const p1 = new HybridAIProvider(env, 2000, store1);
    const proto1 = Object.getPrototypeOf(p1) as { callGeminiWithRetry: <T>() => Promise<T> };
    vi.spyOn(proto1, 'callGeminiWithRetry').mockResolvedValue({ ok: true });

    await p1.generateStructured({
      uid: 'u1',
      operation: 'op',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
    });

    // Simulate process restart with new provider reading same store
    const store2 = new TempFileQuotaStore(tmpFile);
    const p2 = new HybridAIProvider(env, 2000, store2);
    await expect(
      p2.generateStructured({
        uid: 'u1',
        operation: 'op2',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toThrow(/Daily Gemini free-tier quota/);

    fs.rmSync(tmpFile, { force: true });
  });

  it('M-07 & L-01: sets cacheHit on cached roadmaps, supports forceRefresh, and uses dynamic year', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2028-04-10T10:00:00.000Z'));

    let capturedSearchPrompt = '';
    let genCount = 0;
    const stub: AIProvider = {
      isGeminiConfigured: () => true,
      isNemotronConfigured: () => false,
      async generateStructured(req) {
        genCount += 1;
        return {
          data: req.schema.parse({
            rationale: 'Clean 30-day plan.',
            nodes: Array.from({ length: 5 }, (_, idx) => ({
              id: `n-${String(idx + 1)}`,
              title: `Node ${String(idx + 1)}`,
              description: 'Build skills cleanly.',
              horizon: '30_day',
              weekNumber: idx + 1,
              category: 'core_skill',
              skillsTargeted: ['SQL'],
              estimatedHours: 5,
              dependencies: idx === 0 ? [] : [`n-${String(idx)}`],
              status: idx === 0 ? 'available' : 'locked',
              dailyMissionSteps: [{ id: 's1', label: 'Complete task', done: false }],
            })),
          }),
          metrics: {
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            latencyMs: 50,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      },
      async generateWithSearchGrounding(req) {
        capturedSearchPrompt = req.userPrompt;
        return {
          data: req.schema.parse({
            summary: '2028 backend outlook.',
            trends: [
              { topic: 'WebAssembly', relevanceNote: 'Growing edge runtime', recommendedAction: 'Explore Wasm' },
              { topic: 'Postgres', relevanceNote: 'Core relational engine', recommendedAction: 'Practice indexing' },
            ],
          }),
          sources: [],
          groundingAvailable: false,
          metrics: {
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            latencyMs: 30,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      },
    };

    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: stub,
      verifyToken: async () => ({ uid: 'u1', isAnonymous: true }),
    });

    const r1 = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', 'Bearer tok')
      .send({ profile: SAMPLE_PROFILE, horizonDays: 30 });
    expect(r1.status).toBe(200);
    expect(r1.body.metrics.cacheHit).toBe(false);

    const r2 = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', 'Bearer tok')
      .send({ profile: SAMPLE_PROFILE, horizonDays: 30 });
    expect(r2.status).toBe(200);
    expect(r2.body.metrics.cacheHit).toBe(true);
    expect(genCount).toBe(1);

    const r3 = await request(app)
      .post('/api/roadmap/generate')
      .set('Authorization', 'Bearer tok')
      .send({ profile: SAMPLE_PROFILE, horizonDays: 30, forceRefresh: true });
    expect(r3.status).toBe(200);
    expect(r3.body.metrics.cacheHit).toBe(false);
    expect(genCount).toBe(2);

    const intel = await request(app)
      .post('/api/intelligence/live-trends')
      .set('Authorization', 'Bearer tok')
      .send({ targetCareer: 'Backend Engineer', branch: 'CSE' });
    expect(intel.status).toBe(200);
    expect(capturedSearchPrompt).toContain('2028');
  });
});
