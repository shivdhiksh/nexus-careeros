import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { createFirebaseTokenVerifier, isFirebaseAdminConfigured } from '../middleware/auth.js';
import { HybridAIProvider } from '../services/aiProvider.js';

/**
 * Non-destructive live integration check script.
 * Tests Firebase Admin, Google Gemini (including model discovery), and
 * NVIDIA Nemotron 3 (including model discovery) without exposing secrets.
 *
 * Usage: npm run verify:live
 */
async function main() {
  const env = loadEnv();
  const provider = new HybridAIProvider(env);
  let hasFailure = false;

  console.log('--- NEXUS AI Live Integration Diagnostic ---');
  console.log('Firebase Admin configured:', isFirebaseAdminConfigured(env), `(project=${env.FIREBASE_PROJECT_ID || 'unset'})`);
  if (isFirebaseAdminConfigured(env)) {
    try {
      const verifier = createFirebaseTokenVerifier(env);
      console.log('Firebase Admin token verifier initialized:', Boolean(verifier));
    } catch (err) {
      hasFailure = true;
      console.error('Firebase Admin init failed:', err instanceof Error ? err.message : err);
    }
  }

  console.log('Gemini configured:', provider.isGeminiConfigured(), `(model=${env.GEMINI_MODEL})`);
  if (provider.isGeminiConfigured()) {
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
      const res = await provider.generateStructured({
        uid: 'live-diagnostic',
        operation: 'live-check',
        systemPrompt: 'Respond with JSON {"status":"ok","engine":"gemini"}.',
        userPrompt: 'Return health JSON.',
        schema: z.object({ status: z.string(), engine: z.string() }),
        maxOutputTokens: 120,
      });
      console.log('Gemini live response verified:', res.data, 'metrics:', res.metrics);
    } catch (err) {
      hasFailure = true;
      console.error('Gemini live check failed:', err instanceof Error ? err.message : err);
    }
  }

  console.log(
    'NVIDIA Nemotron configured:',
    provider.isNemotronConfigured(),
    `(model=${env.NVIDIA_MODEL})`,
  );
  if (provider.isNemotronConfigured()) {
    try {
      const modelsRes = await fetch(`${env.NVIDIA_BASE_URL.replace(/\/$/, '')}/models`, {
        headers: { Authorization: `Bearer ${env.NVIDIA_API_KEY}` },
      });
      if (modelsRes.ok) {
        const modelsJson = (await modelsRes.json()) as { data?: Array<{ id: string }> };
        const nemotronModels = (modelsJson.data ?? [])
          .map((m) => m.id)
          .filter((id) => id.toLowerCase().includes('nemotron'))
          .slice(0, 8);
        console.log('Available NVIDIA Nemotron models detected:', nemotronModels);
      }
    } catch (err) {
      console.warn('NVIDIA model listing warning:', err instanceof Error ? err.message : err);
    }

    try {
      const res = await provider.generateStructured({
        uid: 'live-diagnostic',
        operation: 'live-nemotron-check',
        preferNemotron: true,
        systemPrompt: 'Respond with JSON {"status":"ok","engine":"nemotron"}.',
        userPrompt: 'Return health JSON.',
        schema: z.object({ status: z.string(), engine: z.string() }),
        maxOutputTokens: 120,
      });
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
