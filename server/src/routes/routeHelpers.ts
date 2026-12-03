import type { Response } from 'express';
import { z } from 'zod';
import type { UserScopedCache } from '../services/cache.js';

function hasMetricsObject(value: unknown): value is { metrics: Record<string, unknown> } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'metrics' in value &&
    typeof value.metrics === 'object' &&
    value.metrics !== null
  );
}

/**
 * Checks a user-scoped cache entry and immediately sends a normalized `cacheHit: true` response.
 * Returns `true` when the cache satisfied the request.
 */
export function respondIfCached(
  cache: UserScopedCache,
  cacheKey: string,
  res: Response,
): boolean {
  const cached = cache.get(cacheKey);
  if (!hasMetricsObject(cached)) return false;

  res.json({
    ...cached,
    metrics: { ...cached.metrics, cacheHit: true, latencyMs: 1 },
  });
  return true;
}

/** Builds a bounded string Zod schema that gracefully truncates verbose AI prose safely. */
export function boundedString(minLen: number, maxOut: number) {
  return z
    .string()
    .trim()
    .min(minLen)
    .max(4000)
    .transform((s) => (s.length > maxOut ? `${s.slice(0, maxOut - 3).trimEnd()}...` : s));
}
