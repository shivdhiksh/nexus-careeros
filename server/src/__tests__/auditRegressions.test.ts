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
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'AIzaTestSecret123456',
      NVIDIA_API_KEY: 'nvapi-Secret654321',
    };
    const provider = new HybridAIProvider(env, 2000, null);
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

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
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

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
              dailyMissionSteps: idx < 2 ? [{ id: 's1', label: 'Complete task', done: false }] : [],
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
              {
                topic: 'WebAssembly',
                relevanceNote: 'Growing edge runtime',
                recommendedAction: 'Explore Wasm',
              },
              {
                topic: 'Postgres',
                relevanceNote: 'Core relational engine',
                recommendedAction: 'Practice indexing',
              },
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
    expect(r1.body.roadmap.nodes[2].dailyMissionSteps).toHaveLength(1);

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

  it('NEW-01: aborts NVIDIA response whose headers arrive quickly but body hangs', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: '', NVIDIA_API_KEY: 'nvapi-Secret654321' };
    const provider = new HybridAIProvider(env, 60, null);

    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        text: () => new Promise<string>(() => undefined),
      } as unknown as Response),
    );

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'agent-advise',
        preferNemotron: true,
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toThrow(/timed out/);

    // Subsequent request should still be accepted (slot was released)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const recovered = await provider.generateStructured({
      uid: 'u1',
      operation: 'agent-advise',
      preferNemotron: true,
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
    });
    expect(recovered.data.ok).toBe(true);
    vi.restoreAllMocks();
  });

  it('NEW-02: grounded requests rejected by concurrency guard do not consume Gemini quota', async () => {
    const tmpFile = path.join(os.tmpdir(), `nexus-new02-${String(Date.now())}.json`);
    const store = new TempFileQuotaStore(tmpFile);
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'AIzaTestKey123456',
      NVIDIA_API_KEY: '',
      GEMINI_RPD_LIMIT: 20,
      GEMINI_RPM_LIMIT: 10,
    };
    const provider = new HybridAIProvider(env, 500, store);
    let releaseHold!: () => void;
    const hold = new Promise<void>((r) => {
      releaseHold = r;
    });

    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;
    vi.spyOn(client.models, 'generateContent').mockImplementation(async () => {
      await hold;
      return { text: '{"ok":true}' };
    });

    // Saturate all 6 concurrency slots
    const pending = Array.from({ length: 6 }, () =>
      provider.generateStructured({
        uid: 'u1',
        operation: 'slot',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    );

    const dayCountBefore = store.load()?.dayCount ?? 0;

    await expect(
      provider.generateWithSearchGrounding({
        uid: 'u1',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toMatchObject({ statusCode: 503, code: 'AI_CONCURRENCY_LIMIT' });

    expect(store.load()?.dayCount ?? 0).toBe(dayCountBefore);

    releaseHold();
    await Promise.all(pending);
    fs.rmSync(tmpFile, { force: true });
    vi.restoreAllMocks();
  });

  it('NEW-05: supports recalculation with 0 or 1 unfinished nodes cleanly', async () => {
    vi.useRealTimers();
    let aiCalls = 0;
    const stub: AIProvider = {
      isGeminiConfigured: () => true,
      isNemotronConfigured: () => false,
      async generateStructured(req) {
        aiCalls += 1;
        return {
          data: req.schema.parse({
            unfinishedNodes: [
              {
                id: 'n-last',
                title: 'Final Capstone',
                description: 'Ship and deploy Capstone service.',
                horizon: '30_day',
                weekNumber: 2,
                category: 'project',
                skillsTargeted: ['Docker'],
                estimatedHours: 6,
                dependencies: ['n-done'],
                status: 'available',
                dailyMissionSteps: [{ id: 's2', label: 'Deploy build', done: false }],
              },
            ],
            explanation: 'Updated schedule for single remaining node.',
          }),
          metrics: {
            provider: 'gemini',
            model: 'gemini-3.5-flash-lite',
            latencyMs: 25,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      },
      async generateWithSearchGrounding() {
        throw new Error('Not needed');
      },
    };

    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: stub,
      verifyToken: async () => ({ uid: 'u1', isAnonymous: true }),
    });

    const baseRoadmap = {
      id: 'rm-final',
      targetCareer: 'Backend Engineer',
      horizonDays: 30,
      weeklyHoursBudget: 12,
      adaptationHistory: [],
      updatedAt: '2026-12-03T10:00:00.000Z',
    };

    // Case 1: 0 unfinished nodes (deterministic completion path, 0 AI calls)
    const zeroRes = await request(app)
      .post('/api/roadmap/recalculate')
      .set('Authorization', 'Bearer tok')
      .send({
        profile: SAMPLE_PROFILE,
        existingRoadmap: {
          ...baseRoadmap,
          nodes: [
            {
              id: 'n-done',
              title: 'Done Node',
              description: 'Already finished milestone.',
              horizon: '30_day',
              weekNumber: 1,
              category: 'fundamentals',
              skillsTargeted: ['SQL'],
              estimatedHours: 4,
              dependencies: [],
              status: 'completed',
              completedAt: '2026-12-03T09:00:00.000Z',
              dailyMissionSteps: [{ id: 's1', label: 'Done', done: true }],
            },
          ],
        },
        trigger: 'availability_change',
        changeReason: 'Adjust hours cleanly',
      });
    expect(zeroRes.status).toBe(200);
    expect(aiCalls).toBe(0);
    expect(zeroRes.body.roadmap.nodes).toHaveLength(1);

    // Case 2: 1 unfinished node
    const oneRes = await request(app)
      .post('/api/roadmap/recalculate')
      .set('Authorization', 'Bearer tok')
      .send({
        profile: SAMPLE_PROFILE,
        existingRoadmap: {
          ...baseRoadmap,
          nodes: [
            {
              id: 'n-done',
              title: 'Done Node',
              description: 'Already finished milestone.',
              horizon: '30_day',
              weekNumber: 1,
              category: 'fundamentals',
              skillsTargeted: ['SQL'],
              estimatedHours: 4,
              dependencies: [],
              status: 'completed',
              completedAt: '2026-12-03T09:00:00.000Z',
              dailyMissionSteps: [{ id: 's1', label: 'Done', done: true }],
            },
            {
              id: 'n-last',
              title: 'Final Capstone',
              description: 'Ship and deploy Capstone service.',
              horizon: '30_day',
              weekNumber: 2,
              category: 'project',
              skillsTargeted: ['Docker'],
              estimatedHours: 8,
              dependencies: ['n-done'],
              status: 'available',
              dailyMissionSteps: [{ id: 's2', label: 'Deploy build', done: false }],
            },
          ],
        },
        trigger: 'availability_change',
        changeReason: 'Adjust final project hours',
      });
    expect(oneRes.status).toBe(200);
    expect(aiCalls).toBe(1);
    expect(oneRes.body.roadmap.nodes).toHaveLength(2);
  });

  it('SUP-01: aborts oversized streaming NVIDIA responses incrementally before buffering full payload', async () => {
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: '',
      NVIDIA_API_KEY: 'nvapi-Secret654321',
    };
    const provider = new HybridAIProvider(env, 5000, null);
    let cancelCalls = 0;
    const chunk = new Uint8Array(64 * 1024).fill(97); // 64 KiB of 'a' per pull

    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk);
      },
      cancel() {
        cancelCalls += 1;
      },
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(stream, { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'sup01-stream',
        preferNemotron: true,
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toMatchObject({ statusCode: 502 });

    expect(cancelCalls).toBeGreaterThanOrEqual(1);
    vi.restoreAllMocks();
  });

  it('SUP-02: checks remaining budget before reserving Gemini quota across retries/fallbacks', async () => {
    const tmpFile = path.join(os.tmpdir(), `nexus-sup02-${String(Date.now())}.json`);
    const store = new TempFileQuotaStore(tmpFile);
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'AIzaTestKey123456',
      NVIDIA_API_KEY: 'nvapi-Secret654321',
      GEMINI_RPD_LIMIT: 20,
      GEMINI_RPM_LIMIT: 10,
    };
    const provider = new HybridAIProvider(env, 120, store);
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

    vi.spyOn(client.models, 'generateContent').mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ text: '{"ok":true}' }), 400)),
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                new Response(
                  JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }),
                  {
                    status: 200,
                  },
                ),
              ),
            400,
          ),
        ),
    );

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'sup02-budget',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toMatchObject({ statusCode: 504 });

    // Primary Gemini timeout consumes at most 1 slot; exhausted fallback must not consume a second slot.
    expect(store.load()?.dayCount ?? 0).toBeLessThanOrEqual(1);
    fs.rmSync(tmpFile, { force: true });
    vi.restoreAllMocks();
  });

  it('LIVE-01: falls back from stalled primary Gemini call to NVIDIA within remaining server budget', async () => {
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'AIzaTestKey123456',
      NVIDIA_API_KEY: 'nvapi-Secret654321',
    };
    const provider = new HybridAIProvider(env, 25_000, null);
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

    vi.spyOn(client.models, 'generateContent').mockRejectedValue(
      new Error('429 Resource Exhausted'),
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const res = await provider.generateStructured({
      uid: 'u1',
      operation: 'roadmap-generate',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
      maxOutputTokens: 1900,
    });

    expect(res.data.ok).toBe(true);
    expect(res.metrics.provider).toBe('nvidia-nemotron');
    expect(res.metrics.fallbackUsed).toBe(true);
    vi.restoreAllMocks();
  });

  it('caps combined retry duration per provider phase before falling back cleanly (504 prevention)', async () => {
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'AIzaTestKey123456',
      NVIDIA_API_KEY: 'nvapi-Secret654321',
    };
    const provider = new HybridAIProvider(env, 250, null);
    const client = (
      provider as unknown as {
        geminiClient: { models: { generateContent: () => Promise<unknown> } };
      }
    ).geminiClient;

    // Gemini attempt 1 takes 160ms and returns invalid JSON; total phase cap (250ms) prevents a slow 2nd 250ms attempt
    let geminiCalls = 0;
    vi.spyOn(client.models, 'generateContent').mockImplementation(
      () =>
        new Promise((resolve) => {
          geminiCalls += 1;
          setTimeout(() => resolve({ text: 'invalid-json' }), 160);
        }),
    );
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const t0 = Date.now();
    const res = await provider.generateStructured({
      uid: 'u1',
      operation: 'roadmap-generate',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
    });
    expect(res.data.ok).toBe(true);
    expect(res.metrics.provider).toBe('nvidia-nemotron');
    expect(geminiCalls).toBeLessThanOrEqual(2);
    expect(Date.now() - t0).toBeLessThan(480);
    vi.restoreAllMocks();
  });
});
