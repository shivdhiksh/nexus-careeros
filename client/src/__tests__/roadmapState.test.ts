import { describe, expect, it } from 'vitest';
import type { AdaptiveRoadmap, StudentProfile } from '@nexus/shared';
import {
  applyAgentProposalToRoadmap,
  applyScenarioToProfile,
  buildAgentCrossOsContext,
  toggleRoadmapMissionStep,
  updateRoadmapNodeStatus,
  withTargetCompletionDate,
} from '../utils/roadmapState';

const BASE_PROFILE: StudentProfile = {
  uid: 'uid-test-1',
  fullName: 'Aarav Mehta',
  branch: 'CSE',
  yearOfStudy: 3,
  currentSkills: [{ name: 'SQL', level: 'intermediate' }],
  interests: ['Backend'],
  targetCareer: 'Backend Engineer',
  secondaryGoals: [],
  weeklyHoursAvailable: 14,
  targetCompletionDate: '2026-06-01',
  constraints: [],
  careerRecommendations: [],
  requiredSkillsForTarget: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const BASE_ROADMAP: AdaptiveRoadmap = {
  id: 'rm-1',
  targetCareer: 'Backend Engineer',
  horizonDays: 30,
  weeklyHoursBudget: 14,
  targetCompletionDate: '2026-06-01',
  nodes: [
    {
      id: 'n1',
      title: 'SQL Basics',
      description: 'Relational queries and indexing.',
      horizon: '30_day',
      weekNumber: 1,
      category: 'fundamentals',
      skillsTargeted: ['SQL'],
      estimatedHours: 6,
      dependencies: [],
      status: 'available',
      dailyMissionSteps: [
        { id: 's1', label: 'Write JOIN queries', done: false },
        { id: 's2', label: 'Inspect EXPLAIN plans', done: false },
      ],
    },
    {
      id: 'n2',
      title: 'REST APIs',
      description: 'Express TypeScript APIs.',
      horizon: '30_day',
      weekNumber: 2,
      category: 'core_skill',
      skillsTargeted: ['Node.js'],
      estimatedHours: 8,
      dependencies: ['n1'],
      status: 'locked',
      dailyMissionSteps: [{ id: 's3', label: 'Build rate limiter', done: false }],
    },
  ],
  adaptationHistory: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('Client Roadmap & CareerOS State Helpers', () => {
  it('progresses mission steps, unlocks dependents on completion, and omits completedAt when unfinished', () => {
    const stepOne = toggleRoadmapMissionStep(BASE_ROADMAP, 'n1', 's1');
    const n1Partial = stepOne.nodes.find((n) => n.id === 'n1');
    expect(n1Partial?.status).toBe('in_progress');
    expect('completedAt' in (n1Partial ?? {})).toBe(false);
    expect(stepOne.nodes.find((n) => n.id === 'n2')?.status).toBe('locked');

    const stepTwo = toggleRoadmapMissionStep(stepOne, 'n1', 's2');
    const n1Done = stepTwo.nodes.find((n) => n.id === 'n1');
    expect(n1Done?.status).toBe('completed');
    expect(typeof n1Done?.completedAt).toBe('string');
    expect(stepTwo.nodes.find((n) => n.id === 'n2')?.status).toBe('available');
  });

  it('updateRoadmapNodeStatus ignores locked nodes and strips completedAt on revert', () => {
    const lockedAttempt = updateRoadmapNodeStatus(BASE_ROADMAP, 'n2', 'completed');
    expect(lockedAttempt.nodes.find((n) => n.id === 'n2')?.status).toBe('locked');

    const completed = updateRoadmapNodeStatus(BASE_ROADMAP, 'n1', 'completed');
    expect(completed.nodes.find((n) => n.id === 'n1')?.status).toBe('completed');

    const reverted = updateRoadmapNodeStatus(completed, 'n1', 'in_progress');
    const n1Reverted = reverted.nodes.find((n) => n.id === 'n1');
    expect(n1Reverted?.status).toBe('in_progress');
    expect('completedAt' in (n1Reverted ?? {})).toBe(false);
  });

  it('applies accepted AI Agent add_node proposals without colliding IDs or mutating completed nodes', () => {
    const completedFirst = updateRoadmapNodeStatus(BASE_ROADMAP, 'n1', 'completed');
    const patched = applyAgentProposalToRoadmap({
      roadmap: completedFirst,
      targetCareer: 'Backend Engineer',
      changeId: 'patch-99',
      targetChange: {
        id: 'patch-99',
        action: 'add_node',
        rationale: 'Add caching fundamentals before scaling REST endpoints.',
        proposedWeek: 3,
        proposedHours: 5,
        proposedNode: {
          id: 'n1',
          title: 'Redis Caching Patterns',
        },
        status: 'pending',
      },
    });

    expect(patched.nodes).toHaveLength(3);
    expect(patched.nodes.find((n) => n.id === 'n1')?.status).toBe('completed');
    expect(
      patched.nodes.some((n) => n.id === 'n1-patch-99' && n.title === 'Redis Caching Patterns'),
    ).toBe(true);
    expect(patched.adaptationHistory[0]?.trigger).toBe('agent_patch');
  });

  it('strips cleared targetCompletionDate consistently and aggregates cross-OS context', () => {
    const clearedProfile = applyScenarioToProfile(BASE_PROFILE, {
      weeklyHoursAvailable: 8,
      targetCareer: 'AI Engineer',
      currentSkills: [{ name: 'Python', level: 'beginner' }],
      constraints: ['Midterm exams'],
    });
    expect('targetCompletionDate' in clearedProfile).toBe(false);
    expect(clearedProfile.requiredSkillsForTarget).toEqual([]);

    const clearedRoadmap = withTargetCompletionDate(BASE_ROADMAP, undefined);
    expect('targetCompletionDate' in clearedRoadmap).toBe(false);

    const ctx = buildAgentCrossOsContext({
      projects: [],
      githubAnalysis: null,
      learnState: {
        quizAttempts: [
          {
            id: 'q1',
            skill: 'SQL',
            scorePct: 80,
            correctCount: 4,
            totalQuestions: 5,
            revisionNote: 'Review B-Tree composite index ordering.',
            completedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        weakSkills: ['SQL'],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      opportunitiesState: { items: [], updatedAt: '2026-12-01T00:00:00.000Z' },
      identityState: {
        interviewQuestions: [],
        interviewFeedbacks: [],
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      jobsState: { applications: [], updatedAt: '2026-12-01T00:00:00.000Z' },
    });

    expect(ctx.learningSummary?.averageQuizScore).toBe(80);
    expect(ctx.learningSummary?.weakSkills).toEqual(['SQL']);
  });
});
