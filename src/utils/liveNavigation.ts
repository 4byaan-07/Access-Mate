import type { RoutingMode } from '../types/campus';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface LiveRouteStep {
  instruction: string;
  maneuver: string;
  distanceMeters: number;
  endLocation?: GeoPoint;
}

const EARTH_RADIUS_METERS = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const WALK_SPEED_MPS: Record<RoutingMode, number> = {
  wheelchair: 1.05,
  standard: 1.32,
  visual: 0.94,
  shaded: 1.15,
};

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function computeBearingDegrees(from: GeoPoint, to: GeoPoint): number {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const raw = Math.atan2(y, x) * RAD_TO_DEG;
  return (raw + 360) % 360;
}

export function formatCardinalDirection(bearingDeg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const normalized = ((bearingDeg % 360) + 360) % 360;
  return dirs[Math.round(normalized / 45) % 8];
}

/**
 * Translates a Places-resolved anchor coordinate by local east/north meters.
 */
export function offsetGeoPointMeters(
  anchor: GeoPoint,
  eastMeters: number,
  northMeters: number,
): GeoPoint {
  const dLat = (northMeters / EARTH_RADIUS_METERS) * RAD_TO_DEG;
  const cosLat = Math.max(0.2, Math.cos(anchor.lat * DEG_TO_RAD));
  const dLng = (eastMeters / (EARTH_RADIUS_METERS * cosLat)) * RAD_TO_DEG;
  return {
    lat: Number((anchor.lat + dLat).toFixed(6)),
    lng: Number((anchor.lng + dLng).toFixed(6)),
  };
}

export const AIOU_SVG_CENTER = { mapX: 560, mapY: 360 } as const;

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/**
 * Returns strict lat/lng bounds tightly enclosing AIOU Sector H-8 campus (~640m E/W, ~440m N/S)
 * so map panning/zooming never leaves university boundaries.
 */
export function getAiouCampusBounds(anchor: GeoPoint): GeoBounds {
  const nw = offsetGeoPointMeters(anchor, -320, 220);
  const se = offsetGeoPointMeters(anchor, 320, -220);
  return {
    north: nw.lat,
    south: se.lat,
    east: se.lng,
    west: nw.lng,
  };
}

/**
 * Computes an internal campus block's position relative to a Places-resolved campus center anchor
 * using the verified schematic vector coordinates (SVG Y axis grows southward).
 */
export function deriveBuildingGeoFromAnchor(
  anchor: GeoPoint,
  referencePoint: { mapX: number; mapY: number },
  targetBuilding: { mapX: number; mapY: number },
  metersPerUnit = 0.42,
): GeoPoint {
  const eastMeters = (targetBuilding.mapX - referencePoint.mapX) * metersPerUnit;
  const northMeters = (referencePoint.mapY - targetBuilding.mapY) * metersPerUnit;
  return offsetGeoPointMeters(anchor, eastMeters, northMeters);
}

/**
 * Maps 2D AIOU schematic coordinates (1120x720) to centered 3D Three.js world space (Y-up).
 * 1 unit = 20 SVG pixels -> campus width = 56 units (-28..28), depth = 36 units (-18..18).
 */
export function mapSvgTo3d(x: number, y: number): { x: number; z: number } {
  return {
    x: Number(((x - AIOU_SVG_CENTER.mapX) / 20).toFixed(4)),
    z: Number(((y - AIOU_SVG_CENTER.mapY) / 20).toFixed(4)),
  };
}

/**
 * Clamps OrbitControls target strictly inside AIOU Sector H-8 university grounds.
 */
export function clampTargetToAiouBounds(x: number, z: number): { x: number; z: number } {
  return {
    x: Math.max(-24, Math.min(24, x)),
    z: Math.max(-14, Math.min(14, z)),
  };
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export function sample3dPolylineProgress(
  points: Point3D[],
  progress: number,
): { position: Point3D; yawRadians: number; segmentIndex: number } | null {
  if (points.length === 0) return null;
  if (points.length === 1) {
    return { position: points[0], yawRadians: 0, segmentIndex: 0 };
  }
  const clamped = Math.max(0, Math.min(1, progress));
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dz = points[i + 1].z - points[i].z;
    const len = Math.hypot(dx, dz);
    segLengths.push(len);
    total += len;
  }
  if (total <= 0.001) {
    return { position: points[points.length - 1], yawRadians: 0, segmentIndex: points.length - 2 };
  }
  const target = total * clamped;
  let traversed = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (traversed + segLen >= target || i === segLengths.length - 1) {
      const ratio = segLen > 0 ? Math.min(1, Math.max(0, (target - traversed) / segLen)) : 0;
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const yawRadians = Math.atan2(dx, dz);
      return {
        position: {
          x: a.x + dx * ratio,
          y: a.y + (b.y - a.y) * ratio,
          z: a.z + dz * ratio,
        },
        yawRadians,
        segmentIndex: i,
      };
    }
    traversed += segLen;
  }
  return { position: points[points.length - 1], yawRadians: 0, segmentIndex: points.length - 2 };
}

/**
 * Interpolates smoothly along a sequence of polyline coordinates for simulation mode.
 */
export function interpolateRoutePath(path: GeoPoint[], progress: number): GeoPoint | null {
  if (path.length === 0) return null;
  if (path.length === 1) return path[0];
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped === 0) return path[0];
  if (clamped === 1) return path[path.length - 1];

  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const len = haversineMeters(path[i], path[i + 1]);
    segLengths.push(len);
    total += len;
  }
  if (total <= 0.1) return path[path.length - 1];

  const targetDist = total * clamped;
  let traversed = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i];
    if (traversed + segLen >= targetDist || i === segLengths.length - 1) {
      const localRatio = segLen > 0 ? Math.min(1, Math.max(0, (targetDist - traversed) / segLen)) : 0;
      const a = path[i];
      const b = path[i + 1];
      return {
        lat: Number((a.lat + (b.lat - a.lat) * localRatio).toFixed(6)),
        lng: Number((a.lng + (b.lng - a.lng) * localRatio).toFixed(6)),
      };
    }
    traversed += segLen;
  }
  return path[path.length - 1];
}

export function pickActiveStepIndex(
  userPos: GeoPoint,
  steps: LiveRouteStep[],
  arrivalThresholdMeters = 18,
): number {
  if (steps.length === 0) return 0;
  for (let i = 0; i < steps.length; i++) {
    const endLoc = steps[i].endLocation;
    if (!endLoc) return i;
    if (haversineMeters(userPos, endLoc) > arrivalThresholdMeters) {
      return i;
    }
  }
  return steps.length - 1;
}

export function estimateWalkMinutes(distanceMeters: number, mode: RoutingMode): number {
  if (distanceMeters <= 12) return 0;
  return Math.max(1, Math.ceil(distanceMeters / (WALK_SPEED_MPS[mode] * 60)));
}

export function isQuotaErrorPayload(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message} ${String((err as { code?: unknown; status?: unknown }).code ?? '')} ${String((err as { status?: unknown }).status ?? '')}`
      : String(err);
  return (
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('OverQuotaMapError') ||
    text.includes('QuotaExceededError') ||
    text.includes('429')
  );
}

