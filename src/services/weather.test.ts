import { describe, expect, it } from 'vitest';
import { assessThunderstorm, buildDayForecasts, computeTurnBackTime, formatTimeHM, planStart } from './weather';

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

describe('day plan', () => {
  const day = {
    date: '2026-07-11',
    minC: 4,
    maxC: 16,
    precipProbMax: 20,
    windMaxKmh: 18,
    weatherCode: 2,
    sunriseIso: '2026-07-11T05:20',
    sunsetIso: '2026-07-11T20:35',
    thunderstorm: null
  };

  it('builds days from daily data and checks the whole hiking day for storms', () => {
    const days = buildDayForecasts(
      {
        time: ['2026-07-10', '2026-07-11'],
        temperature_2m_min: [3.6, 4.2],
        temperature_2m_max: [15.4, 16.1],
        precipitation_probability_max: [10, 60],
        sunrise: ['2026-07-10T05:19', '2026-07-11T05:20'],
        sunset: ['2026-07-10T20:36', '2026-07-11T20:35'],
        weather_code: [1, 95],
        wind_speed_10m_max: [12.4, 30.6]
      },
      { time: ['2026-07-11T07:00', '2026-07-11T13:00'], weather_code: [95, 95], cape: [0, 0], precipitation_probability: [0, 0] }
    );
    expect(days).toHaveLength(2);
    expect(days[1]).toMatchObject({ date: '2026-07-11', minC: 4, maxC: 16, windMaxKmh: 31 });
    // 07:00 is before the hiking window, 13:00 is inside it
    expect(days[1].thunderstorm).toEqual({ level: 'likely', fromHM: '13:00' });
    expect(days[0].thunderstorm).toBeNull();
  });

  it('starts at today when the answer begins three days back, and counts that snow', () => {
    const time = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
    const days = buildDayForecasts(
      { time, temperature_2m_min: [1, 2, 3, 4, 5], temperature_2m_max: [6, 7, 8, 9, 10], snowfall_sum: [5, 4, 3, 2, 1] },
      { time: [] },
      3
    );
    expect(days.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-23']);
    expect(days[0]).toMatchObject({ minC: 4, snow: { before3Cm: 12, dayCm: 2 } });
    expect(days[1]).toMatchObject({ minC: 5, snow: { before3Cm: 9, dayCm: 1 } });
  });

  it('says how late you can start, rounded down to 15 minutes', () => {
    // 20:35 − 30 min − 4.5 h = 15:35 → 15:30
    expect(planStart(day, 4.5)).toEqual({ kind: 'startBy', startByHM: '15:30' });
  });

  it('starts at sunrise on a storm day and flags routes longer than daylight', () => {
    expect(planStart({ ...day, thunderstorm: { level: 'possible', fromHM: '14:00' } }, 6)).toEqual({
      kind: 'storm',
      startHM: '05:20',
      stormHM: '14:00'
    });
    const winter = { ...day, sunriseIso: '2026-12-15T08:20', sunsetIso: '2026-12-15T17:30' };
    expect(planStart(winter, 9.5)).toEqual({ kind: 'tooLong', sunriseHM: '08:20', sunsetHM: '17:30' });
    expect(planStart(day, 30)).toEqual({ kind: 'multiDay' });
  });
});
