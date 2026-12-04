import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { AppHttpError } from '../middleware/errorHandler.js';
import {
  classifyProviderFailure,
  extractJsonFromText,
  isPermanentProviderError,
} from '../services/aiErrors.js';
import { UserScopedCache } from '../services/cache.js';
import { TempFileQuotaStore } from '../services/quotaStore.js';

const mockVerifyIdToken = vi.fn();
const mockInitializeApp = vi.fn(() => ({ name: '[DEFAULT]' }));
const mockCert = vi.fn((svc: unknown) => ({ svc }));
const mockGetApps = vi.fn<() => unknown[]>(() => []);

vi.mock('firebase-admin/app', () => ({
  cert: mockCert,
  getApps: mockGetApps,
  initializeApp: mockInitializeApp,
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifyIdToken: mockVerifyIdToken,
  })),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('Server Services, Cache, QuotaStore & Firebase Admin Auth', () => {
  it('enforces LRU eviction, recency refresh, TTL expiry, and clear in UserScopedCache', () => {
    vi.useFakeTimers();
    const cache = new UserScopedCache<string>({ maxEntries: 2, ttlMs: 1_000 });
    const k1 = cache.buildKey('u1', 'ns', { id: 1 });
    const k2 = cache.buildKey('u1', 'ns', { id: 2 });
    const k3 = cache.buildKey('u1', 'ns', { id: 3 });

    cache.set(k1, 'one');
    cache.set(k2, 'two');
    // Touch k1 so k2 becomes least-recently-used
    expect(cache.get(k1)).toBe('one');
    // Re-set k1 overwrite branch
    cache.set(k1, 'one-updated');
    // Inserting k3 evicts k2
    cache.set(k3, 'three');
    expect(cache.get(k2)).toBeUndefined();
    expect(cache.get(k1)).toBe('one-updated');
    expect(cache.size()).toBe(2);

    vi.advanceTimersByTime(1_200);
    expect(cache.get(k1)).toBeUndefined();

    cache.set(k3, 'alive');
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it('persists quota state atomically and handles missing or corrupt tmp files in TempFileQuotaStore', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-quota-test-'));
    const filePath = path.join(tmpDir, 'quota.json');
    const store = new TempFileQuotaStore(filePath);

    expect(store.load()).toBeNull();

    store.save({ dayKey: '2026-12-04', dayCount: 3, minuteTimestamps: [100, 200] });
    expect(store.load()).toEqual({
      dayKey: '2026-12-04',
      dayCount: 3,
      minuteTimestamps: [100, 200],
    });

    fs.writeFileSync(filePath, '{"dayCount": "bad"}', 'utf8');
    expect(store.load()).toBeNull();

    fs.writeFileSync(filePath, '{not-json', 'utf8');
    expect(store.load()).toBeNull();

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts JSON from markdown fences, slices embedded prose, and classifies provider errors', () => {
    expect(extractJsonFromText('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(extractJsonFromText('Preface text [1, 2, 3] trailing')).toEqual([1, 2, 3]);
    expect(() => extractJsonFromText('plain prose with no json')).toThrow(
      'Response did not contain valid JSON.',
    );

    expect(isPermanentProviderError(new Error('HTTP 403 API_KEY_INVALID'))).toBe(true);
    expect(isPermanentProviderError('429 RESOURCE_EXHAUSTED')).toBe(true);
    expect(isPermanentProviderError(new Error('socket hang up'))).toBe(false);

    const existing = new AppHttpError(400, 'CUSTOM', 'Keep existing error');
    expect(classifyProviderFailure('Gemini', existing)).toBe(existing);
    expect(classifyProviderFailure('Gemini', new Error('Request timed out'))).toMatchObject({
      statusCode: 504,
      code: 'AI_TIMEOUT',
    });
    expect(
      classifyProviderFailure('Gemini', new Error('free tier is not available in region')),
    ).toMatchObject({
      statusCode: 502,
      code: 'GEMINI_BILLING_REQUIRED',
    });
    expect(classifyProviderFailure('Gemini', new Error('429 RESOURCE_EXHAUSTED'))).toMatchObject({
      statusCode: 429,
      code: 'AI_QUOTA_EXCEEDED',
    });
    expect(
      classifyProviderFailure('NVIDIA Nemotron', new Error('HTTP 401 UNAUTHENTICATED')),
    ).toMatchObject({
      statusCode: 502,
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(
      classifyProviderFailure('Gemini', new Error('Response did not contain valid JSON.')),
    ).toMatchObject({
      statusCode: 502,
      code: 'AI_PROVIDER_ERROR',
    });
    expect(classifyProviderFailure('Gemini', 'non-error value')).toMatchObject({
      statusCode: 502,
      code: 'AI_PROVIDER_ERROR',
    });
  });

  it('initializes Firebase Admin verifier and rejects oversized tokens in auth middleware', async () => {
    vi.resetModules();
    const { createAuthMiddleware, createFirebaseTokenVerifier } =
      await import('../middleware/auth.js');
    const baseEnv = {
      ...loadEnv(),
      FIREBASE_PROJECT_ID: '',
      FIREBASE_SERVICE_ACCOUNT_JSON: '',
      FIREBASE_AUTH_EMULATOR_HOST: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
    };

    expect(createFirebaseTokenVerifier(baseEnv)).toBeNull();

    const envWithSvc = {
      ...baseEnv,
      FIREBASE_PROJECT_ID: 'nexus-proj',
      FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
        project_id: 'nexus-proj',
        client_email: 'svc@nexus-proj.iam.gserviceaccount.com',
        private_key: '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n',
      }),
    };
    const verifier = createFirebaseTokenVerifier(envWithSvc);
    expect(verifier).not.toBeNull();
    expect(mockInitializeApp).toHaveBeenCalledTimes(1);

    mockVerifyIdToken.mockResolvedValueOnce({
      uid: 'uid-real-1',
      firebase: { sign_in_provider: 'anonymous' },
    });
    if (!verifier) throw new Error('Expected verifier');
    const authUser = await verifier('valid-id-token');
    expect(authUser).toEqual({ uid: 'uid-real-1', isAnonymous: true });

    const mw = createAuthMiddleware(verifier);
    const jsonSpy = vi.fn();
    const statusSpy = vi.fn(() => ({ json: jsonSpy }));
    const nextSpy = vi.fn() as unknown as NextFunction;
    await mw(
      { headers: { authorization: `Bearer ${'x'.repeat(4097)}` } } as unknown as Request,
      { status: statusSpy } as unknown as Response,
      nextSpy,
    );
    expect(statusSpy).toHaveBeenCalledWith(401);
    expect(jsonSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        error: 'UNAUTHORIZED',
        message: 'Invalid authentication token format.',
      }),
    );
  });
});
