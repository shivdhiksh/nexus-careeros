import { describe, expect, it } from 'vitest';
import type { AdaptiveRoadmap, RoadmapNode } from '@nexus/shared';
import { reconcileAdaptiveRoadmap } from '../services/roadmapDiff.js';

function node(overrides: Partial<RoadmapNode> & { id: string }): RoadmapNode {
  return {
    title: `Milestone ${overrides.id}`,
    description: 'Practice and deliver real artifact.',
    horizon: '90_day',
    weekNumber: 1,
    category: 'core_skill',
    skillsTargeted: ['Node.js'],
    estimatedHours: 6,
    dependencies: [],
    status: 'available',
    dailyMissionSteps: [{ id: 's1', label: 'Step 1', done: false }],
    ...overrides,
  };
}

describe('reconcileAdaptiveRoadmap', () => {
  it('preserves completed nodes, records diffs, and locks dependent unfinished nodes cleanly', () => {
    const existing: AdaptiveRoadmap = {
      id: 'rm-1',
      targetCareer: 'Backend Engineer',
      horizonDays: 90,
      weeklyHoursBudget: 15,
      nodes: [
        node({
          id: 'done-1',
          title: 'HTTP & REST Foundations',
          status: 'completed',
          weekNumber: 1,
          completedAt: '2026-12-01T10:00:00.000Z',
        }),
        node({
          id: 'old-2',
          title: 'Old SQL Module',
          status: 'in_progress',
          weekNumber: 2,
          dependencies: ['done-1'],
        }),
        node({
          id: 'dropped-3',
          title: 'Optional GraphQL',
          status: 'locked',
          weekNumber: 3,
          dependencies: ['old-2'],
        }),
      ],
      adaptationHistory: [],
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    const { roadmap, record } = reconcileAdaptiveRoadmap({
      existingRoadmap: existing,
      proposedUnfinishedNodes: [
        // Attempt to duplicate completed node should be ignored in favor of preserved one
        node({ id: 'done-1', title: 'Should Be Ignored', status: 'available' }),
        node({
          id: 'old-2',
          title: 'Old SQL Module',
          weekNumber: 3,
          estimatedHours: 8,
          dependencies: ['done-1'],
          status: 'available',
        }),
        node({
          id: 'new-4',
          title: 'Redis Caching Project',
          weekNumber: 4,
          dependencies: ['old-2'],
          status: 'available',
        }),
      ],
      newWeeklyHours: 8,
      newTargetCareer: 'Backend Engineer',
      trigger: 'availability_change',
      explanation: 'Reduced weekly budget from 15h to 8h and shifted SQL to week 3.',
    });

    expect(record.preservedCompletedCount).toBe(1);
    expect(record.addedNodeTitles).toContain('Redis Caching Project');
    expect(record.modifiedNodeTitles).toContain('Old SQL Module');
    expect(record.removedNodeTitles).toContain('Optional GraphQL');

    const preserved = roadmap.nodes.find((n) => n.id === 'done-1');
    expect(preserved?.status).toBe('completed');
    expect(preserved?.title).toBe('HTTP & REST Foundations');

    const redis = roadmap.nodes.find((n) => n.id === 'new-4');
    // Since old-2 is not completed yet, new-4 must be locked
    expect(redis?.status).toBe('locked');
  });
});
