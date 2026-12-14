import { describe, expect, it } from 'vitest';
import {
  computeSunsetMs,
  estimateReturnHours,
  INITIAL_OFF_TRAIL_STATE,
  isLoopTrack,
  nextOffTrailState,
  OFF_TRAIL_REPEAT_MS,
  summarizeBreadcrumbs,
  trackProgress,
  turnBackStatus
} from './trailSafety';

const line: [number, number][] = [
  [74.48, 42.56],
  [74.49, 42.56],
  [74.5, 42.56]
];

describe('off-trail detection', () => {
  it('needs two fixes beyond 100 m before alerting', () => {
    const a = nextOffTrailState(INITIAL_OFF_TRAIL_STATE, 180, 10, 1000);
    expect(a.alert).toBe(false);
    const b = nextOffTrailState(a.state, 190, 10, 2000);
    expect(b.alert).toBe(true);
    expect(b.state.off).toBe(true);
  });

  it('forgives GPS error up to 50 m', () => {
    let s = INITIAL_OFF_TRAIL_STATE;
    for (let i = 0; i < 5; i++) {
      const r = nextOffTrailState(s, 140, 45, i * 1000);
      expect(r.alert).toBe(false);
      s = r.state;
    }
  });

  it('repeats every 5 minutes while off and resets back on the trail', () => {
    let s = nextOffTrailState(nextOffTrailState(INITIAL_OFF_TRAIL_STATE, 200, 5, 0).state, 200, 5, 1).state;
    expect(nextOffTrailState(s, 200, 5, 60_000).alert).toBe(false);
    expect(nextOffTrailState(s, 200, 5, OFF_TRAIL_REPEAT_MS + 1).alert).toBe(true);
    s = nextOffTrailState(s, 80, 5, 2).state; // between 60 and 100: still off (hysteresis)
    expect(s.off).toBe(true);
    s = nextOffTrailState(s, 40, 5, 3).state;
    expect(s.off).toBe(false);
  });

  it('ignores people far away from the route', () => {
    const r = nextOffTrailState(INITIAL_OFF_TRAIL_STATE, 30_000, 5, 0);
    expect(nextOffTrailState(r.state, 30_000, 5, 1).alert).toBe(false);
  });
});

describe('track progress and return time', () => {
  it('measures distance along the track', () => {
    const p = trackProgress({ lat: 42.5601, lon: 74.49 }, line);
    expect(p.totalM).toBeGreaterThan(1600);
    expect(p.alongM / p.totalM).toBeCloseTo(0.5, 1);
    expect(p.offsetM).toBeLessThan(20);
  });

  it('return time grows with progress on out-and-back routes', () => {
    const near = estimateReturnHours({ alongM: 100, totalM: 4000, offsetM: 0 }, 5, false);
    const far = estimateReturnHours({ alongM: 4000, totalM: 4000, offsetM: 0 }, 5, false);
    expect(near).toBeLessThan(0.1);
    expect(far).toBeCloseTo(2.25, 2);
  });

  it('on loops the way back is the rest of the loop', () => {
    expect(isLoopTrack([...line, [74.4801, 42.5601]])).toBe(true);
    expect(isLoopTrack(line)).toBe(false);
    expect(estimateReturnHours({ alongM: 1000, totalM: 4000, offsetM: 0 }, 4, true)).toBeCloseTo(3, 2);
  });
});

describe('sunset and turn-back', () => {
  const bishkekHM = (ms: number) => new Date(ms + 6 * 3600_000).toISOString().slice(11, 16);

  it('computes Bishkek sunset from solar geometry', () => {
    const june = computeSunsetMs(42.87, 74.59, Date.UTC(2026, 5, 21, 6));
    const dec = computeSunsetMs(42.87, 74.59, Date.UTC(2026, 11, 21, 6));
    // Solar noon in Bishkek is ~13:00 (UTC+6 at 74.6°E); day length ~15h14 in June, ~9h06 in
    // December, so sunset is ~20:40 and ~17:33 local time.
    expect(Math.abs(Date.parse(`2026-06-21T${bishkekHM(june!)}:00Z`) - Date.parse('2026-06-21T20:40:00Z'))).toBeLessThan(8 * 60_000);
    expect(Math.abs(Date.parse(`2026-12-21T${bishkekHM(dec!)}:00Z`) - Date.parse('2026-12-21T17:33:00Z'))).toBeLessThan(8 * 60_000);
  });

  it('warns 30 min before the turn-back moment', () => {
    const sunset = Date.UTC(2026, 6, 1, 15, 0);
    const turnAt = sunset - 30 * 60_000 - 2 * 3600_000;
    expect(turnBackStatus(sunset, 2, turnAt - 60 * 60_000).level).toBe('ok');
    expect(turnBackStatus(sunset, 2, turnAt - 10 * 60_000).level).toBe('soon');
    expect(turnBackStatus(sunset, 2, turnAt + 1).level).toBe('now');
  });
});

describe('breadcrumb summary', () => {
  it('sums distance and ignores altitude jitter', () => {
    const s = summarizeBreadcrumbs([
      { lat: 42.56, lon: 74.48, alt: 2000 },
      { lat: 42.56, lon: 74.49, alt: 2003 },
      { lat: 42.56, lon: 74.5, alt: 1998 },
      { lat: 42.56, lon: 74.51, alt: 2050 }
    ]);
    expect(s.distanceM).toBeGreaterThan(2400);
    expect(s.gainM).toBe(50);
  });
});
