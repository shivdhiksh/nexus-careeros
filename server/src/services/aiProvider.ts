import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
import type { AIMetrics, GroundingSource } from '@nexus/shared';
import type { AppEnv } from '../config/env.js';
import { AppHttpError, redactSensitiveText } from '../middleware/errorHandler.js';
import {
  classifyProviderFailure,
  extractJsonFromText,
  isPermanentProviderError,
  raceWithAbort,
} from './aiErrors.js';
import { TempFileQuotaStore, type QuotaState, type QuotaStore } from './quotaStore.js';

export { extractJsonFromText, raceWithAbort, TempFileQuotaStore };
export type { QuotaState, QuotaStore };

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

export interface AIProvider {
  isGeminiConfigured(): boolean;
  isNemotronConfigured(): boolean;
  getLastVerifiedInfo?(): { provider: string; at: string } | null;
  generateStructured<T>(req: StructuredAIRequest<T>): Promise<StructuredAIResponse<T>>;
  generateWithSearchGrounding<T>(req: GroundedSearchRequest<T>): Promise<GroundedAIResponse<T>>;
}

const DEFAULT_TIMEOUT_MS = 28_000;
const PRIMARY_ATTEMPT_CAP_MS = 15_000;
const FALLBACK_RESERVE_MIN_MS = 56_000;
const FALLBACK_ATTEMPT_MIN_MS = 38_000;
const SINGLE_PROVIDER_MIN_MS = 30_000;
const MIN_REMAINING_BUDGET_MS = 250;
const MAX_CONCURRENT_AI = 6;
const MAX_NIM_RESPONSE_BYTES = 512_000;
const MAX_GROUNDING_SOURCES = 8;
const ONE_MINUTE_MS = 60_000;

/**
 * Reads an HTTP response body incrementally up to `maxBytes` UTF-8 bytes without buffering
 * unbounded upstream payloads into memory first. Cancels the stream immediately on overflow.
 */
export async function readBoundedUtf8Json<T>(res: Response, maxBytes: number): Promise<T> {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const chunks: string[] = [];
    let totalBytes = 0;

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error('NVIDIA Nemotron response exceeded payload size limit.');
        }
        chunks.push(decoder.decode(value, { stream: true }));
      }
      chunks.push(decoder.decode());
      return JSON.parse(chunks.join('')) as T;
    } finally {
      reader.releaseLock();
    }
  }

  if (typeof res.text === 'function') {
    const rawBody = await res.text();
    if (Buffer.byteLength(rawBody, 'utf8') > maxBytes) {
      throw new Error('NVIDIA Nemotron response exceeded payload size limit.');
    }
    return JSON.parse(rawBody) as T;
  }

  return (await res.json()) as T;
}

interface NemotronChatResponse {
  choices?: Array<{
    message?: { content?: string | null; reasoning_content?: string | null };
  }>;
}

/**
 * Dual-provider structured JSON and Search-grounding orchestrator supporting
 * Google Gemini (primary, atomic RPM/RPD quota enforcement) and NVIDIA Nemotron 3 (fallback).
 */
export class HybridAIProvider implements AIProvider {
  private readonly env: AppEnv;
  private readonly geminiClient: GoogleGenAI | null;
  private readonly timeoutMs: number;
  private readonly quotaStore: QuotaStore | null;
  private quotaState: QuotaState;
  private activeInFlight = 0;
  private lastVerified: { provider: string; at: string } | null = null;

  constructor(env: AppEnv, timeoutMs = DEFAULT_TIMEOUT_MS, quotaStore?: QuotaStore | null) {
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
      (ts) => now - ts < ONE_MINUTE_MS,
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

  private reserveGeminiQuotaWithinBudget(deadlineAt: number): { allowed: true } | { allowed: false; reason: string } {
    this.remainingBudgetMs(deadlineAt);
    return this.reserveGeminiQuota();
  }

  private remainingBudgetMs(deadlineAt: number): number {
    const remaining = deadlineAt - Date.now();
    if (remaining <= MIN_REMAINING_BUDGET_MS) {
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

  private recordVerifiedAndBuildMetrics(
    provider: 'gemini' | 'nvidia-nemotron',
    startedAt: number,
    fallbackReason?: string,
    groundingUsed?: boolean,
  ): AIMetrics {
    this.lastVerified = { provider, at: new Date().toISOString() };
    return {
      provider,
      model: provider === 'gemini' ? this.env.GEMINI_MODEL : this.env.NVIDIA_MODEL,
      latencyMs: Date.now() - startedAt,
      cacheHit: false,
      fallbackUsed: Boolean(fallbackReason),
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(groundingUsed !== undefined ? { groundingUsed } : {}),
    };
  }

  private async runNemotronStructured<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number,
    startedAt: number,
    maxAttemptMs: number,
    fallbackReason?: string,
  ): Promise<StructuredAIResponse<T>> {
    const data = await this.callNemotronWithRetry(req, deadlineAt, maxAttemptMs);
    return {
      data,
      metrics: this.recordVerifiedAndBuildMetrics('nvidia-nemotron', startedAt, fallbackReason),
    };
  }

  private async runGeminiStructuredWithQuota<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number,
    startedAt: number,
    maxAttemptMs: number,
    fallbackReason?: string,
  ): Promise<StructuredAIResponse<T>> {
    const quota = this.reserveGeminiQuotaWithinBudget(deadlineAt);
    if (!quota.allowed) {
      throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
    }
    const data = await this.callGeminiWithRetry(req, deadlineAt, maxAttemptMs);
    return {
      data,
      metrics: this.recordVerifiedAndBuildMetrics('gemini', startedAt, fallbackReason),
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
    const totalBudgetMs = hasSecondaryFallback
      ? this.timeoutMs >= 15_000
        ? Math.max(this.timeoutMs * 2 + 2000, FALLBACK_RESERVE_MIN_MS)
        : this.timeoutMs * 2 + 2000
      : Math.max(this.timeoutMs + 2000, SINGLE_PROVIDER_MIN_MS);
    const deadlineAt = startedAt + totalBudgetMs;
    const primaryAttemptCapMs = hasSecondaryFallback
      ? Math.min(this.timeoutMs, PRIMARY_ATTEMPT_CAP_MS)
      : this.timeoutMs;
    const fallbackAttemptCapMs =
      this.timeoutMs >= 15_000 ? Math.max(this.timeoutMs, FALLBACK_ATTEMPT_MIN_MS) : this.timeoutMs;

    try {
      if (req.preferNemotron) {
        return await this.executeNemotronPreferred(req, deadlineAt, startedAt, primaryAttemptCapMs);
      }

      if (!this.isGeminiConfigured()) {
        if (this.isNemotronConfigured()) {
          return await this.runNemotronStructured(
            req,
            deadlineAt,
            startedAt,
            fallbackAttemptCapMs,
            'GEMINI_API_KEY not configured; served via NVIDIA Nemotron.',
          );
        }
        throw new AppHttpError(
          503,
          'GEMINI_UNCONFIGURED',
          'GEMINI_API_KEY is not configured on the server.',
        );
      }

      const quota = this.reserveGeminiQuotaWithinBudget(deadlineAt);
      if (!quota.allowed) {
        if (this.isNemotronConfigured()) {
          return await this.runNemotronStructured(
            req,
            deadlineAt,
            startedAt,
            fallbackAttemptCapMs,
            `${quota.reason} Routed to NVIDIA Nemotron.`,
          );
        }
        throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);
      }

      try {
        const data = await this.callGeminiWithRetry(req, deadlineAt, primaryAttemptCapMs);
        return {
          data,
          metrics: this.recordVerifiedAndBuildMetrics('gemini', startedAt),
        };
      } catch (err) {
        if (!this.isNemotronConfigured()) throw err;
        console.warn(
          `[AI-FALLBACK] op=${req.operation} Gemini->Nemotron elapsedMs=${String(Date.now() - startedAt)} reason=${redactSensitiveText(err instanceof Error ? err.message : 'failed')}`,
        );
        return await this.runNemotronStructured(
          req,
          deadlineAt,
          startedAt,
          fallbackAttemptCapMs,
          'Primary AI unavailable; seamlessly served via NVIDIA Nemotron.',
        );
      }
    } catch (err) {
      if (err instanceof AppHttpError && err.statusCode === 504) {
        console.warn(
          `[AI-TIMEOUT] op=${req.operation} elapsedMs=${String(Date.now() - startedAt)} msg=${redactSensitiveText(err.message)}`,
        );
      }
      throw err;
    } finally {
      release();
    }
  }

  private async executeNemotronPreferred<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number,
    startedAt: number,
    primaryAttemptCapMs: number,
  ): Promise<StructuredAIResponse<T>> {
    if (!this.isNemotronConfigured()) {
      return this.runGeminiStructuredWithQuota(
        req,
        deadlineAt,
        startedAt,
        this.timeoutMs,
        'NVIDIA_API_KEY not configured; gracefully verified via Gemini.',
      );
    }

    try {
      return await this.runNemotronStructured(req, deadlineAt, startedAt, primaryAttemptCapMs);
    } catch (err) {
      if (!this.isGeminiConfigured()) throw err;
      console.warn(
        `[AI-FALLBACK] op=${req.operation} Nemotron->Gemini reason=${redactSensitiveText(err instanceof Error ? err.message : 'failed')}`,
      );
      return this.runGeminiStructuredWithQuota(
        req,
        deadlineAt,
        startedAt,
        this.timeoutMs,
        'Nemotron fallback: secondary verification unavailable; completed via Gemini.',
      );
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
        if (uri && /^https?:\/\//i.test(uri) && !sources.some((s) => s.url === uri)) {
          sources.push({
            title: (title ?? uri).slice(0, 180),
            url: uri.slice(0, 480),
            retrievedAt,
          });
        }
      }

      const groundedSources = sources.slice(0, MAX_GROUNDING_SOURCES);
      return {
        data: validated,
        sources: groundedSources,
        groundingAvailable: groundedSources.length > 0,
        metrics: this.recordVerifiedAndBuildMetrics(
          'gemini',
          startedAt,
          undefined,
          groundedSources.length > 0,
        ),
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
      const attemptMs = Math.min(maxAttemptMs, this.remainingBudgetMs(deadlineAt));
      if (attempt > 0) {
        const retryQuota = this.reserveGeminiQuotaWithinBudget(deadlineAt);
        if (!retryQuota.allowed) {
          throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', retryQuota.reason);
        }
      }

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
        if (!rawText) throw new Error('Gemini returned an empty response.');

        const result = req.schema.safeParse(extractJsonFromText(rawText));
        if (!result.success) throw new Error('Gemini response failed schema validation.');
        return result.data;
      } catch (err) {
        lastError = err;
        if (isPermanentProviderError(err) || controller.signal.aborted) break;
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
          this.fetchNemotronCompletion(endpoint, req, controller.signal),
          controller,
          attemptMs,
          'NVIDIA Nemotron',
        );
        const msgObj = payload.choices?.[0]?.message;
        const content = msgObj?.content?.trim() || msgObj?.reasoning_content?.trim();
        if (!content) throw new Error('NVIDIA Nemotron returned empty content.');

        const parsed = req.schema.safeParse(extractJsonFromText(content));
        if (!parsed.success) throw new Error('NVIDIA Nemotron output failed schema validation.');
        return parsed.data;
      } catch (err) {
        lastError = err;
        if (isPermanentProviderError(err) || controller.signal.aborted) break;
      }
    }

    throw classifyProviderFailure('NVIDIA Nemotron', lastError);
  }

  private async fetchNemotronCompletion<T>(
    endpoint: string,
    req: StructuredAIRequest<T>,
    signal: AbortSignal,
  ): Promise<NemotronChatResponse> {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.env.NVIDIA_API_KEY}`,
      },
      signal,
      body: JSON.stringify({
        model: this.env.NVIDIA_MODEL,
        temperature: req.temperature ?? 0.2,
        max_tokens: Math.min(Math.max(req.maxOutputTokens ?? 2000, 1600), 2800),
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          {
            role: 'system',
            content: `${req.systemPrompt}\nRespond ONLY with valid JSON matching the requested schema.`,
          },
          { role: 'user', content: req.userPrompt },
        ],
      }),
    });

    if (!res.ok) throw new Error(`NVIDIA NIM returned HTTP ${String(res.status)}`);

    return readBoundedUtf8Json<NemotronChatResponse>(res, MAX_NIM_RESPONSE_BYTES);
  }
}
