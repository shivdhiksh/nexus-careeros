import { Router } from 'express';
import { z } from 'zod';
import {
  JobAnalyzeRequestSchema,
  JobMatchAnalysisSchema,
  sanitizePiiForAI,
  sanitizeUntrustedText,
  type JobAnalyzeRequest,
} from '@nexus/shared';
import { getAuthenticatedUid } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { AIProvider } from '../services/aiProvider.js';
import type { UserScopedCache } from '../services/cache.js';

const AIJobOutputSchema = z.object({
  heuristicMatchScore: z.number().min(0).max(100),
  extractedRequiredSkills: z.array(z.string().max(80)).min(1).max(15),
  matchedSkills: z.array(z.string().max(80)).max(15),
  missingSkills: z.array(z.string().max(80)).max(15),
  eligibilityAssessment: z.string().max(500),
  preparationPlan: z.array(z.string().max(260)).min(2).max(6),
  interviewPrepFocus: z.array(z.string().max(240)).min(2).max(5),
});

export function createJobsRouter(params: {
  aiProvider: AIProvider;
  cache: UserScopedCache;
}) {
  const router = Router();

  router.post(
    '/analyze',
    validateBody(JobAnalyzeRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as JobAnalyzeRequest;
        const uid = getAuthenticatedUid(req);
        const safeRole = sanitizeUntrustedText(body.roleTitle, 140);
        const safeCompany = sanitizeUntrustedText(body.companyOrOrg, 140);
        const safeJD = sanitizePiiForAI(body.jobDescription, 6000);

        const cacheKey = params.cache.buildKey(uid, 'jobs-analyze', {
          safeRole,
          safeCompany,
          safeJD,
          skills: body.profile.currentSkills,
          branch: body.profile.branch,
          yearOfStudy: body.profile.yearOfStudy,
        });
        const cached = params.cache.get(cacheKey) as
          | z.infer<typeof JobMatchAnalysisSchema>
          | undefined;
        if (cached) {
          res.json({
            ...cached,
            metrics: { ...cached.metrics, cacheHit: true, latencyMs: 1 },
          });
          return;
        }

        const aiResult = await params.aiProvider.generateStructured({
          uid,
          operation: 'jobs-analyze',
          systemPrompt:
            'You are NEXUS AI Internship & Job Analyst. Analyze ONLY the user-provided job description against the student profile. Never fabricate salaries, hiring quotas, or guarantees. Return ONLY strict JSON: {"heuristicMatchScore": number 0..100, "extractedRequiredSkills": [1-12 strings], "matchedSkills": [strings], "missingSkills": [strings], "eligibilityAssessment": string (<=450 chars), "preparationPlan": [2-5 concise strings], "interviewPrepFocus": [2-5 concise strings]}.',
          userPrompt: `Role: "${safeRole}" at "${safeCompany}"\nStudent Branch/Year: ${body.profile.branch} Year ${String(body.profile.yearOfStudy)}\nStudent Skills: ${JSON.stringify(body.profile.currentSkills)}\n<job_description>${safeJD}</job_description>`,
          schema: AIJobOutputSchema,
          maxOutputTokens: 1800,
        });

        const payload = JobMatchAnalysisSchema.parse({
          roleTitle: safeRole,
          companyOrOrg: safeCompany,
          ...aiResult.data,
          heuristicDisclaimer:
            'AI-generated match estimate based on your profile and supplied job description — never an employment guarantee.',
          analyzedAt: new Date().toISOString(),
          metrics: aiResult.metrics,
        });

        params.cache.set(cacheKey, payload);
        res.json(payload);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
