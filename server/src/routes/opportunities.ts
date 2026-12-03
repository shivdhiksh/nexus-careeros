import { Router } from 'express';
import { z } from 'zod';
import {
  OpportunityDiscoverRequestSchema,
  OpportunityDiscoverResponseSchema,
  sanitizeUntrustedText,
  type OpportunityDiscoverRequest,
} from '@nexus/shared';
import { getAuthenticatedUid } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { AIProvider } from '../services/aiProvider.js';
import type { UserScopedCache } from '../services/cache.js';

const AIGroundedOpportunitySchema = z.object({
  summary: z.string().trim().min(10).max(600),
  eligibilityNote: z.string().trim().min(5).max(260),
});

export function createOpportunitiesRouter(params: {
  aiProvider: AIProvider;
  cache: UserScopedCache;
}) {
  const router = Router();

  router.post(
    '/discover',
    validateBody(OpportunityDiscoverRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as OpportunityDiscoverRequest;
        const uid = getAuthenticatedUid(req);
        const currentYear = String(new Date().getUTCFullYear());
        const cacheKey = params.cache.buildKey(uid, 'opportunities-discover', {
          ...body,
          currentYear,
        });
        const cached = params.cache.get(cacheKey) as
          | z.infer<typeof OpportunityDiscoverResponseSchema>
          | undefined;

        if (cached) {
          res.json({
            ...cached,
            metrics: { ...cached.metrics, cacheHit: true, latencyMs: 1 },
          });
          return;
        }

        const safeCareer = sanitizeUntrustedText(body.targetCareer, 120);
        const categoryLabel = body.category.replace('_', ' ');

        const grounded = await params.aiProvider.generateWithSearchGrounding({
          uid,
          systemPrompt:
            'You are NEXUS AI Opportunity Radar. Use Google Search grounding to find real programs/events for Indian engineering students. STRICT HONESTY RULE: Never fabricate deadlines, stipends, or URLs. Summarize search themes and general eligibility cautiously in JSON: {"summary": string, "eligibilityNote": string}. Search citations are references only; they are not verified opportunity listings.',
          userPrompt: `Search for real ${categoryLabel} opportunities in ${currentYear} relevant to an Indian engineering student (${body.branch}) pursuing "${safeCareer}".`,
          schema: AIGroundedOpportunitySchema,
        });

        const retrievedAt = new Date().toISOString();
        const leads = grounded.sources.map((src) => ({
          title: src.title.slice(0, 160),
          url: src.url,
          eligibilityNote: 'Eligibility and availability have not been verified. Check the official source.',
          retrievedAt: src.retrievedAt || retrievedAt,
        }));

        const payload = OpportunityDiscoverResponseSchema.parse({
          category: body.category,
          summary: grounded.groundingAvailable
            ? grounded.data.summary
            : 'No search citations were returned. Check official sources directly.',
          leads,
          groundingAvailable: grounded.groundingAvailable,
          retrievedAt,
          metrics: grounded.metrics,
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
