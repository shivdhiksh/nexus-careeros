import { Router } from 'express';
import {
  GitHubAnalyzeRequestSchema,
  type GitHubAnalyzeRequest,
} from '@nexus/shared';
import { getAuthenticatedUid } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { AppEnv } from '../config/env.js';
import { analyzePublicGitHubProfile } from '../services/githubService.js';
import type { UserScopedCache } from '../services/cache.js';

export function createGitHubRouter(params: {
  env: AppEnv;
  cache: UserScopedCache;
}) {
  const router = Router();

  router.post(
    '/analyze',
    validateBody(GitHubAnalyzeRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as GitHubAnalyzeRequest;
        const uid = getAuthenticatedUid(req);
        const cacheKey = params.cache.buildKey(uid, 'github-analyze', body);
        const cached = params.cache.get(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }

        const analysis = await analyzePublicGitHubProfile({
          username: body.username,
          targetCareer: body.targetCareer,
          missingSkills: body.missingSkills,
          ...(params.env.GITHUB_TOKEN ? { githubToken: params.env.GITHUB_TOKEN } : {}),
        });

        params.cache.set(cacheKey, analysis);
        res.json(analysis);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
