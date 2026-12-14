import { describe, expect, it } from 'vitest';
import { assessThunderstorm, computeTurnBackTime, formatTimeHM } from './weather';

describe('turn-back deadline', () => {
  // 13 Dec 2026, 15:57 in Bishkek (UTC+6) = 09:57 UTC
  const now = Date.parse('2026-12-13T09:57:00Z');

  it('computes the deadline in Bishkek time regardless of the device time zone', () => {
    // 4.5 h hike -> descent buffer 2.025 h -> 17:28 - 2:01:30 = 15:26:30 Bishkek
    const res = computeTurnBackTime('2026-12-13T17:28', 4.5, now);
    expect(res).not.toBeNull();
    expect(res?.turnBackHM).toBe('15:26');
    expect(res?.isPastDeadline).toBe(true);
  });

  it('is not past the deadline earlier in the Bishkek day', () => {
    const morning = Date.parse('2026-12-13T04:00:00Z'); // 10:00 Bishkek
    expect(computeTurnBackTime('2026-12-13T17:28', 4.5, morning)?.isPastDeadline).toBe(false);
  });

  it('applies a cached sunset time to today rather than the day it was fetched', () => {
    const res = computeTurnBackTime('2026-12-10T17:27', 2, now);
    // 17:27 - 1.5 h minimum buffer = 15:57 today, i.e. exactly now -> not yet past
    expect(res?.turnBackHM).toBe('15:57');
    expect(res?.isPastDeadline).toBe(false);
  });

  it('returns null instead of a made-up 18:00 sunset when the forecast has none', () => {
    expect(computeTurnBackTime('', 3, now)).toBeNull();
    expect(formatTimeHM('')).toBe('—');
  });
});

describe('thunderstorm outlook', () => {
  // 2026-07-10 09:30 in Bishkek
  const now = Date.parse('2026-07-10T09:30:00+06:00');
  const hours = (from: number, to: number, day = '2026-07-10') =>
    Array.from({ length: to - from + 1 }, (_, i) => `${day}T${String(from + i).padStart(2, '0')}:00`);

  it('reports a forecast thunderstorm code as likely, from its first hour', () => {
    const time = hours(0, 23);
    const weather_code = time.map((_, i) => (i === 15 ? 95 : i === 16 ? 96 : 2));
    expect(assessThunderstorm({ time, weather_code }, now)).toEqual({ level: 'likely', fromHM: '15:00' });
  });

  it('reports unstable air with rain as possible', () => {
    const time = hours(0, 23);
    const cape = time.map((_, i) => (i >= 13 ? 1200 : 100));
    const precipitation_probability = time.map((_, i) => (i >= 14 ? 45 : 10));
    expect(assessThunderstorm({ time, weather_code: time.map(() => 3), cape, precipitation_probability }, now)).toEqual({
      level: 'possible',
      fromHM: '14:00'
    });
  });

  it('ignores past hours, the night and tomorrow', () => {
    const time = [...hours(0, 23), ...hours(0, 23, '2026-07-11')];
    const weather_code = time.map((t) => (t.endsWith('T07:00') || t.endsWith('T22:00') || t.startsWith('2026-07-11') ? 95 : 1));
    expect(assessThunderstorm({ time, weather_code }, now)).toBeNull();
  });

  it('returns null without hourly data', () => {
    expect(assessThunderstorm(undefined, now)).toBeNull();
  });
});
