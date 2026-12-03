import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { HybridAIProvider, extractJsonFromText } from '../services/aiProvider.js';
import { UserScopedCache } from '../services/cache.js';

describe('extractJsonFromText', () => {
  it('parses JSON wrapped in markdown code fences', () => {
    const parsed = extractJsonFromText('Here is your plan:\n```json\n{"ok":true,"count":3}\n```');
    expect(parsed).toEqual({ ok: true, count: 3 });
  });

  it('throws on non-JSON prose', () => {
    expect(() => extractJsonFromText('Sorry, I cannot complete that request.')).toThrow();
  });
});

describe('UserScopedCache', () => {
  it('isolates cache keys by uid and evicts oldest entry when bounded capacity reached', () => {
    const cache = new UserScopedCache<string>({ maxEntries: 2, ttlMs: 60_000 });
    const k1 = cache.buildKey('user-a', 'roadmap', { career: 'AI' });
    const k2 = cache.buildKey('user-b', 'roadmap', { career: 'AI' });
    const k3 = cache.buildKey('user-c', 'roadmap', { career: 'AI' });

    expect(k1).not.toBe(k2);
    cache.set(k1, 'a');
    cache.set(k2, 'b');
    cache.set(k3, 'c');

    expect(cache.size()).toBe(2);
    expect(cache.get(k1)).toBeUndefined();
    expect(cache.get(k2)).toBe('b');
    expect(cache.get(k3)).toBe('c');
  });
});

describe('HybridAIProvider availability & error paths', () => {
  it('throws 503 when Gemini is unconfigured', async () => {
    const env = loadEnv();
    const provider = new HybridAIProvider({ ...env, GEMINI_API_KEY: '', NVIDIA_API_KEY: '' });

    await expect(
      provider.generateStructured({
        uid: 'u1',
        operation: 'test',
        systemPrompt: 'sys',
        userPrompt: 'usr',
        schema: z.object({ ok: z.boolean() }),
      }),
    ).rejects.toThrow(/GEMINI_API_KEY is not configured/);
  });
});
