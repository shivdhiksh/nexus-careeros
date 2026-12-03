import { Router } from 'express';
import type { AppEnv } from '../config/env.js';
import type { AIProvider } from '../services/aiProvider.js';
import type { VerifyIdTokenFn } from '../middleware/auth.js';

export function createHealthRouter(params: {
  env: AppEnv;
  aiProvider: AIProvider;
  verifyToken: VerifyIdTokenFn | null;
}) {
  const router = Router();
  const startedAt = Date.now();

  router.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'nexus-career-os',
      environment: params.env.NODE_ENV,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      integrations: {
        geminiConfigured: params.aiProvider.isGeminiConfigured(),
        geminiModel: params.env.GEMINI_MODEL,
        nemotronConfigured: params.aiProvider.isNemotronConfigured(),
        nemotronModel: params.env.NVIDIA_MODEL,
        lastVerified: params.aiProvider.getLastVerifiedInfo?.() ?? null,
        firebaseAdminConfigured: Boolean(params.verifyToken),
        githubTokenConfigured: Boolean(params.env.GITHUB_TOKEN),
      },
    });
  });

  return router;
}
