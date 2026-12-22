import { distanceToPolylineMeters, haversineMeters } from './geo';

/**
 * Stretches of a route line where OpenStreetMap has no trail or road: the line there only shows
 * the direction. [from, to] are indexes of polyline points, in order and not overlapping. They are
 * written by scripts/mark-no-trail.mjs.
 */
export type NoTrailRanges = Array<[number, number]>;

type Line = Array<[number, number]>;

/** This close to the dashed line a hiker is finding their own way, not lost. */
export const NO_TRAIL_CORRIDOR_M = 500;

/** The line cut into what follows a trail and what does not; neighbours share their end point. */
export function splitByTrail(polyline: Line, noTrail?: NoTrailRanges): { trail: Line[]; noTrail: Line[] } {
  // The atlas tracks load after the routes themselves (see loadRouteTracks).
  if (polyline.length < 2) return { trail: [], noTrail: [] };
  const trail: Line[] = [];
  const gaps: Line[] = [];
  let at = 0;
  for (const [from, to] of noTrail ?? []) {
    if (from > at) trail.push(polyline.slice(at, from + 1));
    gaps.push(polyline.slice(from, to + 1));
    at = to;
  }
  if (at < polyline.length - 1) trail.push(polyline.slice(at));
  return { trail, noTrail: gaps };
}

/** Kilometres of the route without a trail on the map. */
export function noTrailKm(polyline: Line, noTrail?: NoTrailRanges): number {
  let m = 0;
  for (const line of splitByTrail(polyline, noTrail).noTrail) {
    for (let i = 1; i < line.length; i++) m += haversineMeters(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
  }
  return m / 1000;
}

export interface TrailPosition {
  /** Distance to the nearest real trail of the route (Infinity when it has none). */
  distanceMeters: number;
  nearestPoint: [number, number];
  /** On or near a stretch without a trail: no reason to call the hiker back to the line. */
  noTrailHere: boolean;
}

/**
 * Where the hiker is relative to the route. The way back always leads to a real trail: a straight
 * line drawn across a slope is not a place to return to.
 */
export function trailPosition(
  point: { lat: number; lon: number },
  polyline: Line,
  noTrail?: NoTrailRanges
): TrailPosition {
  if (!noTrail?.length || polyline.length < 2) {
    return { ...distanceToPolylineMeters(point, polyline), noTrailHere: false };
  }
  const nearest = (lines: Line[]) =>
    lines
      .map((line) => distanceToPolylineMeters(point, line))
      .reduce((a, b) => (b.distanceMeters < a.distanceMeters ? b : a), {
        distanceMeters: Infinity,
        nearestPoint: polyline[0]
      });
  const parts = splitByTrail(polyline, noTrail);
  const trail = nearest(parts.trail);
  const gap = nearest(parts.noTrail);
  // At a shared end point both are equally far: there the trail wins.
  const closerToGap = gap.distanceMeters < trail.distanceMeters - 1;
  return {
    ...trail,
    noTrailHere: closerToGap && gap.distanceMeters <= NO_TRAIL_CORRIDOR_M
  };
}
