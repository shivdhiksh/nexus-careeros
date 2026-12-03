import {
  normalizeAndValidateRoadmapGraph,
  type AdaptationRecord,
  type AdaptationTrigger,
  type AdaptiveRoadmap,
  type RoadmapNode,
} from '@nexus/shared';

export interface ReconcileParams {
  existingRoadmap: AdaptiveRoadmap;
  proposedUnfinishedNodes: RoadmapNode[];
  newWeeklyHours: number;
  newTargetCareer: string;
  newTargetCompletionDate?: string;
  trigger: AdaptationTrigger;
  explanation: string;
}

/**
 * Merges newly generated/recalculated unfinished nodes with preserved completed nodes,
 * normalizes DAG dependencies, prevents cycles, and produces an explicit diff log.
 */
export function reconcileAdaptiveRoadmap(params: ReconcileParams): {
  roadmap: AdaptiveRoadmap;
  record: AdaptationRecord;
} {
  const {
    existingRoadmap,
    proposedUnfinishedNodes,
    newWeeklyHours,
    newTargetCareer,
    newTargetCompletionDate,
    trigger,
    explanation,
  } = params;

  const completedNodes = existingRoadmap.nodes
    .filter((n) => n.status === 'completed')
    .map((n) => ({
      ...n,
      dailyMissionSteps: n.dailyMissionSteps.map((s) => ({ ...s, done: true })),
    }));

  const completedIdSet = new Set(completedNodes.map((n) => n.id));
  const previousUnfinishedById = new Map(
    existingRoadmap.nodes.filter((n) => n.status !== 'completed').map((n) => [n.id, n]),
  );

  // Deduplicate proposed nodes against already-completed node IDs
  const sanitizedProposed: RoadmapNode[] = [];
  const seenIds = new Set<string>(completedIdSet);

  for (const node of proposedUnfinishedNodes) {
    if (seenIds.has(node.id)) continue;
    seenIds.add(node.id);
    sanitizedProposed.push({
      ...node,
      status: node.status === 'completed' ? 'available' : node.status,
      completedAt: undefined,
    });
  }

  const combinedRaw = [...completedNodes, ...sanitizedProposed];
  const validated = normalizeAndValidateRoadmapGraph(combinedRaw, newWeeklyHours);

  const proposedIds = new Set(sanitizedProposed.map((n) => n.id));
  const addedNodeTitles = sanitizedProposed
    .filter((n) => !previousUnfinishedById.has(n.id))
    .map((n) => n.title);

  const modifiedNodeTitles = sanitizedProposed
    .filter((n) => {
      const prev = previousUnfinishedById.get(n.id);
      if (!prev) return false;
      return (
        prev.weekNumber !== n.weekNumber ||
        prev.estimatedHours !== n.estimatedHours ||
        prev.title !== n.title
      );
    })
    .map((n) => n.title);

  const removedNodeTitles = [...previousUnfinishedById.values()]
    .filter((prev) => !proposedIds.has(prev.id))
    .map((prev) => prev.title);

  const now = new Date().toISOString();
  const record: AdaptationRecord = {
    id: `adapt-${String(Date.now())}`,
    timestamp: now,
    trigger,
    explanation,
    preservedCompletedCount: completedNodes.length,
    addedNodeTitles: addedNodeTitles.slice(0, 30),
    modifiedNodeTitles: modifiedNodeTitles.slice(0, 30),
    removedNodeTitles: removedNodeTitles.slice(0, 30),
  };

  const roadmap: AdaptiveRoadmap = {
    id: existingRoadmap.id,
    targetCareer: newTargetCareer,
    horizonDays: existingRoadmap.horizonDays,
    weeklyHoursBudget: newWeeklyHours,
    ...(newTargetCompletionDate ? { targetCompletionDate: newTargetCompletionDate } : {}),
    nodes: validated.nodes,
    adaptationHistory: [record, ...existingRoadmap.adaptationHistory].slice(0, 30),
    updatedAt: now,
  };

  return { roadmap, record };
}
