import type { RoadmapNode } from './schemas.js';

export interface GraphValidationResult {
  nodes: RoadmapNode[];
  removedCycles: string[];
  prunedDanglingDependencies: string[];
  duplicateIdsRemoved: string[];
  totalEstimatedHours: number;
  estimatedCompletionWeeks: number;
}

const STATUS_PRIORITY: Record<RoadmapNode['status'], number> = {
  completed: 3,
  in_progress: 2,
  available: 1,
  locked: 0,
};

const MIN_WEEKLY_HOURS_FOR_ESTIMATE = 2;
const UNVISITED = 0;
const VISITING = 1;
const VISITED = 2;

function deduplicateNodes(inputNodes: RoadmapNode[]): {
  uniqueNodes: RoadmapNode[];
  duplicateIdsRemoved: string[];
} {
  const dedupedMap = new Map<string, RoadmapNode>();
  const duplicateIdsRemoved: string[] = [];

  for (const node of inputNodes) {
    const existing = dedupedMap.get(node.id);
    if (!existing) {
      dedupedMap.set(node.id, node);
    } else {
      duplicateIdsRemoved.push(node.id);
      if (STATUS_PRIORITY[node.status] > STATUS_PRIORITY[existing.status]) {
        dedupedMap.set(node.id, node);
      }
    }
  }

  return { uniqueNodes: [...dedupedMap.values()], duplicateIdsRemoved };
}

function pruneDanglingAndClone(uniqueNodes: RoadmapNode[]): {
  nodes: RoadmapNode[];
  prunedDanglingDependencies: string[];
} {
  const idSet = new Set(uniqueNodes.map((n) => n.id));
  const prunedDanglingDependencies: string[] = [];

  const nodes = uniqueNodes.map((node) => {
    const validDeps: string[] = [];
    for (const dep of node.dependencies) {
      if (dep === node.id || !idSet.has(dep)) {
        prunedDanglingDependencies.push(`${node.id}->${dep}`);
      } else if (!validDeps.includes(dep)) {
        validDeps.push(dep);
      }
    }
    return {
      ...node,
      dependencies: validDeps,
      skillsTargeted: [...node.skillsTargeted],
      dailyMissionSteps: node.dailyMissionSteps.map((s) => ({ ...s })),
    };
  });

  return { nodes, prunedDanglingDependencies };
}

function breakDependencyCycles(nodes: RoadmapNode[], byId: Map<string, RoadmapNode>): string[] {
  const removedCycles: string[] = [];
  const color = new Map<string, typeof UNVISITED | typeof VISITING | typeof VISITED>();
  for (const node of nodes) {
    color.set(node.id, UNVISITED);
  }

  function dfs(nodeId: string): void {
    color.set(nodeId, VISITING);
    const node = byId.get(nodeId);
    if (!node) return;

    const keptDeps: string[] = [];
    for (const depId of node.dependencies) {
      const depColor = color.get(depId) ?? UNVISITED;
      if (depColor === VISITING) {
        removedCycles.push(`${nodeId}->${depId}`);
        continue;
      }
      keptDeps.push(depId);
      if (depColor === UNVISITED) {
        dfs(depId);
      }
    }
    node.dependencies = keptDeps;
    color.set(nodeId, VISITED);
  }

  for (const node of nodes) {
    if (color.get(node.id) === UNVISITED) {
      dfs(node.id);
    }
  }

  return removedCycles;
}

function recomputeNodeLocks(nodes: RoadmapNode[]): void {
  const completedIds = new Set(nodes.filter((n) => n.status === 'completed').map((n) => n.id));
  for (const node of nodes) {
    if (node.status === 'completed') continue;
    const depsSatisfied = node.dependencies.every((depId) => completedIds.has(depId));
    if (!depsSatisfied) {
      node.status = 'locked';
    } else if (node.status === 'locked') {
      node.status = 'available';
    }
  }
}

function buildDependencyIndex(nodes: RoadmapNode[]): {
  inDegree: Map<string, number>;
  dependents: Map<string, string[]>;
} {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const node of nodes) {
    inDegree.set(node.id, node.dependencies.length);
    for (const dep of node.dependencies) {
      const list = dependents.get(dep) ?? [];
      list.push(node.id);
      dependents.set(dep, list);
    }
  }
  return { inDegree, dependents };
}

function enqueueReadyChildren(
  childIds: string[],
  inDegree: Map<string, number>,
  byId: Map<string, RoadmapNode>,
  ready: RoadmapNode[],
): void {
  for (const childId of childIds) {
    const nextDeg = (inDegree.get(childId) ?? 1) - 1;
    inDegree.set(childId, nextDeg);
    if (nextDeg !== 0) continue;
    const child = byId.get(childId);
    if (child) ready.push(child);
  }
}

function topologicalSortNodes(nodes: RoadmapNode[], byId: Map<string, RoadmapNode>): RoadmapNode[] {
  const { inDegree, dependents } = buildDependencyIndex(nodes);
  const ready: RoadmapNode[] = nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0);
  const sortedNodes: RoadmapNode[] = [];

  while (ready.length > 0) {
    ready.sort((a, b) => a.weekNumber - b.weekNumber || a.id.localeCompare(b.id));
    const current = ready.shift();
    if (!current) break;
    sortedNodes.push(current);
    enqueueReadyChildren(dependents.get(current.id) ?? [], inDegree, byId, ready);
  }

  return sortedNodes.length === nodes.length ? sortedNodes : nodes;
}

/**
 * Validates roadmap DAG integrity:
 * 1. Deduplicates nodes sharing the same ID (keeping highest progress state).
 * 2. Prunes references to non-existent node IDs or self-dependencies.
 * 3. Detects and breaks dependency cycles using DFS colors so the tree stays acyclic.
 * 4. Recomputes `locked` vs `available` statuses while strictly preserving `completed` and `in_progress`.
 * 5. Orders nodes topologically (prerequisites before dependents, tie-broken by weekNumber and id).
 */
export function normalizeAndValidateRoadmapGraph(
  inputNodes: RoadmapNode[],
  weeklyHoursAvailable: number,
): GraphValidationResult {
  const { uniqueNodes, duplicateIdsRemoved } = deduplicateNodes(inputNodes);
  const { nodes, prunedDanglingDependencies } = pruneDanglingAndClone(uniqueNodes);
  const byId = new Map<string, RoadmapNode>(nodes.map((n) => [n.id, n]));

  const removedCycles = breakDependencyCycles(nodes, byId);
  recomputeNodeLocks(nodes);
  const finalNodes = topologicalSortNodes(nodes, byId);

  const remainingHours = finalNodes
    .filter((n) => n.status !== 'completed')
    .reduce((sum, n) => sum + n.estimatedHours, 0);
  const totalEstimatedHours = finalNodes.reduce((sum, n) => sum + n.estimatedHours, 0);
  const safeWeeklyHours = Math.max(MIN_WEEKLY_HOURS_FOR_ESTIMATE, weeklyHoursAvailable);
  const estimatedCompletionWeeks =
    remainingHours === 0 ? 0 : Math.ceil(remainingHours / safeWeeklyHours);

  return {
    nodes: finalNodes,
    removedCycles,
    prunedDanglingDependencies,
    duplicateIdsRemoved,
    totalEstimatedHours,
    estimatedCompletionWeeks,
  };
}

/**
 * Strips control sequences and common prompt-injection markers from untrusted text
 * before interpolating into AI prompts.
 */
export function sanitizeUntrustedText(raw: string, maxLen = 280): string {
  const withoutControls = Array.from(raw)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (
        code < 32 ||
        code === 127 ||
        (code >= 0x200b && code <= 0x200f) ||
        (code >= 0x202a && code <= 0x202e)
      ) {
        return ' ';
      }
      return ch;
    })
    .join('');

  return withoutControls
    .replace(/[<>]/g, '')
    .replace(
      /(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|\[INST\]|###)/gi,
      '[filtered]',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Scrubs accidental email addresses, phone numbers, Aadhaar-like 12-digit IDs,
 * and PAN-like identifiers before sending resume or JD text to AI endpoints.
 */
export function sanitizePiiForAI(raw: string, maxLen = 6000): string {
  const scrubbed = raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
    .replace(
      /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)?\d{5}[-.\s]?\d{5}\b/g,
      '[REDACTED_PHONE]',
    )
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_ID]')
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, '[REDACTED_PAN]');
  return sanitizeUntrustedText(scrubbed, maxLen);
}
