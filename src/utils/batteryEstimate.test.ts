import { describe, expect, it } from 'vitest';
import { addBatterySample, estimateHoursLeft, formatHoursLeft } from './batteryEstimate';

const MIN = 60_000;

describe('battery estimate', () => {
  it('uses the phone estimate when it is a real number', () => {
    expect(estimateHoursLeft([], 3 * 3600)).toBe(3);
    expect(estimateHoursLeft([], Infinity)).toBeNull();
    expect(estimateHoursLeft([], 0)).toBeNull();
  });

  it('measures the drain when the phone gives no estimate', () => {
    // 50% -> 46% in 20 minutes: 0.2% a minute, 46% left = 230 minutes
    const samples = [
      { t: 0, level: 0.5 },
      { t: 20 * MIN, level: 0.46 }
    ];
    expect(estimateHoursLeft(samples, Infinity)).toBeCloseTo(230 / 60, 5);
  });

  it('waits for enough time and drop before guessing', () => {
    expect(estimateHoursLeft([{ t: 0, level: 0.5 }, { t: 3 * MIN, level: 0.47 }])).toBeNull();
    expect(estimateHoursLeft([{ t: 0, level: 0.5 }, { t: 30 * MIN, level: 0.49 }])).toBeNull();
  });

  it('starts over after charging and skips repeated levels', () => {
    let s = addBatterySample([], { t: 0, level: 0.5 }, false);
    s = addBatterySample(s, { t: MIN, level: 0.5 }, false);
    expect(s).toHaveLength(1);
    s = addBatterySample(s, { t: 2 * MIN, level: 0.49 }, false);
    expect(s).toHaveLength(2);
    expect(addBatterySample(s, { t: 3 * MIN, level: 0.6 }, false)).toEqual([{ t: 3 * MIN, level: 0.6 }]);
    expect(addBatterySample(s, { t: 3 * MIN, level: 0.49 }, true)).toEqual([]);
  });

  it('formats hours and minutes', () => {
    const u = { h: 'ч', min: 'мин' };
    expect(formatHoursLeft(0.25, u)).toBe('15 мин');
    expect(formatHoursLeft(3 + 20 / 60, u)).toBe('3 ч 20 мин');
    expect(formatHoursLeft(2, u)).toBe('2 ч');
    expect(formatHoursLeft(14.6, u)).toBe('15 ч');
  });
});
