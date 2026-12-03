import { Router } from 'express';
import { z } from 'zod';
import {
  AgentAdviseRequestSchema,
  ProposedRoadmapChangeSchema,
  sanitizeUntrustedText,
  type AgentAdviceSession,
  type AgentAdviseRequest,
} from '@nexus/shared';
import { getAuthenticatedUid } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import type { AIProvider } from '../services/aiProvider.js';

const AIAgentResponseSchema = z.object({
  weeklyFocusSummary: z.string().min(10).max(700),
  topActions: z
    .array(
      z.object({
        title: z.string().min(2).max(140),
        whyNow: z.string().min(5).max(300),
        estimatedMinutes: z.number().int().min(10).max(600),
      }),
    )
    .min(2)
    .max(5),
  proposedChanges: z
    .array(
      ProposedRoadmapChangeSchema.extend({
        id: z.string().max(80).optional().default(''),
      }),
    )
    .max(4)
    .default([]),
  verificationSummary: z.string().max(800).nullable().optional().transform((v) => v ?? undefined),
});

export function createAgentRouter(params: {
  aiProvider: AIProvider;
}) {
  const router = Router();

  router.post(
    '/advise',
    validateBody(AgentAdviseRequestSchema),
    async (req, res, next) => {
      try {
        const body = req.body as AgentAdviseRequest;
        const uid = getAuthenticatedUid(req);

        const compactState = {
          targetCareer: sanitizeUntrustedText(body.profile.targetCareer, 120),
          weeklyHours: body.profile.weeklyHoursAvailable,
          constraints: body.profile.constraints.map((c) => sanitizeUntrustedText(c, 90)),
          completedCount: body.roadmap.nodes.filter((n) => n.status === 'completed').length,
          activeNodes: body.roadmap.nodes
            .filter((n) => n.status !== 'completed')
            .slice(0, 8)
            .map((n) => ({
              id: sanitizeUntrustedText(n.id, 60),
              title: sanitizeUntrustedText(n.title, 120),
              week: n.weekNumber,
              hours: n.estimatedHours,
              status: n.status,
            })),
          studentQuestion: body.studentQuestion
            ? sanitizeUntrustedText(body.studentQuestion, 320)
            : 'Provide weekly actionable priorities integrating my learning, projects, opportunities, identity, and applications.',
          ...(body.crossOsContext ? { crossOsContext: body.crossOsContext } : {}),
        };

        const aiResult = await params.aiProvider.generateStructured({
          uid,
          operation: 'agent-advise',
          preferNemotron: body.useVerificationAgent,
          systemPrompt:
            'You are NEXUS Personal AI Career Agent. Provide weekly guidance grounded in active roadmap nodes and constraints. Never invent fake jobs or guaranteed placements. Return ONLY strict JSON: {"weeklyFocusSummary": string (<=600 chars), "topActions": [{"title": string, "whyNow": string (<=250 chars), "estimatedMinutes": integer 15..360}] (2-4 items), "proposedChanges": [{"id": string, "action": "add_node"|"adjust_hours"|"reprioritize"|"replace_node", "targetNodeId"?: string, "rationale": string (<=350 chars), "proposedHours"?: number, "proposedWeek"?: integer, "status": "pending"}] (0-3 items), "verificationSummary"?: string}.',
          userPrompt: `Advise this student based on their live state:\n<student_state>${JSON.stringify(compactState)}</student_state>`,
          schema: AIAgentResponseSchema,
          maxOutputTokens: 2200,
        });

        const session: AgentAdviceSession = {
          id: `advice-${String(Date.now())}`,
          generatedAt: new Date().toISOString(),
          weeklyFocusSummary: aiResult.data.weeklyFocusSummary,
          topActions: aiResult.data.topActions,
          proposedChanges: aiResult.data.proposedChanges.map((c, idx) => ({
            ...c,
            id: c.id || `patch-${String(Date.now())}-${String(idx)}`,
            status: 'pending',
          })),
          ...(aiResult.data.verificationSummary
            ? { verificationSummary: aiResult.data.verificationSummary }
            : {}),
          metrics: aiResult.metrics,
        };

        res.json({ session });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
