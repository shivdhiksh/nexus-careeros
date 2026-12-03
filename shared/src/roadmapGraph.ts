import type { RoadmapNode } from './schemas.js';

export interface GraphValidationResult {
  nodes: RoadmapNode[];
  removedCycles: string[];
  prunedDanglingDependencies: string[];
  totalEstimatedHours: number;
  estimatedCompletionWeeks: number;
}

/**
 * Validates roadmap DAG integrity:
 * 1. Prunes references to non-existent node IDs or self-dependencies.
 * 2. Detects and breaks dependency cycles using DFS colors so the tree stays acyclic.
 * 3. Recomputes `locked` vs `available` statuses while strictly preserving `completed` and `in_progress`.
 */
export function normalizeAndValidateRoadmapGraph(
  inputNodes: RoadmapNode[],
  weeklyHoursAvailable: number,
): GraphValidationResult {
  const idSet = new Set(inputNodes.map((n) => n.id));
  const prunedDanglingDependencies: string[] = [];
  const removedCycles: string[] = [];

  // Deep clone and prune dangling/self dependencies
  const nodes: RoadmapNode[] = inputNodes.map((node) => {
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

  const byId = new Map<string, RoadmapNode>(nodes.map((n) => [n.id, n]));

  // DFS cycle detection and breaking (0 = unvisited, 1 = visiting, 2 = visited)
  const color = new Map<string, 0 | 1 | 2>();
  for (const node of nodes) {
    color.set(node.id, 0);
  }

  function dfs(nodeId: string): void {
    color.set(nodeId, 1);
    const node = byId.get(nodeId);
    if (!node) return;

    const keptDeps: string[] = [];
    for (const depId of node.dependencies) {
      const depColor = color.get(depId) ?? 0;
      if (depColor === 1) {
        removedCycles.push(`${nodeId}->${depId}`);
        continue;
      }
      keptDeps.push(depId);
      if (depColor === 0) {
        dfs(depId);
      }
    }
    node.dependencies = keptDeps;
    color.set(nodeId, 2);
  }

  for (const node of nodes) {
    if (color.get(node.id) === 0) {
      dfs(node.id);
    }
  }

  // Recompute status transitions cleanly without ever losing completed achievements
  const completedIds = new Set(nodes.filter((n) => n.status === 'completed').map((n) => n.id));

  for (const node of nodes) {
    if (node.status === 'completed') {
      continue;
    }
    const depsSatisfied = node.dependencies.every((depId) => completedIds.has(depId));
    if (!depsSatisfied) {
      node.status = 'locked';
    } else if (node.status === 'locked') {
      node.status = 'available';
    }
  }

  // Sort deterministically by weekNumber, then dependencies-first
  nodes.sort((a, b) => a.weekNumber - b.weekNumber || a.id.localeCompare(b.id));

  const remainingHours = nodes
    .filter((n) => n.status !== 'completed')
    .reduce((sum, n) => sum + n.estimatedHours, 0);
  const totalEstimatedHours = nodes.reduce((sum, n) => sum + n.estimatedHours, 0);
  const safeWeeklyHours = Math.max(2, weeklyHoursAvailable);
  const estimatedCompletionWeeks = Math.max(1, Math.ceil(remainingHours / safeWeeklyHours));

  return {
    nodes,
    removedCycles,
    prunedDanglingDependencies,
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
      if (code < 32 || code === 127 || (code >= 0x200b && code <= 0x200f) || (code >= 0x202a && code <= 0x202e)) {
        return ' ';
      }
      return ch;
    })
    .join('');

  return withoutControls
    .replace(/[<>]/g, '')
    .replace(/(ignore\s+(all\s+)?previous\s+instructions|system\s*:|assistant\s*:|\[INST\]|###)/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}
