import { AppHttpError } from '../middleware/errorHandler.js';

/** Races an async provider operation against an AbortController deadline timer. */
export async function raceWithAbort<T>(
  promise: Promise<T>,
  controller: AbortController,
  timeoutMs: number,
  label: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`${label} timed out after ${String(timeoutMs)}ms.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Extracts raw JSON objects or arrays from fenced markdown or mixed LLM prose responses. */
export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    const firstBracket = candidate.indexOf('[');
    const lastBracket = candidate.lastIndexOf(']');
    if (firstBracket !== -1 && lastBracket > firstBracket) {
      return JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
    }
    throw new Error('Response did not contain valid JSON.');
  }
}

/** Identifies deterministic 4xx / credential errors that should skip retries and fall back fast. */
export function isPermanentProviderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('HTTP 400') ||
    msg.includes('HTTP 401') ||
    msg.includes('HTTP 403') ||
    msg.includes('HTTP 404') ||
    msg.includes('429') ||
    msg.includes('404') ||
    msg.includes('403') ||
    msg.includes('401')
  );
}

/** Maps raw Gemini or NVIDIA NIM errors into sanitized, HTTP-classified AppHttpError responses. */
export function classifyProviderFailure(
  providerName: 'Gemini' | 'NVIDIA Nemotron',
  err: unknown,
): AppHttpError {
  if (err instanceof AppHttpError) return err;
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();

  if (lower.includes('aborted') || lower.includes('timed out')) {
    return new AppHttpError(
      504,
      'AI_TIMEOUT',
      `${providerName} request timed out after exceeding its bounded time budget. Please retry.`,
    );
  }
  if (msg.includes('free tier is not available')) {
    return new AppHttpError(
      502,
      'GEMINI_BILLING_REQUIRED',
      'Gemini API billing/paid tier is required for that project key.',
    );
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return new AppHttpError(
      429,
      'AI_QUOTA_EXCEEDED',
      `${providerName} rate or daily quota limit reached.`,
    );
  }
  if (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('UNAUTHENTICATED') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('404')
  ) {
    return new AppHttpError(
      502,
      'AI_PROVIDER_UNAVAILABLE',
      `${providerName} rejected the configured model or credentials.`,
    );
  }
  if (lower.includes('schema validation') || lower.includes('valid json')) {
    return new AppHttpError(
      502,
      'AI_PROVIDER_ERROR',
      `${providerName} returned an unexpected response format.`,
    );
  }
  return new AppHttpError(
    502,
    'AI_PROVIDER_ERROR',
    `${providerName} is temporarily unavailable. Please try again shortly.`,
  );
}
