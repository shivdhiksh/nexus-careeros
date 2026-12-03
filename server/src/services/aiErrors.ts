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
    return (
      parseSliceCandidate(candidate, '{', '}') ??
      parseSliceCandidate(candidate, '[', ']') ??
      (() => {
        throw new Error('Response did not contain valid JSON.');
      })()
    );
  }
}

function parseSliceCandidate(text: string, openChar: string, closeChar: string): unknown {
  const start = text.indexOf(openChar);
  const end = text.lastIndexOf(closeChar);
  if (start === -1 || end <= start) return undefined;
  return JSON.parse(text.slice(start, end + 1));
}

const PERMANENT_MARKERS = [
  'exceeded payload size limit',
  'PERMISSION_DENIED',
  'UNAUTHENTICATED',
  'API_KEY_INVALID',
  'RESOURCE_EXHAUSTED',
  'HTTP 400',
  'HTTP 401',
  'HTTP 403',
  'HTTP 404',
  '429',
  '404',
  '403',
  '401',
] as const;

/** Identifies deterministic 4xx / credential errors that should skip retries and fall back fast. */
export function isPermanentProviderError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return PERMANENT_MARKERS.some((marker) => msg.includes(marker));
}

interface FailureClassificationRule {
  matches: (msg: string, lower: string) => boolean;
  statusCode: number;
  code: string;
  message: (provider: 'Gemini' | 'NVIDIA Nemotron') => string;
}

const CREDENTIAL_OR_MODEL_MARKERS = [
  'PERMISSION_DENIED',
  'UNAUTHENTICATED',
  'API_KEY_INVALID',
  '401',
  '403',
  '404',
] as const;

const FAILURE_RULES: readonly FailureClassificationRule[] = [
  {
    matches: (_m, lower) => lower.includes('aborted') || lower.includes('timed out'),
    statusCode: 504,
    code: 'AI_TIMEOUT',
    message: (p) => `${p} request timed out after exceeding its bounded time budget. Please retry.`,
  },
  {
    matches: (m) => m.includes('free tier is not available'),
    statusCode: 502,
    code: 'GEMINI_BILLING_REQUIRED',
    message: () => 'Gemini API billing/paid tier is required for that project key.',
  },
  {
    matches: (m) => m.includes('429') || m.includes('RESOURCE_EXHAUSTED'),
    statusCode: 429,
    code: 'AI_QUOTA_EXCEEDED',
    message: (p) => `${p} rate or daily quota limit reached.`,
  },
  {
    matches: (m) => CREDENTIAL_OR_MODEL_MARKERS.some((marker) => m.includes(marker)),
    statusCode: 502,
    code: 'AI_PROVIDER_UNAVAILABLE',
    message: (p) => `${p} rejected the configured model or credentials.`,
  },
  {
    matches: (_m, lower) => lower.includes('schema validation') || lower.includes('valid json'),
    statusCode: 502,
    code: 'AI_PROVIDER_ERROR',
    message: (p) => `${p} returned an unexpected response format.`,
  },
];

/** Maps raw Gemini or NVIDIA NIM errors into sanitized, HTTP-classified AppHttpError responses. */
export function classifyProviderFailure(
  providerName: 'Gemini' | 'NVIDIA Nemotron',
  err: unknown,
): AppHttpError {
  if (err instanceof AppHttpError) return err;
  const msg = err instanceof Error ? err.message : '';
  const lower = msg.toLowerCase();
  const matched = FAILURE_RULES.find((rule) => rule.matches(msg, lower));
  if (matched) {
    return new AppHttpError(matched.statusCode, matched.code, matched.message(providerName));
  }
  return new AppHttpError(
    502,
    'AI_PROVIDER_ERROR',
    `${providerName} is temporarily unavailable. Please try again shortly.`,
  );
}
