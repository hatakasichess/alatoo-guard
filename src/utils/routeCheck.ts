import { distanceToPolylineMeters, haversineMeters } from './geo';

/** An approved guide check as the server publishes it (no contact, no track). */
export interface RouteCheck {
  id: string;
  routeId: string;
  guideName: string;
  guideOrg: string;
  walkedOn: string;
  verdict: 'matches' | 'differs';
  note: string;
}

interface TrackPoint {
  lat: number;
  lon: number;
  alt: number | null;
}

const MAX_UPLOAD_POINTS = 1500;
/** A track point this close to the route line counts as "on the route". */
export const NEAR_ROUTE_M = 150;

/** Length of the recorded track and the share of its points within NEAR_ROUTE_M of the route line. */
export function compareTrackToRoute(
  track: TrackPoint[],
  polyline: Array<[number, number]>
): { km: number; nearShare: number | null } {
  let m = 0;
  for (let i = 1; i < track.length; i++) {
    m += haversineMeters(track[i - 1].lat, track[i - 1].lon, track[i].lat, track[i].lon);
  }
  if (polyline.length < 2 || track.length === 0) return { km: m / 1000, nearShare: null };
  const near = track.filter((p) => distanceToPolylineMeters(p, polyline).distanceMeters <= NEAR_ROUTE_M).length;
  return { km: m / 1000, nearShare: near / track.length };
}

/** [[lon, lat, alt], ...] evenly thinned to what the server keeps. */
export function trackForUpload(track: TrackPoint[]): Array<[number, number, number | null]> {
  const pick =
    track.length <= MAX_UPLOAD_POINTS
      ? track
      : Array.from(
          { length: MAX_UPLOAD_POINTS },
          (_, i) => track[Math.round((i * (track.length - 1)) / (MAX_UPLOAD_POINTS - 1))]
        );
  return pick.map((p) => [
    Number(p.lon.toFixed(5)),
    Number(p.lat.toFixed(5)),
    p.alt === null ? null : Math.round(p.alt)
  ]);
}

/** The most recent approved check per route. */
export function latestCheckByRoute(checks: RouteCheck[]): Record<string, RouteCheck> {
  const out: Record<string, RouteCheck> = {};
  for (const c of checks) {
    const prev = out[c.routeId];
    if (!prev || c.walkedOn > prev.walkedOn) out[c.routeId] = c;
  }
  return out;
}

/** "2026-12-10" → "10.12.2026" */
export function formatWalkedOn(day: string): string {
  const [y, m, d] = day.split('-');
  return y && m && d ? `${d}.${m}.${y}` : day;
}
