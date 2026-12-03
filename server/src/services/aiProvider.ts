import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
import type { AIMetrics, GroundingSource } from '@nexus/shared';
import type { AppEnv } from '../config/env.js';
import { AppHttpError, redactSensitiveText } from '../middleware/errorHandler.js';

export interface StructuredAIRequest<T> {
  uid: string;
  operation: string;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T>;
  preferNemotron?: boolean;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface GroundedSearchRequest<T> {
  uid: string;
  systemPrompt: string;
  userPrompt: string;
  schema: ZodType<T>;
}

export interface StructuredAIResponse<T> {
  data: T;
  metrics: AIMetrics;
}

export interface GroundedAIResponse<T> {
  data: T;
  sources: GroundingSource[];
  groundingAvailable: boolean;
  metrics: AIMetrics;
}

export interface QuotaState {
  dayKey: string;
  dayCount: number;
  minuteTimestamps: number[];
}

export interface QuotaStore {
  load(): QuotaState | null;
  save(state: QuotaState): void;
}

export class TempFileQuotaStore implements QuotaStore {
  private readonly filePath: string;

  constructor(filePath = path.join(os.tmpdir(), 'nexus-gemini-quota.json')) {
    this.filePath = filePath;
  }

  public load(): QuotaState | null {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<QuotaState>;
      if (
        typeof parsed.dayKey === 'string' &&
        typeof parsed.dayCount === 'number' &&
        Array.isArray(parsed.minuteTimestamps)
      ) {
        return {
          dayKey: parsed.dayKey,
          dayCount: parsed.dayCount,
          minuteTimestamps: parsed.minuteTimestamps.filter((t): t is number => typeof t === 'number'),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public save(state: QuotaState): void {
    try {
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Best-effort persistence on single container; never fail inference on tmpfs error
    }
  }
}

export interface AIProvider {
  isGeminiConfigured(): boolean;
  isNemotronConfigured(): boolean;
  getLastVerifiedInfo?(): { provider: string; at: string } | null;
  generateStructured<T>(req: StructuredAIRequest<T>): Promise<StructuredAIResponse<T>>;
  generateWithSearchGrounding<T>(req: GroundedSearchRequest<T>): Promise<GroundedAIResponse<T>>;
}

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

function isPermanentProviderError(err: unknown): boolean {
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

function classifyProviderFailure(providerName: 'Gemini' | 'NVIDIA Nemotron', err: unknown): AppHttpError {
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

const MAX_CONCURRENT_AI = 6;

export class HybridAIProvider implements AIProvider {
  private readonly env: AppEnv;
  private readonly geminiClient: GoogleGenAI | null;
  private readonly timeoutMs: number;
  private readonly quotaStore: QuotaStore | null;
  private quotaState: QuotaState;
  private activeInFlight = 0;
  private lastVerified: { provider: string; at: string } | null = null;

  constructor(env: AppEnv, timeoutMs = 28_000, quotaStore?: QuotaStore | null) {
    this.env = env;
    this.timeoutMs = timeoutMs;
    this.geminiClient = env.GEMINI_API_KEY
      ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
      : null;

    this.quotaStore =
      quotaStore !== undefined
        ? quotaStore
        : env.NODE_ENV === 'test'
          ? null
          : new TempFileQuotaStore();

    const loaded = this.quotaStore?.load();
    const today = new Date().toISOString().slice(0, 10);
    this.quotaState =
      loaded && loaded.dayKey === today
        ? loaded
        : { dayKey: today, dayCount: 0, minuteTimestamps: [] };
  }

  public isGeminiConfigured(): boolean {
    return Boolean(this.geminiClient);
  }

  public isNemotronConfigured(): boolean {
    return Boolean(this.env.NVIDIA_API_KEY);
  }

  public getLastVerifiedInfo(): { provider: string; at: string } | null {
    return this.lastVerified;
  }

  private reserveGeminiQuota(): { allowed: true } | { allowed: false; reason: string } {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    if (this.quotaState.dayKey !== today) {
      this.quotaState = { dayKey: today, dayCount: 0, minuteTimestamps: [] };
    }

    this.quotaState.minuteTimestamps = this.quotaState.minuteTimestamps.filter(
      (ts) => now - ts < 60_000,
    );

    if (this.quotaState.dayCount >= this.env.GEMINI_RPD_LIMIT) {
      return {
        allowed: false,
        reason: `Daily Gemini free-tier quota (${String(this.env.GEMINI_RPD_LIMIT)}/day) reached.`,
      };
    }

    if (this.quotaState.minuteTimestamps.length >= this.env.GEMINI_RPM_LIMIT) {
      return {
        allowed: false,
        reason: `Per-minute Gemini free-tier quota (${String(this.env.GEMINI_RPM_LIMIT)}/min) reached.`,
      };
    }

    this.quotaState.minuteTimestamps.push(now);
    this.quotaState.dayCount += 1;
    this.quotaStore?.save(this.quotaState);
    return { allowed: true };
  }

  private remainingBudgetMs(deadlineAt: number): number {
    const remaining = deadlineAt - Date.now();
    if (remaining <= 250) {
      throw new AppHttpError(
        504,
        'AI_TIMEOUT',
        'AI request exceeded end-to-end processing deadline.',
      );
    }
    return remaining;
  }

  private acquireSlot(): () => void {
    if (this.activeInFlight >= MAX_CONCURRENT_AI) {
      throw new AppHttpError(
        503,
        'AI_CONCURRENCY_LIMIT',
        'AI engine is currently handling peak load. Please retry in a few seconds.',
      );
    }
    this.activeInFlight += 1;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.activeInFlight = Math.max(0, this.activeInFlight - 1);
      }
    };
  }

  public async generateStructured<T>(
    req: StructuredAIRequest<T>,
  ): Promise<StructuredAIResponse<T>> {
    const release = this.acquireSlot();
    const startedAt = Date.now();
    const hasSecondaryFallback = req.preferNemotron
      ? this.isGeminiConfigured()
      : this.isNemotronConfigured();
    const deadlineAt =
      startedAt +
      (hasSecondaryFallback
        ? Math.max(this.timeoutMs * 2 + 2000, 40_000)
        : Math.max(this.timeoutMs + 2000, 30_000));
    const primaryAttemptCapMs = hasSecondaryFallback
      ? Math.min(this.timeoutMs, 18_000)
      : this.timeoutMs;

    try {
      if (req.preferNemotron) {
        if (this.isNemotronConfigured()) {
          try {
            const data = await this.callNemotronWithRetry(
              req,
              deadlineAt,
              primaryAttemptCapMs,
            );
            this.lastVerified = { provider: 'nvidia-nemotron', at: new Date().toISOString() };
            return {
              data,
              metrics: {
                provider: 'nvidia-nemotron',
                model: this.env.NVIDIA_MODEL,
                latencyMs: Date.now() - startedAt,
                cacheHit: false,
                fallbackUsed: false,
              },
            };
          } catch (err) {
            if (!this.isGeminiConfigured()) {
              throw err;
            }
            console.warn(
              `[AI-FALLBACK] op=${req.operation} Nemotron->Gemini reason=${redactSensitiveText(err instanceof Error ? err.message : 'failed')}`,
            );
            const quota = this.reserveGeminiQuota();
            if (!quota.allowed) {
              throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
            }
            const data = await this.callGeminiWithRetry(req, deadlineAt);
            this.lastVerified = { provider: 'gemini', at: new Date().toISOString() };
            return {
              data,
              metrics: {
                provider: 'gemini',
                model: this.env.GEMINI_MODEL,
                latencyMs: Date.now() - startedAt,
                cacheHit: false,
                fallbackUsed: true,
                fallbackReason: 'Nemotron fallback: secondary verification unavailable; completed via Gemini.',
              },
            };
          }
        }

        const quota = this.reserveGeminiQuota();
        if (!quota.allowed) {
          throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
        }
        const data = await this.callGeminiWithRetry(req, deadlineAt);
        this.lastVerified = { provider: 'gemini', at: new Date().toISOString() };
        return {
          data,
          metrics: {
            provider: 'gemini',
            model: this.env.GEMINI_MODEL,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            fallbackUsed: true,
            fallbackReason: 'NVIDIA_API_KEY not configured; gracefully verified via Gemini.',
          },
        };
      }

      if (!this.isGeminiConfigured()) {
        if (this.isNemotronConfigured()) {
          const data = await this.callNemotronWithRetry(req, deadlineAt);
          this.lastVerified = { provider: 'nvidia-nemotron', at: new Date().toISOString() };
          return {
            data,
            metrics: {
              provider: 'nvidia-nemotron',
              model: this.env.NVIDIA_MODEL,
              latencyMs: Date.now() - startedAt,
              cacheHit: false,
              fallbackUsed: true,
              fallbackReason: 'GEMINI_API_KEY not configured; served via NVIDIA Nemotron.',
            },
          };
        }
        throw new AppHttpError(
          503,
          'GEMINI_UNCONFIGURED',
          'GEMINI_API_KEY is not configured on the server.',
        );
      }

      const quota = this.reserveGeminiQuota();
      if (!quota.allowed) {
        if (this.isNemotronConfigured()) {
          const data = await this.callNemotronWithRetry(req, deadlineAt);
          this.lastVerified = { provider: 'nvidia-nemotron', at: new Date().toISOString() };
          return {
            data,
            metrics: {
              provider: 'nvidia-nemotron',
              model: this.env.NVIDIA_MODEL,
              latencyMs: Date.now() - startedAt,
              cacheHit: false,
              fallbackUsed: true,
              fallbackReason: `${quota.reason} Routed to NVIDIA Nemotron.`,
            },
          };
        }
        throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
      }

      try {
        const data = await this.callGeminiWithRetry(req, deadlineAt, primaryAttemptCapMs);
        this.lastVerified = { provider: 'gemini', at: new Date().toISOString() };
        return {
          data,
          metrics: {
            provider: 'gemini',
            model: this.env.GEMINI_MODEL,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            fallbackUsed: false,
          },
        };
      } catch (err) {
        if (this.isNemotronConfigured()) {
          console.warn(
            `[AI-FALLBACK] op=${req.operation} Gemini->Nemotron reason=${redactSensitiveText(err instanceof Error ? err.message : 'failed')}`,
          );
          const data = await this.callNemotronWithRetry(req, deadlineAt);
          this.lastVerified = { provider: 'nvidia-nemotron', at: new Date().toISOString() };
          return {
            data,
            metrics: {
              provider: 'nvidia-nemotron',
              model: this.env.NVIDIA_MODEL,
              latencyMs: Date.now() - startedAt,
              cacheHit: false,
              fallbackUsed: true,
              fallbackReason: 'Primary AI unavailable; seamlessly served via NVIDIA Nemotron.',
            },
          };
        }
        throw err;
      }
    } finally {
      release();
    }
  }

  public async generateWithSearchGrounding<T>(
    req: GroundedSearchRequest<T>,
  ): Promise<GroundedAIResponse<T>> {
    if (!this.geminiClient) {
      throw new AppHttpError(
        503,
        'GEMINI_UNCONFIGURED',
        'GEMINI_API_KEY is not configured on the server.',
      );
    }

    const release = this.acquireSlot();
    const startedAt = Date.now();
    const controller = new AbortController();

    try {
      const quota = this.reserveGeminiQuota();
      if (!quota.allowed) {
        throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
      }

      const response = await raceWithAbort(
        this.geminiClient.models.generateContent({
          model: this.env.GEMINI_MODEL,
          contents: req.userPrompt,
          config: {
            systemInstruction: req.systemPrompt,
            tools: [{ googleSearch: {} }],
            temperature: 0.2,
            maxOutputTokens: 1600,
            abortSignal: controller.signal,
          },
        }),
        controller,
        this.timeoutMs,
        'Gemini grounded search',
      );

      const rawText = response.text ?? '';
      const parsedJson = extractJsonFromText(rawText);
      const validated = req.schema.parse(parsedJson);

      const sources: GroundingSource[] = [];
      const retrievedAt = new Date().toISOString();
      const candidates = response.candidates ?? [];
      const chunks = candidates[0]?.groundingMetadata?.groundingChunks ?? [];

      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        const title = chunk.web?.title;
        if (uri && /^https?:\/\//i.test(uri)) {
          if (!sources.some((s) => s.url === uri)) {
            sources.push({
              title: (title ?? uri).slice(0, 180),
              url: uri.slice(0, 480),
              retrievedAt,
            });
          }
        }
      }

      this.lastVerified = { provider: 'gemini', at: new Date().toISOString() };
      return {
        data: validated,
        sources: sources.slice(0, 8),
        groundingAvailable: sources.length > 0,
        metrics: {
          provider: 'gemini',
          model: this.env.GEMINI_MODEL,
          latencyMs: Date.now() - startedAt,
          cacheHit: false,
          fallbackUsed: false,
          groundingUsed: sources.length > 0,
        },
      };
    } catch (err) {
      throw classifyProviderFailure('Gemini', err);
    } finally {
      release();
    }
  }

  private async callGeminiWithRetry<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number = Date.now() + this.timeoutMs,
    maxAttemptMs: number = this.timeoutMs,
  ): Promise<T> {
    if (!this.geminiClient) {
      throw new AppHttpError(
        503,
        'GEMINI_UNCONFIGURED',
        'GEMINI_API_KEY is not configured on the server.',
      );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        const retryQuota = this.reserveGeminiQuota();
        if (!retryQuota.allowed) {
          throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', retryQuota.reason);
        }
      }

      const attemptMs = Math.min(maxAttemptMs, this.remainingBudgetMs(deadlineAt));
      const controller = new AbortController();

      try {
        const response = await raceWithAbort(
          this.geminiClient.models.generateContent({
            model: this.env.GEMINI_MODEL,
            contents: req.userPrompt,
            config: {
              systemInstruction: req.systemPrompt,
              responseMimeType: 'application/json',
              temperature: req.temperature ?? 0.25,
              maxOutputTokens: req.maxOutputTokens ?? 3200,
              abortSignal: controller.signal,
            },
          }),
          controller,
          attemptMs,
          'Gemini structured generation',
        );

        const rawText = response.text;
        if (!rawText) {
          throw new Error('Gemini returned an empty response.');
        }

        const json = extractJsonFromText(rawText);
        const result = req.schema.safeParse(json);
        if (!result.success) {
          throw new Error('Gemini response failed schema validation.');
        }
        return result.data;
      } catch (err) {
        lastError = err;
        if (isPermanentProviderError(err) || controller.signal.aborted) {
          break;
        }
      }
    }

    throw classifyProviderFailure('Gemini', lastError);
  }

  private async callNemotronWithRetry<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number = Date.now() + this.timeoutMs,
    maxAttemptMs: number = this.timeoutMs,
  ): Promise<T> {
    const endpoint = `${this.env.NVIDIA_BASE_URL.replace(/\/$/, '')}/chat/completions`;
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptMs = Math.min(maxAttemptMs, this.remainingBudgetMs(deadlineAt));
      const controller = new AbortController();

      try {
        const payload = await raceWithAbort(
          (async () => {
            const res = await fetch(endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${this.env.NVIDIA_API_KEY}`,
              },
              signal: controller.signal,
              body: JSON.stringify({
                model: this.env.NVIDIA_MODEL,
                temperature: req.temperature ?? 0.2,
                max_tokens: Math.max(req.maxOutputTokens ?? 2600, 2800),
                chat_template_kwargs: { enable_thinking: false },
                messages: [
                  {
                    role: 'system',
                    content: `${req.systemPrompt}\nRespond ONLY with valid JSON matching the requested schema.`,
                  },
                  {
                    role: 'user',
                    content: req.userPrompt,
                  },
                ],
              }),
            });

            if (!res.ok) {
              throw new Error(`NVIDIA NIM returned HTTP ${String(res.status)}`);
            }

            if (typeof res.text === 'function') {
              const rawBody = await res.text();
              if (rawBody.length > 512_000) {
                throw new Error('NVIDIA Nemotron response exceeded payload size limit.');
              }
              return JSON.parse(rawBody) as {
                choices?: Array<{
                  message?: { content?: string | null; reasoning_content?: string | null };
                }>;
              };
            }

            return (await res.json()) as {
              choices?: Array<{
                message?: { content?: string | null; reasoning_content?: string | null };
              }>;
            };
          })(),
          controller,
          attemptMs,
          'NVIDIA Nemotron',
        );
        const msgObj = payload.choices?.[0]?.message;
        const content = msgObj?.content?.trim() || msgObj?.reasoning_content?.trim();
        if (!content) {
          throw new Error('NVIDIA Nemotron returned empty content.');
        }

        const json = extractJsonFromText(content);
        const parsed = req.schema.safeParse(json);
        if (!parsed.success) {
          throw new Error('NVIDIA Nemotron output failed schema validation.');
        }
        return parsed.data;
      } catch (err) {
        lastError = err;
        if (isPermanentProviderError(err) || controller.signal.aborted) {
          break;
        }
      }
    }

    throw classifyProviderFailure('NVIDIA Nemotron', lastError);
  }
}
