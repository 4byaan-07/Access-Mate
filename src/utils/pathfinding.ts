import type { ComputedRoute, NavEdge, NavNode, RouteStep, RoutingMode } from '../types/campus';

const WALK_SPEED_MPM: Record<RoutingMode, number> = {
  wheelchair: 62,
  standard: 78,
  visual: 56,
  shaded: 68,
};

function euclideanHeuristic(a: NavNode, b: NavNode): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  // Scale SVG units (1120x720) conservatively to meters (~0.32 m per unit) to stay admissible.
  return Math.hypot(dx, dy) * 0.28;
}

function edgeWeight(edge: NavEdge, mode: RoutingMode, blockedEdgeIds: Set<string>): number {
  if (blockedEdgeIds.has(edge.id)) {
    return mode === 'wheelchair' || mode === 'visual' ? Infinity : edge.distanceMeters * 6;
  }

  if (mode === 'wheelchair') {
    if (!edge.wheelchairAccessible || edge.hasStairs) {
      return Infinity;
    }
    return edge.distanceMeters;
  }

  if (mode === 'visual') {
    let factor = 1.0;
    if (edge.hasStairs) factor *= 2.4;
    if (!edge.hasTactilePaving) factor *= 1.55;
    if (!edge.isShaded) factor *= 1.1;
    return edge.distanceMeters * factor;
  }

  if (mode === 'shaded') {
    let factor = 1.0;
    if (!edge.isShaded) factor *= 1.65;
    if (edge.hasStairs) factor *= 1.25;
    return edge.distanceMeters * factor;
  }

  // standard walking favors pure physical distance
  return edge.distanceMeters;
}

function computeTurnDirection(
  prev: NavNode,
  curr: NavNode,
  next: NavNode,
): 'straight' | 'left' | 'right' {
  const v1x = curr.x - prev.x;
  const v1y = curr.y - prev.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;

  const len1 = Math.hypot(v1x, v1y);
  const len2 = Math.hypot(v2x, v2y);
  if (len1 < 1 || len2 < 1) return 'straight';

  const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
  if (dot > 0.78) return 'straight';

  // SVG Y axis grows downward: positive cross product means visually turning right.
  const cross = v1x * v2y - v1y * v2x;
  return cross > 0 ? 'right' : 'left';
}

function buildAccessibilityCue(edge: NavEdge): string {
  const parts: string[] = [];
  if (edge.hasStairs) {
    parts.push('Includes steps');
  } else if (edge.wheelchairAccessible) {
    parts.push('Step-free');
  }
  if (edge.hasTactilePaving) {
    parts.push('Tactile paving');
  }
  if (edge.isShaded) {
    parts.push('Shaded');
  }
  return parts.join(' · ') || 'Open paved walkway';
}

export interface FindRouteParams {
  institutionId: string;
  nodes: NavNode[];
  edges: NavEdge[];
  fromNodeId: string;
  toNodeId: string;
  mode: RoutingMode;
  blockedEdgeIds?: string[];
}

export function findCampusRoute({
  institutionId,
  nodes,
  edges,
  fromNodeId,
  toNodeId,
  mode,
  blockedEdgeIds = [],
}: FindRouteParams): ComputedRoute {
  // Enforce strict per-university graph isolation so no foreign campus nodes can leak.
  const scopedNodes = nodes.filter((n) => n.institution_id === institutionId);
  const scopedEdges = edges.filter((e) => e.institution_id === institutionId);

  const nodeMap = new Map<string, NavNode>(scopedNodes.map((n) => [n.id, n]));
  const startNode = nodeMap.get(fromNodeId);
  const goalNode = nodeMap.get(toNodeId);

  if (!startNode || !goalNode) {
    return {
      reachable: false,
      mode,
      fromNodeId,
      toNodeId,
      nodeIds: [],
      edgeIds: [],
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
      isStepFree: false,
      tactileCoveragePercent: 0,
      shadedCoveragePercent: 0,
      steps: [],
      warnings: [],
      reason: 'Selected start or destination point does not belong to the active campus.',
    };
  }

  if (fromNodeId === toNodeId) {
    return {
      reachable: true,
      mode,
      fromNodeId,
      toNodeId,
      nodeIds: [fromNodeId],
      edgeIds: [],
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
      isStepFree: true,
      tactileCoveragePercent: 100,
      shadedCoveragePercent: 100,
      steps: [
        {
          index: 1,
          fromNodeId,
          toNodeId,
          edgeId: '',
          direction: 'arrive',
          instruction: `You are already at ${goalNode.label}.`,
          distanceMeters: 0,
          surface: 'Entry plaza',
          accessibilityCue: 'Arrived',
          hasStairs: false,
          hasTactilePaving: true,
          isShaded: true,
        },
      ],
      warnings: [],
    };
  }

  const blockedSet = new Set(blockedEdgeIds);
  const adjacency = new Map<string, Array<{ neighborId: string; edge: NavEdge }>>();
  for (const node of scopedNodes) {
    adjacency.set(node.id, []);
  }
  for (const edge of scopedEdges) {
    if (!nodeMap.has(edge.from) || !nodeMap.has(edge.to)) continue;
    adjacency.get(edge.from)!.push({ neighborId: edge.to, edge });
    adjacency.get(edge.to)!.push({ neighborId: edge.from, edge });
  }

  const openSet = new Set<string>([fromNodeId]);
  const cameFrom = new Map<string, { prevNodeId: string; edge: NavEdge }>();
  const gScore = new Map<string, number>([[fromNodeId, 0]]);
  const fScore = new Map<string, number>([[fromNodeId, euclideanHeuristic(startNode, goalNode)]]);

  while (openSet.size > 0) {
    let current = '';
    let lowestF = Infinity;
    for (const candidate of openSet) {
      const score = fScore.get(candidate) ?? Infinity;
      if (score < lowestF) {
        lowestF = score;
        current = candidate;
      }
    }

    if (!current || lowestF === Infinity) break;
    if (current === toNodeId) {
      const nodeIds: string[] = [current];
      const usedEdges: NavEdge[] = [];
      let cursor = current;
      while (cameFrom.has(cursor)) {
        const prev = cameFrom.get(cursor)!;
        usedEdges.unshift(prev.edge);
        nodeIds.unshift(prev.prevNodeId);
        cursor = prev.prevNodeId;
      }

      const totalDistanceMeters = usedEdges.reduce((sum, e) => sum + e.distanceMeters, 0);
      const tactileMeters = usedEdges
        .filter((e) => e.hasTactilePaving)
        .reduce((sum, e) => sum + e.distanceMeters, 0);
      const shadedMeters = usedEdges
        .filter((e) => e.isShaded)
        .reduce((sum, e) => sum + e.distanceMeters, 0);
      const isStepFree = usedEdges.every((e) => e.wheelchairAccessible && !e.hasStairs);

      const warnings: string[] = [];
      if (!isStepFree) {
        warnings.push(
          'This route includes outdoor terrace steps. Switch to Wheelchair mode for a fully step-free ramp path.',
        );
      }
      if (usedEdges.some((e) => blockedSet.has(e.id))) {
        warnings.push(
          'A segment along this path currently has an active accessibility barrier report. Proceed with caution.',
        );
      }
      if (blockedSet.size > 0 && isStepFree && mode === 'wheelchair') {
        const directWithoutBlocks = findUnblockedDistance(
          scopedNodes,
          scopedEdges,
          fromNodeId,
          toNodeId,
        );
        if (directWithoutBlocks !== null && totalDistanceMeters > directWithoutBlocks) {
          warnings.push('Route adjusted automatically to avoid a reported step-free walkway barrier.');
        }
      }

      const steps: RouteStep[] = usedEdges.map((edge, idx) => {
        const segFrom = nodeMap.get(nodeIds[idx])!;
        const segTo = nodeMap.get(nodeIds[idx + 1])!;
        let direction: RouteStep['direction'] = 'straight';
        let verb = 'Continue along';

        if (idx === 0) {
          direction = 'start';
          verb = 'Head from';
        } else {
          direction = computeTurnDirection(nodeMap.get(nodeIds[idx - 1])!, segFrom, segTo);
          if (direction === 'left') verb = 'Turn left toward';
          else if (direction === 'right') verb = 'Turn right toward';
          else verb = 'Continue straight toward';
        }

        const instruction =
          idx === 0
            ? `${verb} ${segFrom.label} toward ${segTo.label} via ${edge.instructionHint}.`
            : `${verb} ${segTo.label} via ${edge.instructionHint}.`;

        return {
          index: idx + 1,
          fromNodeId: segFrom.id,
          toNodeId: segTo.id,
          edgeId: edge.id,
          direction: idx === usedEdges.length - 1 ? 'arrive' : direction,
          instruction,
          distanceMeters: edge.distanceMeters,
          surface: edge.surface,
          accessibilityCue: buildAccessibilityCue(edge),
          hasStairs: edge.hasStairs,
          hasTactilePaving: edge.hasTactilePaving,
          isShaded: edge.isShaded,
        };
      });

      const estimatedMinutes = Math.max(
        1,
        Math.ceil(totalDistanceMeters / WALK_SPEED_MPM[mode]),
      );

      return {
        reachable: true,
        mode,
        fromNodeId,
        toNodeId,
        nodeIds,
        edgeIds: usedEdges.map((e) => e.id),
        totalDistanceMeters,
        estimatedMinutes,
        isStepFree,
        tactileCoveragePercent:
          totalDistanceMeters > 0 ? Math.round((tactileMeters / totalDistanceMeters) * 100) : 100,
        shadedCoveragePercent:
          totalDistanceMeters > 0 ? Math.round((shadedMeters / totalDistanceMeters) * 100) : 100,
        steps,
        warnings,
      };
    }

    openSet.delete(current);
    const neighbors = adjacency.get(current) ?? [];
    for (const { neighborId, edge } of neighbors) {
      const weight = edgeWeight(edge, mode, blockedSet);
      if (!Number.isFinite(weight)) continue;

      const tentativeG = (gScore.get(current) ?? Infinity) + weight;
      if (tentativeG < (gScore.get(neighborId) ?? Infinity)) {
        cameFrom.set(neighborId, { prevNodeId: current, edge });
        gScore.set(neighborId, tentativeG);
        fScore.set(neighborId, tentativeG + euclideanHeuristic(nodeMap.get(neighborId)!, goalNode));
        openSet.add(neighborId);
      }
    }
  }

  return {
    reachable: false,
    mode,
    fromNodeId,
    toNodeId,
    nodeIds: [],
    edgeIds: [],
    totalDistanceMeters: 0,
    estimatedMinutes: 0,
    isStepFree: false,
    tactileCoveragePercent: 0,
    shadedCoveragePercent: 0,
    steps: [],
    warnings: [],
    reason:
      mode === 'wheelchair'
        ? 'No uninterrupted step-free route is currently open between these locations. Check active barrier reports or contact the Campus Facilitation Desk.'
        : 'No walkable route connects the selected campus points.',
  };
}

function findUnblockedDistance(
  scopedNodes: NavNode[],
  scopedEdges: NavEdge[],
  fromNodeId: string,
  toNodeId: string,
): number | null {
  const adjacency = new Map<string, Array<{ neighborId: string; dist: number }>>();
  for (const node of scopedNodes) adjacency.set(node.id, []);
  for (const edge of scopedEdges) {
    if (!edge.wheelchairAccessible || edge.hasStairs) continue;
    adjacency.get(edge.from)?.push({ neighborId: edge.to, dist: edge.distanceMeters });
    adjacency.get(edge.to)?.push({ neighborId: edge.from, dist: edge.distanceMeters });
  }
  const dist = new Map<string, number>([[fromNodeId, 0]]);
  const queue = new Set<string>([fromNodeId]);
  while (queue.size > 0) {
    let curr = '';
    let best = Infinity;
    for (const id of queue) {
      const d = dist.get(id) ?? Infinity;
      if (d < best) {
        best = d;
        curr = id;
      }
    }
    if (!curr || best === Infinity) return null;
    if (curr === toNodeId) return best;
    queue.delete(curr);
    for (const next of adjacency.get(curr) ?? []) {
      const nd = best + next.dist;
      if (nd < (dist.get(next.neighborId) ?? Infinity)) {
        dist.set(next.neighborId, nd);
        queue.add(next.neighborId);
      }
    }
  }
  return null;
}
