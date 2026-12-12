import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_INSTITUTION_ID,
  SEED_BUILDINGS,
  SEED_NAV_EDGES,
  SEED_NAV_NODES,
} from '../data/aiouSeed';
import { findCampusRoute } from './pathfinding';

test('every seeded AIOU building is reachable step-free from Gate 1', () => {
  for (const building of SEED_BUILDINGS) {
    const route = findCampusRoute({
      institutionId: DEFAULT_INSTITUTION_ID,
      nodes: SEED_NAV_NODES,
      edges: SEED_NAV_EDGES,
      fromNodeId: 'n-gate-1',
      toNodeId: building.nodeId,
      mode: 'wheelchair',
    });
    assert.equal(route.reachable, true, `Expected ${building.name} to be reachable via wheelchair route`);
    assert.equal(route.isStepFree, true, `Expected route to ${building.name} to be strictly step-free`);
  }
});

test('wheelchair mode avoids terrace steps between Admin Block and Central Library while standard takes direct shortcut', () => {
  const standard = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: 'n-admin',
    toNodeId: 'n-library',
    mode: 'standard',
  });
  const wheelchair = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: 'n-admin',
    toNodeId: 'n-library',
    mode: 'wheelchair',
  });

  assert.equal(standard.reachable, true);
  assert.equal(wheelchair.reachable, true);
  assert.equal(standard.edgeIds.includes('e-mc-nsteps'), true);
  assert.equal(standard.isStepFree, false);
  assert.equal(wheelchair.edgeIds.includes('e-mc-nsteps'), false);
  assert.equal(wheelchair.isStepFree, true);
  assert.ok(wheelchair.totalDistanceMeters > standard.totalDistanceMeters);
});

test('wheelchair mode automatically reroutes around a blocked quad ramp', () => {
  const unblocked = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: 'n-admin',
    toNodeId: 'n-library',
    mode: 'wheelchair',
  });
  const blocked = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: 'n-admin',
    toNodeId: 'n-library',
    mode: 'wheelchair',
    blockedEdgeIds: ['e-alley-ncw'],
  });

  assert.equal(unblocked.edgeIds.includes('e-alley-ncw'), true);
  assert.equal(blocked.reachable, true);
  assert.equal(blocked.edgeIds.includes('e-alley-ncw'), false);
  assert.equal(blocked.edgeIds.includes('e-mce-nramp'), true);
  assert.equal(blocked.isStepFree, true);
  assert.ok(blocked.warnings.some((w) => w.toLowerCase().includes('avoid a reported')));
});

test('same origin and destination returns zero distance arrival step', () => {
  const route = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: SEED_NAV_NODES,
    edges: SEED_NAV_EDGES,
    fromNodeId: 'n-library',
    toNodeId: 'n-library',
    mode: 'wheelchair',
  });
  assert.equal(route.reachable, true);
  assert.equal(route.totalDistanceMeters, 0);
  assert.equal(route.estimatedMinutes, 0);
  assert.equal(route.steps.length, 1);
  assert.equal(route.steps[0].direction, 'arrive');
});

test('enforces strict institution_id graph isolation', () => {
  const foreignNodes = [
    ...SEED_NAV_NODES,
    { id: 'n-foreign', institution_id: 'other-campus', label: 'Foreign Hall', x: 560, y: 560, kind: 'building' as const },
  ];
  const foreignEdges = [
    ...SEED_NAV_EDGES,
    {
      id: 'e-leak',
      institution_id: 'other-campus',
      from: 'n-gate-1',
      to: 'n-foreign',
      distanceMeters: 10,
      wheelchairAccessible: true,
      hasStairs: false,
      hasTactilePaving: true,
      isShaded: true,
      surface: 'Concrete',
      instructionHint: 'cross-tenant link',
    },
  ];
  const route = findCampusRoute({
    institutionId: DEFAULT_INSTITUTION_ID,
    nodes: foreignNodes,
    edges: foreignEdges,
    fromNodeId: 'n-gate-1',
    toNodeId: 'n-foreign',
    mode: 'standard',
  });
  assert.equal(route.reachable, false);
});

test('no walkway edge cuts through the interior of any building footprint', () => {
  const nodeMap = new Map(SEED_NAV_NODES.map((n) => [n.id, n]));
  const pad = 2;
  for (const edge of SEED_NAV_EDGES) {
    const a = nodeMap.get(edge.from)!;
    const b = nodeMap.get(edge.to)!;
    const minEx = Math.min(a.x, b.x);
    const maxEx = Math.max(a.x, b.x);
    const minEy = Math.min(a.y, b.y);
    const maxEy = Math.max(a.y, b.y);
    for (const bldg of SEED_BUILDINGS) {
      const left = bldg.mapX - bldg.footprintW / 2 + pad;
      const right = bldg.mapX + bldg.footprintW / 2 - pad;
      const top = bldg.mapY - bldg.footprintH / 2 + pad;
      const bottom = bldg.mapY + bldg.footprintH / 2 - pad;
      const overlaps = maxEx > left && minEx < right && maxEy > top && minEy < bottom;
      assert.equal(
        overlaps,
        false,
        `Walkway edge ${edge.id} (${a.x},${a.y})->(${b.x},${b.y}) overlaps building ${bldg.code}`,
      );
    }
  }
});

