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

const DEFAULT_TIMEOUT_MS = 22_000;
const PRIMARY_ATTEMPT_CAP_MS = 14_000;
const FALLBACK_RESERVE_MIN_MS = 42_000;
const FALLBACK_ATTEMPT_MIN_MS = 26_000;
const SINGLE_PROVIDER_MIN_MS = 26_000;
const MIN_REMAINING_BUDGET_MS = 250;
const MAX_CONCURRENT_AI = 6;
const MAX_NIM_RESPONSE_BYTES = 512_000;
const MAX_GROUNDING_SOURCES = 8;
const ONE_MINUTE_MS = 60_000;

async function readStreamChunksBounded(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  maxBytes: number,
): Promise<string> {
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
    return chunks.join('');
  } finally {
    reader.releaseLock();
  }
}

/**
 * Reads an HTTP response body incrementally up to `maxBytes` UTF-8 bytes without buffering
 * unbounded upstream payloads into memory first. Cancels the stream immediately on overflow.
 */
export async function readBoundedUtf8Json<T>(res: Response, maxBytes: number): Promise<T> {
  if (res.body && typeof res.body.getReader === 'function') {
    const raw = await readStreamChunksBounded(res.body.getReader(), maxBytes);
    return JSON.parse(raw) as T;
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

interface GroundingChunk {
  web?: { uri?: string; title?: string };
}

function toGroundingSource(
  chunk: GroundingChunk,
  seenUrls: Set<string>,
  retrievedAt: string,
): GroundingSource | null {
  const uri = chunk.web?.uri;
  if (!uri || !/^https?:\/\//i.test(uri) || seenUrls.has(uri)) return null;
  seenUrls.add(uri);
  return {
    title: (chunk.web?.title ?? uri).slice(0, 180),
    url: uri.slice(0, 480),
    retrievedAt,
  };
}

function extractGroundingSources(
  candidates: Array<{ groundingMetadata?: { groundingChunks?: GroundingChunk[] } }>,
): GroundingSource[] {
  const sources: GroundingSource[] = [];
  const seenUrls = new Set<string>();
  const retrievedAt = new Date().toISOString();
  const chunks = candidates[0]?.groundingMetadata?.groundingChunks ?? [];

  for (const chunk of chunks) {
    const source = toGroundingSource(chunk, seenUrls, retrievedAt);
    if (!source) continue;
    sources.push(source);
    if (sources.length >= MAX_GROUNDING_SOURCES) break;
  }
  return sources;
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
    this.geminiClient = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;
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

  private getMinRemainingBudgetMs(): number {
    return this.timeoutMs >= 1_000 ? MIN_REMAINING_BUDGET_MS : 5;
  }

  private reserveGeminiQuotaWithinBudget(
    deadlineAt: number,
  ): { allowed: true } | { allowed: false; reason: string } {
    this.remainingBudgetMs(deadlineAt);
    return this.reserveGeminiQuota();
  }

  private remainingBudgetMs(deadlineAt: number): number {
    const remaining = deadlineAt - Date.now();
    if (remaining <= this.getMinRemainingBudgetMs()) {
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

  private computeAttemptBudgets(preferNemotron?: boolean): {
    totalBudgetMs: number;
    primaryAttemptCapMs: number;
    fallbackAttemptCapMs: number;
  } {
    const hasSecondary = preferNemotron ? this.isGeminiConfigured() : this.isNemotronConfigured();
    if (!hasSecondary) {
      return {
        totalBudgetMs: Math.max(this.timeoutMs + 2000, SINGLE_PROVIDER_MIN_MS),
        primaryAttemptCapMs: this.timeoutMs,
        fallbackAttemptCapMs: this.timeoutMs,
      };
    }
    const baseTotal = this.timeoutMs * 2 + 2000;
    return {
      totalBudgetMs:
        this.timeoutMs >= 15_000 ? Math.max(baseTotal, FALLBACK_RESERVE_MIN_MS) : baseTotal,
      primaryAttemptCapMs: Math.min(this.timeoutMs, PRIMARY_ATTEMPT_CAP_MS),
      fallbackAttemptCapMs:
        this.timeoutMs >= 15_000
          ? Math.max(this.timeoutMs, FALLBACK_ATTEMPT_MIN_MS)
          : this.timeoutMs,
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

  private async executeGeminiPreferred<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number,
    startedAt: number,
    primaryAttemptCapMs: number,
    fallbackAttemptCapMs: number,
  ): Promise<StructuredAIResponse<T>> {
    if (!this.isGeminiConfigured()) {
      if (this.isNemotronConfigured()) {
        return this.runNemotronStructured(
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
        return this.runNemotronStructured(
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
      return { data, metrics: this.recordVerifiedAndBuildMetrics('gemini', startedAt) };
    } catch (err) {
      if (!this.isNemotronConfigured()) throw err;
      const reason = redactSensitiveText(err instanceof Error ? err.message : 'failed');
      console.warn(
        `[AI-FALLBACK] op=${req.operation} Gemini->Nemotron elapsedMs=${String(Date.now() - startedAt)} reason=${reason}`,
      );
      return this.runNemotronStructured(
        req,
        deadlineAt,
        startedAt,
        fallbackAttemptCapMs,
        'Primary AI unavailable; seamlessly served via NVIDIA Nemotron.',
      );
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
      const reason = redactSensitiveText(err instanceof Error ? err.message : 'failed');
      console.warn(`[AI-FALLBACK] op=${req.operation} Nemotron->Gemini reason=${reason}`);
      return this.runGeminiStructuredWithQuota(
        req,
        deadlineAt,
        startedAt,
        this.timeoutMs,
        'Nemotron fallback: secondary verification unavailable; completed via Gemini.',
      );
    }
  }

  /**
   * Executes schema-validated structured inference across Gemini and NVIDIA Nemotron with
   * strict end-to-end deadline budgets, atomic quota accounting, and automatic fallback.
   */
  public async generateStructured<T>(
    req: StructuredAIRequest<T>,
  ): Promise<StructuredAIResponse<T>> {
    const release = this.acquireSlot();
    const startedAt = Date.now();
    const { totalBudgetMs, primaryAttemptCapMs, fallbackAttemptCapMs } = this.computeAttemptBudgets(
      req.preferNemotron,
    );
    const deadlineAt = startedAt + totalBudgetMs;

    try {
      return req.preferNemotron
        ? await this.executeNemotronPreferred(req, deadlineAt, startedAt, primaryAttemptCapMs)
        : await this.executeGeminiPreferred(
            req,
            deadlineAt,
            startedAt,
            primaryAttemptCapMs,
            fallbackAttemptCapMs,
          );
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

  private invokeGeminiContent(params: {
    userPrompt: string;
    systemPrompt: string;
    controller: AbortController;
    timeoutMs: number;
    label: string;
    useSearchGrounding?: boolean;
    temperature: number;
    maxOutputTokens: number;
  }) {
    if (!this.geminiClient) {
      throw new AppHttpError(
        503,
        'GEMINI_UNCONFIGURED',
        'GEMINI_API_KEY is not configured on the server.',
      );
    }
    return raceWithAbort(
      this.geminiClient.models.generateContent({
        model: this.env.GEMINI_MODEL,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemPrompt,
          ...(params.useSearchGrounding
            ? { tools: [{ googleSearch: {} }] }
            : { responseMimeType: 'application/json' }),
          temperature: params.temperature,
          maxOutputTokens: params.maxOutputTokens,
          abortSignal: params.controller.signal,
        },
      }),
      params.controller,
      params.timeoutMs,
      params.label,
    );
  }

  /**
   * Runs Gemini Search-grounded retrieval with per-slot concurrency gating, atomic quota
   * reservation, and deduplicated HTTPS grounding citation extraction.
   */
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
      if (!quota.allowed) throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', quota.reason);

      const response = await this.invokeGeminiContent({
        userPrompt: req.userPrompt,
        systemPrompt: req.systemPrompt,
        controller,
        timeoutMs: this.timeoutMs,
        label: 'Gemini grounded search',
        useSearchGrounding: true,
        temperature: 0.2,
        maxOutputTokens: 1600,
      });

      const data = req.schema.parse(extractJsonFromText(response.text ?? ''));
      const sources = extractGroundingSources(response.candidates ?? []);
      return {
        data,
        sources,
        groundingAvailable: sources.length > 0,
        metrics: this.recordVerifiedAndBuildMetrics(
          'gemini',
          startedAt,
          undefined,
          sources.length > 0,
        ),
      };
    } catch (err) {
      throw classifyProviderFailure('Gemini', err);
    } finally {
      release();
    }
  }

  private async executeSingleGeminiAttempt<T>(
    req: StructuredAIRequest<T>,
    attemptMs: number,
    controller: AbortController,
  ): Promise<T> {
    const response = await this.invokeGeminiContent({
      userPrompt: req.userPrompt,
      systemPrompt: req.systemPrompt,
      controller,
      timeoutMs: attemptMs,
      label: 'Gemini structured generation',
      temperature: req.temperature ?? 0.25,
      maxOutputTokens: req.maxOutputTokens ?? 3200,
    });
    const rawText = response.text;
    if (!rawText) throw new Error('Gemini returned an empty response.');
    const result = req.schema.safeParse(extractJsonFromText(rawText));
    if (!result.success) throw new Error('Gemini response failed schema validation.');
    return result.data;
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

    const phaseDeadlineAt = Math.min(deadlineAt, Date.now() + maxAttemptMs);
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptMs = this.remainingBudgetMs(phaseDeadlineAt);
      if (attempt > 0) {
        const retryQuota = this.reserveGeminiQuotaWithinBudget(phaseDeadlineAt);
        if (!retryQuota.allowed)
          throw new AppHttpError(429, 'GEMINI_QUOTA_REACHED', retryQuota.reason);
      }

      const controller = new AbortController();
      try {
        return await this.executeSingleGeminiAttempt(req, attemptMs, controller);
      } catch (err) {
        lastError = err;
        if (isPermanentProviderError(err) || controller.signal.aborted) break;
      }
    }
    throw classifyProviderFailure('Gemini', lastError);
  }

  private async executeSingleNemotronAttempt<T>(
    endpoint: string,
    req: StructuredAIRequest<T>,
    attemptMs: number,
    controller: AbortController,
  ): Promise<T> {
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
  }

  private async callNemotronWithRetry<T>(
    req: StructuredAIRequest<T>,
    deadlineAt: number = Date.now() + this.timeoutMs,
    maxAttemptMs: number = this.timeoutMs,
  ): Promise<T> {
    const endpoint = `${this.env.NVIDIA_BASE_URL.replace(/\/$/, '')}/chat/completions`;
    const phaseDeadlineAt = Math.min(deadlineAt, Date.now() + maxAttemptMs);
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      const attemptMs = this.remainingBudgetMs(phaseDeadlineAt);
      const controller = new AbortController();
      try {
        return await this.executeSingleNemotronAttempt(endpoint, req, attemptMs, controller);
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
