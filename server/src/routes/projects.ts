import { Router } from 'express';
import { z } from 'zod';
import {
  ProjectBlueprintSchema,
  RecommendProjectsRequestSchema,
  sanitizeUntrustedText,
  type RecommendProjectsRequest,
} from '@nexus/shared';
import { getAuthenticatedUid } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { AIProvider } from '../services/aiProvider.js';
import type { UserScopedCache } from '../services/cache.js';

const AIProjectsResponseSchema = z.object({
  projects: z.array(ProjectBlueprintSchema).min(2).max(4),
});

export function createProjectsRouter(params: {
  aiProvider: AIProvider;
  cache: UserScopedCache;
}) {
  const router = Router();

  router.post(
    '/recommend',
    validateBody(RecommendProjectsRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as RecommendProjectsRequest;
        const uid = getAuthenticatedUid(req);
        const cacheKey = params.cache.buildKey(uid, 'projects-recommend', body);
        const cached = params.cache.get(cacheKey) as
          | { projects: unknown; metrics: Record<string, unknown> }
          | undefined;
        if (cached) {
          res.json({
            ...cached,
            metrics: { ...cached.metrics, cacheHit: true, latencyMs: 1 },
          });
          return;
        }

        const compact = {
          branch: body.profile.branch,
          year: body.profile.yearOfStudy,
          targetCareer: sanitizeUntrustedText(body.profile.targetCareer, 120),
          weeklyHours: body.profile.weeklyHoursAvailable,
          currentSkills: body.profile.currentSkills.map((s) => sanitizeUntrustedText(s.name, 50)),
          missingSkills: body.missingSkills.map((s) => sanitizeUntrustedText(s, 50)),
        };

        const aiResult = await params.aiProvider.generateStructured({
          uid,
          operation: 'projects-recommend',
          systemPrompt:
            'You are NEXUS AI Project Intelligence Architect. Recommend 3 practical, non-trivial engineering portfolio projects tailored to an Indian engineering student’s target career and missing skills. Avoid generic toy clones. Return strict JSON {"projects": ProjectBlueprint[]} with milestones (each completed: false) and concrete githubGuidance (repoStructure, readmeChecklist, deploymentTarget).',
          userPrompt: `Recommend 3 portfolio projects for:\n<student_data>${JSON.stringify(compact)}</student_data>`,
          schema: AIProjectsResponseSchema,
          maxOutputTokens: 2600,
        });

        const payload = {
          projects: aiResult.data.projects,
          metrics: aiResult.metrics,
        };
        params.cache.set(cacheKey, payload);
        res.json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
