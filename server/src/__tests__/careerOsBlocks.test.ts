import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { sanitizePiiForAI } from '@nexus/shared';
import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import type {
  AIProvider,
  GroundedSearchRequest,
  StructuredAIRequest,
} from '../services/aiProvider.js';
import { AppHttpError } from '../middleware/errorHandler.js';

describe('Phase 1-3 Security, PII Minimization & 8-Block Routes', () => {
  it('scrubs emails, phone numbers, Aadhaar, and PAN identifiers in sanitizePiiForAI', () => {
    const dirty =
      'Contact: ananya.dev@gmail.com | +91 9876543210 | Aadhaar 1234-5678-9012 | PAN ABCDE1234F. Built PostgreSQL APIs.';
    const cleaned = sanitizePiiForAI(dirty);

    expect(cleaned).not.toContain('ananya.dev@gmail.com');
    expect(cleaned).not.toContain('9876543210');
    expect(cleaned).not.toContain('1234-5678-9012');
    expect(cleaned).not.toContain('ABCDE1234F');
    expect(cleaned).toContain('[REDACTED_EMAIL]');
    expect(cleaned).toContain('Built PostgreSQL APIs.');
  });

  it('serves Learn, Opportunity Radar, Identity, and Jobs routes with user-isolated caching and grounded links', async () => {
    const generateSpy = vi.fn(async <T>(req: StructuredAIRequest<T>) => {
      const baseMetrics = {
        provider: 'gemini' as const,
        model: 'gemini-3.5-flash-lite',
        latencyMs: 10,
        cacheHit: false,
        fallbackUsed: false,
      };

      if (req.operation === 'learn-practice') {
        return {
          data: req.schema.parse({
            questions: [
              {
                id: 'q1',
                question: 'Which data structure supports O(1) average lookup?',
                options: ['Hash Table', 'Linked List', 'Binary Tree', 'Queue'],
                correctIndex: 0,
                explanation: 'Hash maps compute direct bucket indexes.',
              },
              {
                id: 'q2',
                question: 'Why normalize relational tables?',
                options: ['Reduce redundancy', 'Increase duplicates', 'Disable joins', 'Skip keys'],
                correctIndex: 0,
                explanation: 'Normalization eliminates update anomalies.',
              },
              {
                id: 'q3',
                question: 'Which HTTP status denotes rate limit exhaustion?',
                options: ['200', '404', '429', '201'],
                correctIndex: 2,
                explanation: '429 Too Many Requests signals rate limiting.',
              },
            ],
            revisionTip: 'Practice SQL joins and HTTP status semantics.',
          }),
          metrics: baseMetrics,
        };
      }

      if (req.operation === 'identity-resume') {
        expect(req.userPrompt).not.toContain('student@example.com');
        expect(req.userPrompt).toContain('[REDACTED_EMAIL]');
        return {
          data: req.schema.parse({
            heuristicCompatibilityScore: 78,
            strengths: ['TypeScript and SQL project evidence'],
            skillAndExperienceGaps: ['Docker deployment metrics'],
            roleSpecificImprovements: [
              'Quantify p95 API latency on capstone bullets',
              'Link test suite results cleanly',
            ],
            portfolioSuggestions: ['Publish clean README benchmark table'],
            linkedinGuidance: {
              headlineSuggestion: 'CSE Student | TypeScript & PostgreSQL Developer',
              aboutSummaryChecklist: ['State target internship dates', 'Highlight shipped APIs'],
            },
          }),
          metrics: baseMetrics,
        };
      }

      if (req.operation === 'jobs-analyze') {
        return {
          data: req.schema.parse({
            heuristicMatchScore: 71,
            extractedRequiredSkills: ['SQL', 'Node.js', 'Docker'],
            matchedSkills: ['SQL'],
            missingSkills: ['Node.js', 'Docker'],
            eligibilityAssessment: 'Matches foundational SQL; close Docker gap next.',
            preparationPlan: ['Build Dockerized Express service', 'Review ACID transactions'],
            interviewPrepFocus: ['SQL indexing', 'REST middleware design'],
          }),
          metrics: baseMetrics,
        };
      }

      throw new Error(`Unexpected op: ${req.operation}`);
    });

    const groundedSpy = vi.fn(async <T>(req: GroundedSearchRequest<T>) => ({
      data: req.schema.parse({
        summary: 'Verified engineering fellowships and open-source programs.',
        eligibilityNote: 'Check official site for current student enrollment criteria.',
      }),
      sources: [
        {
          title: 'Official Developer Docs',
          url: 'https://developers.google.com/',
          retrievedAt: '2026-12-03T12:00:00.000Z',
        },
      ],
      groundingAvailable: true,
      metrics: {
        provider: 'gemini' as const,
        model: 'gemini-3.5-flash-lite',
        latencyMs: 15,
        cacheHit: false,
        fallbackUsed: false,
        groundingUsed: true,
      },
    }));

    const provider: AIProvider = {
      isGeminiConfigured: () => true,
      isNemotronConfigured: () => false,
      generateStructured: generateSpy,
      generateWithSearchGrounding: groundedSpy,
    };

    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: provider,
      verifyToken: async (token) => ({
        uid: token === 'tok-b' ? 'uid-b' : 'uid-a',
        isAnonymous: true,
      }),
    });

    // Unauthenticated rejected
    const noAuth = await request(app).post('/api/learn/practice').send({});
    expect(noAuth.status).toBe(401);

    // User A calls /api/learn/practice twice -> cacheHit on second
    const p1 = await request(app)
      .post('/api/learn/practice')
      .set('Authorization', 'Bearer tok-a')
      .send({ skill: 'SQL', targetCareer: 'Backend Engineer', level: 'beginner' });
    expect(p1.status).toBe(200);
    expect(p1.body.questions).toHaveLength(3);
    expect(p1.body.metrics.cacheHit).toBe(false);

    const p2 = await request(app)
      .post('/api/learn/practice')
      .set('Authorization', 'Bearer tok-a')
      .send({ skill: 'SQL', targetCareer: 'Backend Engineer', level: 'beginner' });
    expect(p2.status).toBe(200);
    expect(p2.body.metrics.cacheHit).toBe(true);

    // User B does not get User A cache hit
    const pB = await request(app)
      .post('/api/learn/practice')
      .set('Authorization', 'Bearer tok-b')
      .send({ skill: 'SQL', targetCareer: 'Backend Engineer', level: 'beginner' });
    expect(pB.status).toBe(200);
    expect(pB.body.metrics.cacheHit).toBe(false);

    // Opportunity Radar grounded search passthrough
    const oppRes = await request(app)
      .post('/api/opportunities/discover')
      .set('Authorization', 'Bearer tok-a')
      .send({ category: 'open_source', targetCareer: 'Backend Engineer', branch: 'CSE' });
    expect(oppRes.status).toBe(200);
    expect(oppRes.body.leads[0].url).toBe('https://developers.google.com/');
    expect(oppRes.body.leads[0].eligibilityNote).toContain('have not been verified');
    expect(oppRes.body.leads[0].eligibilityNote).not.toBe(
      'Check official site for current student enrollment criteria.',
    );

    // Identity resume PII scrub + heuristic label
    const idRes = await request(app)
      .post('/api/identity/analyze-resume')
      .set('Authorization', 'Bearer tok-a')
      .send({
        resumeText:
          'student@example.com | +91 9876543210 | Built REST backend services in TypeScript, Express, and PostgreSQL with unit test suites.',
        targetCareer: 'Backend Engineer',
        currentSkills: ['SQL'],
        missingSkills: ['Docker'],
      });
    expect(idRes.status).toBe(200);
    expect(idRes.body.heuristicDisclaimer).toContain('not a proprietary');

    // Jobs JD analyzer
    const jobRes = await request(app)
      .post('/api/jobs/analyze')
      .set('Authorization', 'Bearer tok-a')
      .send({
        roleTitle: 'Backend Intern',
        companyOrOrg: 'Cloud Labs',
        jobDescription:
          'Seeking B.Tech intern familiar with Node.js, PostgreSQL queries, Docker builds, and REST API testing.',
        profile: {
          fullName: 'Aarav',
          branch: 'CSE',
          yearOfStudy: 3,
          currentSkills: [{ name: 'SQL', level: 'intermediate' }],
          interests: ['Backend'],
          targetCareer: 'Backend Engineer',
          secondaryGoals: [],
          weeklyHoursAvailable: 12,
          constraints: [],
        },
      });
    expect(jobRes.status).toBe(200);
    expect(jobRes.body.heuristicMatchScore).toBe(71);
  });

  it('surfaces 502 cleanly when a new route encounters malformed/failed provider output', async () => {
    const provider: AIProvider = {
      isGeminiConfigured: () => true,
      isNemotronConfigured: () => false,
      generateStructured: vi
        .fn()
        .mockRejectedValue(new AppHttpError(502, 'AI_PROVIDER_ERROR', 'Malformed JSON from model')),
      generateWithSearchGrounding: vi.fn(),
    };

    const { app } = createApp({
      env: { ...loadEnv(), NODE_ENV: 'test' },
      aiProvider: provider,
      verifyToken: async () => ({ uid: 'uid-err', isAnonymous: true }),
    });

    const res = await request(app)
      .post('/api/jobs/analyze')
      .set('Authorization', 'Bearer tok')
      .send({
        roleTitle: 'SDE Intern',
        companyOrOrg: 'TechOrg',
        jobDescription:
          'Build scalable Node.js microservices and write automated Vitest regression suites.',
        profile: {
          fullName: 'Aarav',
          branch: 'CSE',
          yearOfStudy: 3,
          currentSkills: [{ name: 'SQL', level: 'beginner' }],
          interests: ['APIs'],
          targetCareer: 'Backend Engineer',
          secondaryGoals: [],
          weeklyHoursAvailable: 10,
          constraints: [],
        },
      });
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('AI_PROVIDER_ERROR');
  });
});
