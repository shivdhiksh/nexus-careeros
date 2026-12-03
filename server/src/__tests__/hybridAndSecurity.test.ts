import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { HybridAIProvider } from '../services/aiProvider.js';

describe('Hybrid AI Provider (Gemini primary + Nemotron 3 fallback)', () => {
  it('invokes Gemini directly when preferNemotron is false', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: 'test-gemini', NVIDIA_API_KEY: 'test-nvidia' };
    const provider = new HybridAIProvider(env);

    // Spy on internal private methods via prototype or verify fetch is not called for Nemotron
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    // Stub callGeminiWithRetry cleanly for deterministic boundary test
    const proto = Object.getPrototypeOf(provider) as {
      callGeminiWithRetry: <T>() => Promise<T>;
    };
    vi.spyOn(proto, 'callGeminiWithRetry').mockResolvedValue({ ok: true });

    const res = await provider.generateStructured({
      uid: 'u1',
      operation: 'roadmap-generate',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
      preferNemotron: false,
    });

    expect(res.data.ok).toBe(true);
    expect(res.metrics.provider).toBe('gemini');
    expect(res.metrics.fallbackUsed).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('gracefully falls back to Gemini when preferNemotron is true but NVIDIA_API_KEY is missing', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: 'test-gemini', NVIDIA_API_KEY: '' };
    const provider = new HybridAIProvider(env);
    const proto = Object.getPrototypeOf(provider) as {
      callGeminiWithRetry: <T>() => Promise<T>;
    };
    vi.spyOn(proto, 'callGeminiWithRetry').mockResolvedValue({ verified: true });

    const res = await provider.generateStructured({
      uid: 'u1',
      operation: 'roadmap-recalculate',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ verified: z.boolean() }),
      preferNemotron: true,
    });

    expect(res.data.verified).toBe(true);
    expect(res.metrics.provider).toBe('gemini');
    expect(res.metrics.fallbackUsed).toBe(true);
    expect(res.metrics.fallbackReason).toContain('NVIDIA_API_KEY not configured');
    vi.restoreAllMocks();
  });

  it('uses NVIDIA Nemotron when configured and falls back to Gemini if Nemotron errors', async () => {
    const env = { ...loadEnv(), GEMINI_API_KEY: 'test-gemini', NVIDIA_API_KEY: 'test-nvidia' };
    const provider = new HybridAIProvider(env);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ verified: true }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const okRes = await provider.generateStructured({
      uid: 'u1',
      operation: 'agent-advise',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ verified: z.boolean() }),
      preferNemotron: true,
    });
    expect(okRes.metrics.provider).toBe('nvidia-nemotron');
    expect(okRes.metrics.fallbackUsed).toBe(false);
    fetchMock.mockRestore();

    // Now test Nemotron HTTP 500 fallback to Gemini
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Upstream error', { status: 500 }),
    );
    const proto = Object.getPrototypeOf(provider) as {
      callGeminiWithRetry: <T>() => Promise<T>;
    };
    vi.spyOn(proto, 'callGeminiWithRetry').mockResolvedValue({ verified: true });

    const fallbackRes = await provider.generateStructured({
      uid: 'u1',
      operation: 'agent-advise',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ verified: z.boolean() }),
      preferNemotron: true,
    });

    expect(fallbackRes.metrics.provider).toBe('gemini');
    expect(fallbackRes.metrics.fallbackUsed).toBe(true);
    expect(fallbackRes.metrics.fallbackReason).toContain('Nemotron fallback');
    vi.restoreAllMocks();
  });

  it('automatically routes to NVIDIA Nemotron when Gemini hits quota limit', async () => {
    const env = {
      ...loadEnv(),
      GEMINI_API_KEY: 'test-gemini',
      NVIDIA_API_KEY: 'test-nvidia',
      GEMINI_RPM_LIMIT: 1,
      GEMINI_RPD_LIMIT: 20,
    };
    const provider = new HybridAIProvider(env);
    const proto = Object.getPrototypeOf(provider) as {
      callGeminiWithRetry: <T>() => Promise<T>;
    };
    vi.spyOn(proto, 'callGeminiWithRetry').mockResolvedValue({ ok: true });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const first = await provider.generateStructured({
      uid: 'u1',
      operation: 'profile-analyze',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
    });
    expect(first.metrics.provider).toBe('gemini');

    const second = await provider.generateStructured({
      uid: 'u1',
      operation: 'roadmap-generate',
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: z.object({ ok: z.boolean() }),
    });
    expect(second.metrics.provider).toBe('nvidia-nemotron');
    expect(second.metrics.fallbackUsed).toBe(true);
    expect(second.metrics.fallbackReason).toContain('Per-minute Gemini free-tier quota');
    vi.restoreAllMocks();
  });
});

describe('Firestore Security Rules verification', () => {
  it('enforces strict user isolation and default-deny on firestore.rules', () => {
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const rules = fs.readFileSync(rulesPath, 'utf8');

    expect(rules).toContain('request.auth != null && request.auth.uid == userId');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain('request.resource.data.keys().size() <= 30');
    expect(rules).toContain('keys().hasOnly(');
    expect(rules).toContain('match /users/{userId}/learn/{docId}');
    expect(rules).toContain('match /users/{userId}/opportunities/{docId}');
    expect(rules).toContain('match /users/{userId}/identity/{docId}');
    expect(rules).toContain('match /users/{userId}/applications/{docId}');
  });
});
