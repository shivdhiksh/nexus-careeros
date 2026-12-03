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
            'You are NEXUS AI Project Intelligence Architect. Recommend 2 to 3 concise, practical engineering portfolio projects tailored to an Indian engineering student target career and missing skills (avoid generic toy clones). Return strict JSON: {"projects": [{"id": kebab-case string, "title": string, "problemStatement": string (<=450 chars), "targetSkillsAddressed": [strings], "techStack": [strings], "difficulty": "foundation"|"intermediate"|"capstone", "estimatedWeeks": integer 1..16, "milestones": [{"id": string, "title": string, "deliverable": string, "completed": false}] (3 concise items), "githubGuidance": {"repoStructure": [2-5 folder/file strings], "readmeChecklist": [2-5 items], "deploymentTarget": string}}]}.',
          userPrompt: `Recommend 2-3 concise portfolio projects for:\n<student_data>${JSON.stringify(compact)}</student_data>`,
          schema: AIProjectsResponseSchema,
          maxOutputTokens: 2000,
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
