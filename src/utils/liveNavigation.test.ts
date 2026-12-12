import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampTargetToAiouBounds,
  computeBearingDegrees,
  deriveBuildingGeoFromAnchor,
  estimateWalkMinutes,
  formatCardinalDirection,
  getAiouCampusBounds,
  haversineMeters,
  interpolateRoutePath,
  isQuotaErrorPayload,
  mapSvgTo3d,
  offsetGeoPointMeters,
  pickActiveStepIndex,
  sample3dPolylineProgress,
} from './liveNavigation';

test('haversineMeters and offsetGeoPointMeters compute accurate local distances', () => {
  const anchor = { lat: 33.68, lng: 73.04 };
  const north250 = offsetGeoPointMeters(anchor, 0, 250);
  const east150 = offsetGeoPointMeters(anchor, 150, 0);

  const dNorth = haversineMeters(anchor, north250);
  const dEast = haversineMeters(anchor, east150);

  assert.ok(Math.abs(dNorth - 250) < 3, `Expected ~250m north, got ${dNorth}`);
  assert.ok(Math.abs(dEast - 150) < 3, `Expected ~150m east, got ${dEast}`);
});

test('computeBearingDegrees and formatCardinalDirection map headings properly', () => {
  const origin = { lat: 33.68, lng: 73.04 };
  const northPt = offsetGeoPointMeters(origin, 0, 120);
  const eastPt = offsetGeoPointMeters(origin, 120, 0);
  const southWestPt = offsetGeoPointMeters(origin, -120, -120);

  assert.equal(formatCardinalDirection(computeBearingDegrees(origin, northPt)), 'N');
  assert.equal(formatCardinalDirection(computeBearingDegrees(origin, eastPt)), 'E');
  assert.equal(formatCardinalDirection(computeBearingDegrees(origin, southWestPt)), 'SW');
});

test('deriveBuildingGeoFromAnchor and getAiouCampusBounds constrain positions inside AIOU', () => {
  const centerAnchor = { lat: 33.685, lng: 73.055 };
  const bounds = getAiouCampusBounds(centerAnchor);
  assert.ok(bounds.north > centerAnchor.lat && bounds.south < centerAnchor.lat);
  assert.ok(bounds.east > centerAnchor.lng && bounds.west < centerAnchor.lng);

  const derived = deriveBuildingGeoFromAnchor(
    centerAnchor,
    { mapX: 560, mapY: 360 },
    { mapX: 760, mapY: 160 },
    0.42,
  );
  assert.ok(derived.lat > centerAnchor.lat && derived.lat < bounds.north);
  assert.ok(derived.lng > centerAnchor.lng && derived.lng < bounds.east);
});

test('mapSvgTo3d, clampTargetToAiouBounds, and sample3dPolylineProgress map 3D campus space', () => {
  const center = mapSvgTo3d(560, 360);
  assert.deepEqual(center, { x: 0, z: 0 });

  const clamped = clampTargetToAiouBounds(99, -99);
  assert.deepEqual(clamped, { x: 24, z: -14 });

  const sampleMid = sample3dPolylineProgress(
    [
      { x: 0, y: 0.2, z: 10 },
      { x: 0, y: 0.2, z: 0 },
      { x: 10, y: 0.2, z: 0 },
    ],
    0.5,
  );
  assert.ok(sampleMid);
  assert.ok(Math.abs(sampleMid.position.x) < 0.05 && Math.abs(sampleMid.position.z) < 0.05);
});

test('interpolateRoutePath tracks progress smoothly from start to finish', () => {
  const a = { lat: 33.68, lng: 73.04 };
  const b = offsetGeoPointMeters(a, 100, 0);
  const c = offsetGeoPointMeters(b, 0, 100);

  const start = interpolateRoutePath([a, b, c], 0);
  const mid = interpolateRoutePath([a, b, c], 0.5);
  const end = interpolateRoutePath([a, b, c], 1);

  assert.deepEqual(start, a);
  assert.deepEqual(end, c);
  assert.ok(mid && haversineMeters(mid, b) < 5);
});

test('pickActiveStepIndex advances past completed step endpoints and estimates ETA', () => {
  const p0 = { lat: 33.68, lng: 73.04 };
  const p1 = offsetGeoPointMeters(p0, 0, 80);
  const p2 = offsetGeoPointMeters(p1, 80, 0);

  const steps = [
    { instruction: 'Walk north 80m', maneuver: 'STRAIGHT', distanceMeters: 80, endLocation: p1 },
    { instruction: 'Turn right 80m', maneuver: 'TURN_RIGHT', distanceMeters: 80, endLocation: p2 },
  ];

  assert.equal(pickActiveStepIndex(p0, steps), 0);
  assert.equal(pickActiveStepIndex(p1, steps), 1);
  assert.equal(estimateWalkMinutes(10, 'wheelchair'), 0);
  assert.ok(estimateWalkMinutes(260, 'wheelchair') >= 4);
});

test('isQuotaErrorPayload flags quota errors without false positives on normal messages', () => {
  assert.equal(isQuotaErrorPayload(new Error('RESOURCE_EXHAUSTED: quota exceeded')), true);
  assert.equal(isQuotaErrorPayload(new Error('OVER_QUERY_LIMIT')), true);
  assert.equal(isQuotaErrorPayload(new Error('Network offline')), false);
});
