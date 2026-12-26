import { distanceToPolylineMeters, haversineMeters } from './geo';

/**
 * Pure safety logic used while someone is on a trail: leaving the track, progress along it,
 * sunset and the "time to turn back" alarm. Kept free of React/DOM so it can be unit-tested.
 */

/** Further than this from the track (after subtracting GPS error) counts as off the trail. */
export const OFF_TRAIL_M = 100;
/** Must come back closer than this to count as back on the trail (hysteresis, no flapping). */
export const BACK_ON_TRAIL_M = 60;
/** Only watch when the person is plausibly on this route, not at home in the city. */
export const MONITOR_RADIUS_M = 5000;
/** At most this much of the reported GPS error is forgiven. */
const MAX_ACCURACY_CREDIT_M = 50;
/** Repeat the alert while still off the trail. */
export const OFF_TRAIL_REPEAT_MS = 5 * 60 * 1000;

export interface OffTrailState {
  off: boolean;
  /** Consecutive fixes beyond the threshold (needs 2 to raise the alarm). */
  strikes: number;
  lastAlertAt: number;
}

export const INITIAL_OFF_TRAIL_STATE: OffTrailState = { off: false, strikes: 0, lastAlertAt: 0 };

/** Distance from the track minus (part of) the GPS error: a 40 m fix 120 m away is not "off". */
export function effectiveTrailDistance(distanceM: number, accuracyM: number | null | undefined): number {
  const credit = Math.min(Math.max(accuracyM ?? 0, 0), MAX_ACCURACY_CREDIT_M);
  return Math.max(0, distanceM - credit);
}

/** Advances the off-trail state with a new GPS fix. `alert` is true when the user should be warned now. */
export function nextOffTrailState(
  prev: OffTrailState,
  distanceM: number,
  accuracyM: number | null | undefined,
  nowMs: number
): { state: OffTrailState; alert: boolean } {
  if (!Number.isFinite(distanceM) || distanceM > MONITOR_RADIUS_M) {
    return { state: INITIAL_OFF_TRAIL_STATE, alert: false };
  }
  const effective = effectiveTrailDistance(distanceM, accuracyM);

  if (prev.off) {
    if (distanceM < BACK_ON_TRAIL_M) return { state: INITIAL_OFF_TRAIL_STATE, alert: false };
    if (nowMs - prev.lastAlertAt >= OFF_TRAIL_REPEAT_MS) {
      return { state: { ...prev, lastAlertAt: nowMs }, alert: true };
    }
    return { state: prev, alert: false };
  }

  if (effective > OFF_TRAIL_M) {
    const strikes = prev.strikes + 1;
    if (strikes >= 2) return { state: { off: true, strikes, lastAlertAt: nowMs }, alert: true };
    return { state: { ...prev, strikes }, alert: false };
  }
  return { state: { ...prev, strikes: 0 }, alert: false };
}

export interface TrackProgress {
  /** Metres along the track from its start to the point nearest to the user. */
  alongM: number;
  /**
   * The same place on the LAST pass of the track. Differs from alongM where a recorded track comes
   * back along the trail it went out on. Missing: the track passes here once.
   */
  lastPassM?: number;
  totalM: number;
  /** Straight-line distance from the user to the track. */
  offsetM: number;
}

/** Two passes of the same trail differ by GPS error; different trails lie further apart than this. */
const SAME_TRAIL_M = 40;

/** Where along the track the user is (nearest segment, measured from the start). */
export function trackProgress(point: { lat: number; lon: number }, polyline: [number, number][]): TrackProgress {
  let totalM = 0;
  const cumulative: number[] = [0];
  for (let i = 1; i < polyline.length; i++) {
    const [lonA, latA] = polyline[i - 1];
    const [lonB, latB] = polyline[i];
    totalM += haversineMeters(latA, lonA, latB, lonB);
    cumulative.push(totalM);
  }
  if (polyline.length < 2) {
    const { distanceMeters } = distanceToPolylineMeters(point, polyline);
    return { alongM: 0, totalM: 0, offsetM: distanceMeters };
  }

  let best = { distSq: Infinity, index: 0, t: 0 };
  const cosLat = Math.cos((point.lat * Math.PI) / 180);
  const toXY = (lon: number, lat: number): [number, number] => [
    (lon - point.lon) * 111320 * cosLat,
    (lat - point.lat) * 111320
  ];
  for (let i = 0; i < polyline.length - 1; i++) {
    const [ax, ay] = toXY(polyline[i][0], polyline[i][1]);
    const [bx, by] = toXY(polyline[i + 1][0], polyline[i + 1][1]);
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const distSq = px * px + py * py;
    if (distSq < best.distSq) best = { distSq, index: i, t };
  }
  const segLen = cumulative[best.index + 1] - cumulative[best.index];
  const alongM = cumulative[best.index] + segLen * best.t;

  // Other passes are looked for around the nearest point of the track, not around the user: someone
  // standing between the two sides of a loop is still on one side only.
  const [aLon, aLat] = polyline[best.index];
  const [bLon, bLat] = polyline[best.index + 1];
  const [hx, hy] = toXY(aLon + (bLon - aLon) * best.t, aLat + (bLat - aLat) * best.t);
  let lastPassM = alongM;
  let passDist = Infinity; // closest approach within the current pass; Infinity between passes
  for (let i = best.index + 1; i < polyline.length - 1; i++) {
    const [ax, ay] = toXY(polyline[i][0], polyline[i][1]);
    const [bx, by] = toXY(polyline[i + 1][0], polyline[i + 1][1]);
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((hx - ax) * dx + (hy - ay) * dy) / lenSq)) : 0;
    const dist = Math.hypot(ax + t * dx - hx, ay + t * dy - hy);
    if (dist > SAME_TRAIL_M) {
      passDist = Infinity;
    } else if (dist < passDist) {
      passDist = dist;
      lastPassM = cumulative[i] + (cumulative[i + 1] - cumulative[i]) * t;
    }
  }

  return {
    alongM,
    lastPassM,
    totalM,
    offsetM: Math.sqrt(best.distSq)
  };
}

/**
 * Start and finish within 300 m: the track ends where it began, so the way back is "forward to the
 * finish". True for real loops and for recorded out-and-back hikes.
 */
export function isLoopTrack(polyline: [number, number][]): boolean {
  if (polyline.length < 3) return false;
  const [lonA, latA] = polyline[0];
  const [lonB, latB] = polyline[polyline.length - 1];
  return haversineMeters(latA, lonA, latB, lonB) < 300;
}

/**
 * Hours needed to get back to the trailhead from the current position.
 * Out-and-back: the descent takes ~45% of the route time (same rule as the route card's
 * turn-back time), scaled by how far along the track the user is. Loop: the rest of the loop, counted
 * from the last time the track passes here, so a trail walked both ways is not walked to the far end
 * and back again.
 */
export function estimateReturnHours(
  progress: TrackProgress,
  estimatedHours: number,
  loop: boolean
): number {
  if (progress.totalM <= 0) return 0;
  const alongM = loop ? (progress.lastPassM ?? progress.alongM) : progress.alongM;
  const fraction = Math.min(1, Math.max(0, alongM / progress.totalM));
  const hours = loop ? (1 - fraction) * estimatedHours : fraction * Math.max(1.5, estimatedHours * 0.45);
  // getting back onto the track from where the user is: ~3 km/h on rough ground
  return hours + progress.offsetM / 3000;
}

/** Hours to reach the finish / summit from the current position (the "up" part of the route). */
export function estimateHoursToFinish(progress: TrackProgress, estimatedHours: number, loop: boolean): number {
  if (progress.totalM <= 0) return 0;
  const remaining = Math.min(1, Math.max(0, 1 - progress.alongM / progress.totalM));
  return remaining * (loop ? estimatedHours : estimatedHours * 0.55);
}

/**
 * Sunset (UTC ms) for a place and day, NOAA solar position formulas, accurate to a few minutes.
 * Works offline. Mountains block the low sun earlier, so callers keep a safety buffer.
 * Returns null during polar day/night (never happens in Kyrgyzstan).
 */
export function computeSunsetMs(lat: number, lon: number, dayMs: number): number | null {
  const rad = Math.PI / 180;
  const date = new Date(dayMs);
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - startOfYear) / 86400000);
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const cosHa =
    Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const ha = Math.acos(cosHa) / rad;
  const sunsetMinutesUtc = 720 - 4 * (lon - ha) - eqTime;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + sunsetMinutesUtc * 60000;
}

/** Warn this long before the real turn-back moment. */
export const TURN_BACK_WARNING_MS = 30 * 60 * 1000;
/** Extra margin before sunset: in the mountains it gets dark in the valleys earlier. */
export const SUNSET_BUFFER_MS = 30 * 60 * 1000;

export type TurnBackLevel = 'ok' | 'soon' | 'now';

export function turnBackStatus(
  sunsetMs: number,
  returnHours: number,
  nowMs: number
): { level: TurnBackLevel; turnBackAtMs: number } {
  const turnBackAtMs = sunsetMs - SUNSET_BUFFER_MS - returnHours * 3600 * 1000;
  const level: TurnBackLevel =
    nowMs >= turnBackAtMs ? 'now' : nowMs >= turnBackAtMs - TURN_BACK_WARNING_MS ? 'soon' : 'ok';
  return { level, turnBackAtMs };
}

/** Distance walked and climb from recorded points; ignores GPS altitude noise under 5 m. */
export function summarizeBreadcrumbs(points: { lat: number; lon: number; alt?: number | null }[]): {
  distanceM: number;
  gainM: number;
} {
  let distanceM = 0;
  let gainM = 0;
  let refAlt: number | null = null;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) distanceM += haversineMeters(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
    const alt = points[i].alt;
    if (typeof alt !== 'number' || !Number.isFinite(alt)) continue;
    if (refAlt === null) {
      refAlt = alt;
    } else if (alt - refAlt >= 5) {
      gainM += alt - refAlt;
      refAlt = alt;
    } else if (refAlt - alt >= 5) {
      refAlt = alt;
    }
  }
  return { distanceM, gainM: Math.round(gainM) };
}
