import { describe, expect, it } from 'vitest';
import { compareTrackToRoute, formatWalkedOn, latestCheckByRoute, trackForUpload, type RouteCheck } from './routeCheck';

const line: Array<[number, number]> = [
  [74.5, 42.5],
  [74.5, 42.6]
];

describe('guide check helpers', () => {
  it('measures the track and how much of it follows the route line', () => {
    const onLine = Array.from({ length: 8 }, (_, i) => ({ lat: 42.5 + i * 0.01, lon: 74.5, alt: 2000 }));
    const offLine = [
      { lat: 42.58, lon: 74.52, alt: null },
      { lat: 42.59, lon: 74.52, alt: null }
    ];
    const r = compareTrackToRoute([...onLine, ...offLine], line);
    expect(r.nearShare).toBe(0.8);
    expect(r.km).toBeGreaterThan(7.7);
    expect(compareTrackToRoute(onLine, []).nearShare).toBeNull();
  });

  it('thins long tracks evenly and keeps the ends', () => {
    const long = Array.from({ length: 4000 }, (_, i) => ({ lat: 42 + i * 1e-5, lon: 74, alt: i }));
    const up = trackForUpload(long);
    expect(up).toHaveLength(1500);
    expect(up[0]).toEqual([74, 42, 0]);
    expect(up.at(-1)).toEqual([74, 42.03999, 3999]);
  });

  it('keeps the newest check per route', () => {
    const c = (id: string, routeId: string, walkedOn: string): RouteCheck => ({
      id,
      routeId,
      walkedOn,
      guideName: 'G',
      guideOrg: '',
      verdict: 'matches',
      note: ''
    });
    const map = latestCheckByRoute([c('a', 'r1', '2026-06-01'), c('b', 'r1', '2026-09-01'), c('c', 'r2', '2026-01-01')]);
    expect(map.r1.id).toBe('b');
    expect(map.r2.id).toBe('c');
    expect(formatWalkedOn('2026-12-10')).toBe('10.12.2026');
  });
});
