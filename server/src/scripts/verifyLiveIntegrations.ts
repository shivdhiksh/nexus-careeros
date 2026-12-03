import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { loadEnv, type AppEnv } from '../config/env.js';
import { createFirebaseTokenVerifier, isFirebaseAdminConfigured } from '../middleware/auth.js';
import { HybridAIProvider } from '../services/aiProvider.js';

function checkFirebaseConfig(env: AppEnv): boolean {
  const configured = isFirebaseAdminConfigured(env);
  console.log(
    'Firebase Admin configured:',
    configured,
    `(project=${env.FIREBASE_PROJECT_ID || 'unset'})`,
  );
  if (!configured) {
    console.error('Firebase Admin is NOT configured.');
    return false;
  }
  try {
    const verifier = createFirebaseTokenVerifier(env);
    console.log('Firebase Admin token verifier initialized:', Boolean(verifier));
    return true;
  } catch (err) {
    console.error('Firebase Admin init failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function listGeminiModels(apiKey: string): Promise<void> {
  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list({ config: { pageSize: 10 } });
    const models: string[] = [];
    for await (const m of pager) {
      if (m.name?.includes('gemini')) models.push(m.name);
      if (models.length >= 6) break;
    }
    console.log('Supported Gemini models detected:', models);
  } catch (err) {
    console.warn('Gemini model listing warning:', err instanceof Error ? err.message : err);
  }
}

async function checkGeminiLive(env: AppEnv): Promise<boolean> {
  const geminiOnly = new HybridAIProvider({ ...env, NVIDIA_API_KEY: '' }, 20_000, null);
  console.log('Gemini configured:', geminiOnly.isGeminiConfigured(), `(model=${env.GEMINI_MODEL})`);
  if (!geminiOnly.isGeminiConfigured()) {
    console.error('Gemini check failed: GEMINI_API_KEY is missing.');
    return false;
  }

  await listGeminiModels(env.GEMINI_API_KEY);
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
    return true;
  } catch (err) {
    console.error('Gemini live check failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

async function checkNemotronLive(env: AppEnv): Promise<boolean> {
  const nvidiaOnly = new HybridAIProvider({ ...env, GEMINI_API_KEY: '' }, 20_000, null);
  console.log(
    'NVIDIA Nemotron configured:',
    nvidiaOnly.isNemotronConfigured(),
    `(model=${env.NVIDIA_MODEL})`,
  );
  if (!nvidiaOnly.isNemotronConfigured()) {
    console.log('NVIDIA Nemotron skipped (optional NVIDIA_API_KEY not set).');
    return true;
  }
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
    return true;
  } catch (err) {
    console.error('NVIDIA Nemotron live check failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Non-destructive live integration check verifying Firebase Admin, Gemini, and Nemotron.
 * Usage: `npm run verify:live`
 */
async function main() {
  const env = loadEnv();
  console.log('--- NEXUS AI Live Integration Diagnostic ---');
  const firebaseOk = checkFirebaseConfig(env);
  const geminiOk = await checkGeminiLive(env);
  const nemotronOk = await checkNemotronLive(env);
  if (!firebaseOk || !geminiOk || !nemotronOk) {
    process.exitCode = 1;
  }
}

void main();
