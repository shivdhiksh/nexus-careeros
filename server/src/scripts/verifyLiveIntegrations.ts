import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { createFirebaseTokenVerifier, isFirebaseAdminConfigured } from '../middleware/auth.js';
import { HybridAIProvider } from '../services/aiProvider.js';

/**
 * Non-destructive live integration check script.
 * Verifies each provider independently without silent fallback masking failures.
 *
 * Usage: npm run verify:live
 */
async function main() {
  const env = loadEnv();
  let hasFailure = false;

  console.log('--- NEXUS AI Live Integration Diagnostic ---');
  console.log(
    'Firebase Admin configured:',
    isFirebaseAdminConfigured(env),
    `(project=${env.FIREBASE_PROJECT_ID || 'unset'})`,
  );
  if (!isFirebaseAdminConfigured(env)) {
    hasFailure = true;
    console.error('Firebase Admin is NOT configured.');
  } else {
    try {
      const verifier = createFirebaseTokenVerifier(env);
      console.log('Firebase Admin token verifier initialized:', Boolean(verifier));
    } catch (err) {
      hasFailure = true;
      console.error('Firebase Admin init failed:', err instanceof Error ? err.message : err);
    }
  }

  // Isolate Gemini check (no NVIDIA fallback allowed here)
  const geminiOnly = new HybridAIProvider({ ...env, NVIDIA_API_KEY: '' }, 20_000, null);
  console.log('Gemini configured:', geminiOnly.isGeminiConfigured(), `(model=${env.GEMINI_MODEL})`);
  if (!geminiOnly.isGeminiConfigured()) {
    hasFailure = true;
    console.error('Gemini check failed: GEMINI_API_KEY is missing.');
  } else {
    try {
      const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
      const pager = await ai.models.list({ config: { pageSize: 10 } });
      const geminiModels: string[] = [];
      for await (const m of pager) {
        if (m.name?.includes('gemini')) geminiModels.push(m.name);
        if (geminiModels.length >= 6) break;
      }
      console.log('Supported Gemini models detected:', geminiModels);
    } catch (err) {
      console.warn('Gemini model listing warning:', err instanceof Error ? err.message : err);
    }

    try {
      const res = await geminiOnly.generateStructured({
        uid: 'live-diagnostic',
        operation: 'live-check',
        systemPrompt: 'Respond with JSON {"status":"ok","engine":"gemini"}.',
        userPrompt: 'Return health JSON.',
        schema: z.object({ status: z.string(), engine: z.string() }),
        maxOutputTokens: 120,
      });
      if (res.metrics.provider !== 'gemini' || res.metrics.fallbackUsed) {
        throw new Error(`Expected gemini without fallback, got ${res.metrics.provider}`);
      }
      console.log('Gemini live response verified:', res.data, 'metrics:', res.metrics);
    } catch (err) {
      hasFailure = true;
      console.error('Gemini live check failed:', err instanceof Error ? err.message : err);
    }
  }

  // Isolate NVIDIA check (no Gemini fallback allowed here)
  const nvidiaOnly = new HybridAIProvider({ ...env, GEMINI_API_KEY: '' }, 20_000, null);
  console.log(
    'NVIDIA Nemotron configured:',
    nvidiaOnly.isNemotronConfigured(),
    `(model=${env.NVIDIA_MODEL})`,
  );
  if (!nvidiaOnly.isNemotronConfigured()) {
    console.log('NVIDIA Nemotron skipped (optional NVIDIA_API_KEY not set).');
  } else {
    try {
      const res = await nvidiaOnly.generateStructured({
        uid: 'live-diagnostic',
        operation: 'live-nemotron-check',
        preferNemotron: true,
        systemPrompt: 'Respond with JSON {"status":"ok","engine":"nemotron"}.',
        userPrompt: 'Return health JSON.',
        schema: z.object({ status: z.string(), engine: z.string() }),
        maxOutputTokens: 400,
      });
      if (res.metrics.provider !== 'nvidia-nemotron' || res.metrics.fallbackUsed) {
        throw new Error(`Expected nvidia-nemotron without fallback, got ${res.metrics.provider}`);
      }
      console.log('NVIDIA Nemotron live response verified:', res.data, 'metrics:', res.metrics);
    } catch (err) {
      hasFailure = true;
      console.error('NVIDIA Nemotron live check failed:', err instanceof Error ? err.message : err);
    }
  }

  if (hasFailure) {
    process.exitCode = 1;
  }
}

void main();
