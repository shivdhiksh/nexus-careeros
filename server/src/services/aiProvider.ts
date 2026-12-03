import { GoogleGenAI } from '@google/genai';
import type { ZodType } from 'zod';
import type { AIMetrics, GroundingSource } from '@nexus/shared';
import type { AppEnv } from '../config/env.js';
import { AppHttpError } from '../middleware/errorHandler.js';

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
  generateStructured<T>(req: StructuredAIRequest<T>): Promise<StructuredAIResponse<T>>;
  generateWithSearchGrounding<T>(req: GroundedSearchRequest<T>): Promise<GroundedAIResponse<T>>;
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

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${String(timeoutMs)}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class HybridAIProvider implements AIProvider {
  private readonly env: AppEnv;
  private readonly geminiClient: GoogleGenAI | null;
  private readonly timeoutMs: number;
  private readonly geminiTimestamps: number[] = [];
  private geminiDayCounter: { dayKey: string; count: number } = {
    dayKey: new Date().toISOString().slice(0, 10),
    count: 0,
  };

  constructor(env: AppEnv, timeoutMs = 28_000) {
    this.env = env;
    this.timeoutMs = timeoutMs;
    this.geminiClient = env.GEMINI_API_KEY
      ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
      : null;
  }

  private reserveGeminiQuota(): { allowed: true } | { allowed: false; reason: string } {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    if (this.geminiDayCounter.dayKey !== today) {
      this.geminiDayCounter = { dayKey: today, count: 0 };
    }

    while (this.geminiTimestamps.length > 0 && now - (this.geminiTimestamps[0] ?? 0) >= 60_000) {
      this.geminiTimestamps.shift();
    }

    if (this.geminiDayCounter.count >= this.env.GEMINI_RPD_LIMIT) {
      return {
        allowed: false,
        reason: `Daily Gemini free-tier quota (${String(this.env.GEMINI_RPD_LIMIT)}/day) reached.`,
      };
    }

    if (this.geminiTimestamps.length >= this.env.GEMINI_RPM_LIMIT) {
      return {
        allowed: false,
        reason: `Per-minute Gemini free-tier quota (${String(this.env.GEMINI_RPM_LIMIT)}/min) reached.`,
      };
    }

    this.geminiTimestamps.push(now);
    this.geminiDayCounter.count += 1;
    return { allowed: true };
  }

  public isGeminiConfigured(): boolean {
    return Boolean(this.geminiClient);
  }

  public isNemotronConfigured(): boolean {
    return Boolean(this.env.NVIDIA_API_KEY);
  }

  public async generateStructured<T>(
    req: StructuredAIRequest<T>,
  ): Promise<StructuredAIResponse<T>> {
    const startedAt = Date.now();

    if (req.preferNemotron) {
      if (this.isNemotronConfigured()) {
        try {
          const data = await this.callNemotronWithRetry(req);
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
          const reason = err instanceof Error ? err.message : 'Nemotron request failed';
          const data = await this.callGeminiWithRetry(req);
          return {
            data,
            metrics: {
              provider: 'gemini',
              model: this.env.GEMINI_MODEL,
              latencyMs: Date.now() - startedAt,
              cacheHit: false,
              fallbackUsed: true,
              fallbackReason: `Nemotron fallback: ${reason.slice(0, 140)}`,
            },
          };
        }
      }

      const data = await this.callGeminiWithRetry(req);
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

    if (!this.isGeminiConfigured() && this.isNemotronConfigured()) {
      const data = await this.callNemotronWithRetry(req);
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

    const quota = this.reserveGeminiQuota();
    if (!quota.allowed) {
      if (this.isNemotronConfigured()) {
        const data = await this.callNemotronWithRetry(req);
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
      const data = await this.callGeminiWithRetry(req);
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
        const reason = err instanceof Error ? err.message : 'Gemini unavailable';
        const data = await this.callNemotronWithRetry(req);
        return {
          data,
          metrics: {
            provider: 'nvidia-nemotron',
            model: this.env.NVIDIA_MODEL,
            latencyMs: Date.now() - startedAt,
            cacheHit: false,
            fallbackUsed: true,
            fallbackReason: `Gemini fallback: ${reason.slice(0, 140)}`,
          },
        };
      }
      throw err;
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

    const startedAt = Date.now();
    try {
      const response = await withTimeout(
        this.geminiClient.models.generateContent({
          model: this.env.GEMINI_MODEL,
          contents: req.userPrompt,
          config: {
            systemInstruction: req.systemPrompt,
            tools: [{ googleSearch: {} }],
            temperature: 0.2,
            maxOutputTokens: 1600,
          },
        }),
        this.timeoutMs,
        'Gemini Search Grounding',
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
      if (err instanceof AppHttpError) throw err;
      throw new AppHttpError(
        502,
        'AI_GROUNDING_FAILED',
        err instanceof Error ? err.message : 'Live search grounding request failed.',
      );
    }
  }

  private async callGeminiWithRetry<T>(req: StructuredAIRequest<T>): Promise<T> {
    if (!this.geminiClient) {
      throw new AppHttpError(
        503,
        'GEMINI_UNCONFIGURED',
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY to .env to enable AI generation.',
      );
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await withTimeout(
          this.geminiClient.models.generateContent({
            model: this.env.GEMINI_MODEL,
            contents: req.userPrompt,
            config: {
              systemInstruction: req.systemPrompt,
              responseMimeType: 'application/json',
              temperature: req.temperature ?? 0.25,
              maxOutputTokens: req.maxOutputTokens ?? 3200,
            },
          }),
          this.timeoutMs,
          `Gemini(${req.operation})`,
        );

        const rawText = response.text;
        if (!rawText) {
          throw new Error('Gemini returned an empty response.');
        }

        const json = extractJsonFromText(rawText);
        const result = req.schema.safeParse(json);
        if (!result.success) {
          throw new Error(
            `Gemini response failed schema validation: ${result.error.issues
              .map((i) => `${i.path.join('.')}: ${i.message}`)
              .slice(0, 4)
              .join('; ')}`,
          );
        }
        return result.data;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : '';
        // Do not waste retries on non-transient auth/billing/quota/model errors
        if (
          msg.includes('PERMISSION_DENIED') ||
          msg.includes('UNAUTHENTICATED') ||
          msg.includes('API_KEY_INVALID') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('404') ||
          msg.includes('403')
        ) {
          throw new AppHttpError(
            502,
            'AI_PROVIDER_ERROR',
            msg.includes('free tier is not available')
              ? 'Gemini API billing/paid tier must be enabled for this project at https://aistudio.google.com/billing.'
              : msg.slice(0, 200) || 'Gemini API request rejected.',
          );
        }
      }
    }

    throw new AppHttpError(
      502,
      'AI_PROVIDER_ERROR',
      lastError instanceof Error ? lastError.message : 'Gemini request failed after retry.',
    );
  }

  private async callNemotronWithRetry<T>(req: StructuredAIRequest<T>): Promise<T> {
    const endpoint = `${this.env.NVIDIA_BASE_URL.replace(/\/$/, '')}/chat/completions`;
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
      }, this.timeoutMs);

      try {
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
            max_tokens: req.maxOutputTokens ?? 2600,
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

        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content;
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
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastError instanceof Error ? lastError : new Error('NVIDIA Nemotron verification failed.');
  }
}
