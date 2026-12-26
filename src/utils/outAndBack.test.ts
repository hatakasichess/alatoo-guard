import { describe, expect, it } from 'vitest';
import { estimateReturnHours, isLoopTrack, trackProgress } from './trailSafety';

// Everything is laid out in metres around one point; x is east, y is north.
type XY = [number, number];
const LAT = 42.5;
const LON = 74.5;
const M_LAT = 111_320;
const M_LON = 111_320 * Math.cos((LAT * Math.PI) / 180);
const lonLat = ([x, y]: XY): [number, number] => [LON + x / M_LON, LAT + y / M_LAT];

/** Points every `step` metres along the corners. */
function walk(corners: XY[], step = 50): XY[] {
  const out: XY[] = [corners[0]];
  for (let i = 1; i < corners.length; i++) {
    const [ax, ay] = corners[i - 1];
    const [bx, by] = corners[i];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}
/** GPS error of up to `max` metres, the same on every run. */
function noisy(points: XY[], max: number, seed = 7): XY[] {
  let s = seed;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647) * 2 - 1;
  return points.map(([x, y]) => [x + rnd() * max * 0.7, y + rnd() * max * 0.7]);
}
/** The way the app does it (useTrailSafety). */
function hoursBack(at: XY, track: XY[], estimatedHours: number): number {
  const polyline = track.map(lonLat);
  const [lon, lat] = lonLat(at);
  return estimateReturnHours(trackProgress({ lat, lon }, polyline), estimatedHours, isLoopTrack(polyline));
}
const within = (value: number, expected: number, share: number) => {
  expect(value).toBeGreaterThan(expected * (1 - share) - 0.05);
  expect(value).toBeLessThan(expected * (1 + share) + 0.05);
};

const OUT = walk([[0, 0], [0, 6000]]);
const THERE_AND_BACK = [...OUT, ...OUT.slice(0, -1).reverse()];

describe('a track recorded out and back on the same trail', () => {
  it.each([300, 1500, 3000, 4500, 5900])('%i m from the start: about the same as for the one-way line', (y) => {
    within(hoursBack([0, y], THERE_AND_BACK, 6), hoursBack([0, y], OUT, 6), 0.15);
  });

  it('grows with the distance from the start', () => {
    const hours = [300, 1500, 3000, 4500, 5900].map((y) => hoursBack([0, y], THERE_AND_BACK, 6));
    expect([...hours].sort((a, b) => a - b)).toEqual(hours);
    expect(hours[0]).toBeLessThan(0.3);
  });

  it.each([1, 2, 3])('with GPS error in both directions (%i)', (seed) => {
    const track = [...noisy(OUT, 12, seed), ...noisy(OUT.slice(0, -1).reverse(), 12, seed + 50)];
    for (const y of [400, 1700, 3100, 4600]) within(hoursBack([5, y], track, 6), hoursBack([0, y], OUT, 6), 0.2);
  });

  it('with far fewer points on the way back', () => {
    const track = [...OUT, ...walk([[0, 6000], [0, 0]], 1500).slice(1)];
    for (const y of [400, 1700, 3100, 4600]) within(hoursBack([0, y], track, 6), hoursBack([0, y], OUT, 6), 0.15);
  });

  it('for someone standing 70 m from the trail', () => {
    const track = [...OUT, ...OUT.slice(0, -1).reverse().map(([x, y]): XY => [x - 25, y])];
    within(hoursBack([70, 1500], track, 6), hoursBack([70, 1500], OUT, 6), 0.2);
    within(hoursBack([-95, 1500], track, 6), hoursBack([-70, 1500], OUT, 6), 0.2);
  });

  it('on a winding trail', () => {
    const out = walk([[0, 0], [900, 700], [400, 1900], [1500, 2600], [1300, 4200], [2300, 5000]]);
    const track = [...out, ...out.slice(0, -1).reverse()];
    for (const i of [10, 40, 70, 100]) within(hoursBack(out[i], track, 6), hoursBack(out[i], out, 6), 0.15);
  });
});

describe('a trail to a loop and back by the same trail', () => {
  // 3 km up, a 4 km loop, the same 3 km down.
  const stem = walk([[0, 0], [0, 3000]]);
  const ring = walk([[0, 3000], [1000, 3000], [1000, 4000], [0, 4000], [0, 3000]]);
  const track = [...stem, ...ring.slice(1), ...stem.slice(0, -1).reverse()];

  it('on the shared trail only the trail down is left', () => {
    within(hoursBack([0, 1000], track, 5), 0.5, 0.15);
    within(hoursBack([0, 2500], track, 5), 1.25, 0.15);
  });

  it('on the loop the rest of the loop and the trail down are left', () => {
    within(hoursBack([1000, 3500], track, 5), (2500 + 3000) / 2000, 0.05);
    within(hoursBack([500, 4000], track, 5), (1500 + 3000) / 2000, 0.05);
  });
});

describe('real loops keep their numbers', () => {
  const square = walk([[0, 0], [2000, 0], [2000, 2000], [0, 2000], [0, 60]]);
  const rest = (alongM: number) => ((7940 - alongM) / 7940) * 4;

  it('the way back is the rest of the loop', () => {
    within(hoursBack([500, 0], square, 4), rest(500), 0.01);
    within(hoursBack([2000, 1000], square, 4), rest(3000), 0.01);
    within(hoursBack([500, 2000], square, 4), rest(5500), 0.01);
  });

  // Up one side of a valley and down the other, 120 m apart.
  const narrow = walk([[0, 0], [0, 3000], [120, 3000], [120, 0]]);

  it('two sides 120 m apart are two trails', () => {
    within(hoursBack([0, 1000], narrow, 4), (5120 / 6120) * 4, 0.02);
    within(hoursBack([120, 1000], narrow, 4), (1000 / 6120) * 4, 0.02);
  });

  it('also for someone who stands between the two sides', () => {
    within(hoursBack([50, 1000], narrow, 4), (5120 / 6120) * 4, 0.03);
  });
});

describe('one-way lines keep their numbers', () => {
  it('45% of the route time from the far end', () => {
    expect(hoursBack([0, 6000], OUT, 6)).toBeCloseTo(2.7, 2);
    expect(hoursBack([0, 3000], OUT, 6)).toBeCloseTo(1.35, 2);
  });
});
