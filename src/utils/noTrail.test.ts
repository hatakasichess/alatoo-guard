import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from '../data/routes';
import { noTrailKm, splitByTrail, trailPosition } from './noTrail';

// 1° of latitude is about 111 km: points 0.01° apart are 1.1 km apart.
const LINE: Array<[number, number]> = [
  [75, 42],
  [75, 42.01],
  [75, 42.02],
  [75, 42.03]
];

describe('stretches of a route without a trail', () => {
  it('cuts the line into trail and no-trail parts that share their ends', () => {
    expect(splitByTrail(LINE, [[1, 2]])).toEqual({
      trail: [LINE.slice(0, 2), LINE.slice(2)],
      noTrail: [LINE.slice(1, 3)]
    });
    expect(splitByTrail(LINE)).toEqual({ trail: [LINE], noTrail: [] });
    expect(splitByTrail(LINE, [[0, 3]])).toEqual({ trail: [], noTrail: [LINE] });
    expect(splitByTrail([], [[1, 2]])).toEqual({ trail: [], noTrail: [] });
    expect(noTrailKm(LINE, [[1, 2]])).toBeCloseTo(1.11, 1);
    expect(noTrailKm(LINE)).toBe(0);
  });

  it('does not call the hiker back to a line that is not a trail', () => {
    // 330 m to the side of the middle of the stretch
    const p = trailPosition({ lat: 42.015, lon: 75.004 }, LINE, [[1, 2]]);
    expect(p.noTrailHere).toBe(true);
    // the same place on an ordinary trail is off the trail
    const q = trailPosition({ lat: 42.015, lon: 75.004 }, LINE);
    expect(q.noTrailHere).toBe(false);
    expect(q.distanceMeters).toBeGreaterThan(300);
  });

  it('leads back to the real trail when the hiker is far from the dashed line too', () => {
    const p = trailPosition({ lat: 42.0145, lon: 75.012 }, LINE, [[1, 2]]); // ~990 m to the side
    expect(p.noTrailHere).toBe(false);
    expect(p.nearestPoint).toEqual([75, 42.01]);
  });

  it('still warns next to the trail part of the same route', () => {
    const p = trailPosition({ lat: 42.005, lon: 75.003 }, LINE, [[1, 2]]);
    expect(p.noTrailHere).toBe(false);
    expect(p.distanceMeters).toBeGreaterThan(200);
  });

  it('never leads back when the whole route has no trail', () => {
    expect(trailPosition({ lat: 42.015, lon: 75.004 }, LINE, [[0, 3]]).noTrailHere).toBe(true);
    // far away there is still no trail to point at: the safety watcher ignores an infinite distance
    expect(trailPosition({ lat: 42.015, lon: 75.02 }, LINE, [[0, 3]]).distanceMeters).toBe(Infinity);
  });
});

describe('no-trail marks in the route data', () => {
  it('are ordered, do not overlap and fit the line', () => {
    for (const r of MOUNTAIN_ROUTES) {
      let at = 0;
      for (const [from, to] of r.noTrail ?? []) {
        expect(from, r.id).toBeGreaterThanOrEqual(at);
        expect(to, r.id).toBeGreaterThan(from);
        expect(to, r.id).toBeLessThan(r.polyline.length);
        at = to;
      }
    }
  });
});
