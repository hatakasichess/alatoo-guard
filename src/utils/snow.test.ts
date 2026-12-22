import { describe, expect, it } from 'vitest';
import * as app from './snow';

const DAYS = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
const daily = (snow: (number | null)[]) => ({ time: DAYS, snowfall_sum: snow });
const hourly = (windByDay: number[]) => ({
  time: DAYS.flatMap((d) => [`${d}T03:00`, `${d}T15:00`]),
  wind_speed_600hPa: windByDay.flatMap((w) => [w - 5, w])
});

describe('fresh snow outlook', () => {
  it('adds up the three days before and takes the wind of the day and the day before', () => {
    expect(app.snowOutlook(daily([4.2, 3.1, 2.4, 5.6, 1]), hourly([90, 80, 30, 41.4, 70]), '2026-12-22')).toEqual({
      before3Cm: 10,
      dayCm: 6,
      ridgeWindKmh: 41
    });
    expect(app.snowOutlook(daily([4.2, 3.1, 2.4, 5.6, 1]), hourly([90, 80, 30, 41.4, 70]), '2026-12-23')).toEqual({
      before3Cm: 11,
      dayCm: 1,
      ridgeWindKmh: 70
    });
  });

  it('says nothing rather than guess when a day of snowfall is missing', () => {
    expect(app.snowOutlook(daily([1, null, 1, 1, 1]), hourly([0, 0, 0, 0, 0]), '2026-12-22')).toBeNull();
    expect(app.snowOutlook(daily([1, 1, 1, 1, 1]), undefined, '2026-12-21')).toBeNull(); // only two days before it
    expect(app.snowOutlook({ time: DAYS }, undefined, '2026-12-22')).toBeNull();
    expect(app.snowOutlook(undefined, undefined, '2026-12-22')).toBeNull();
  });
});

describe('fresh snow warning', () => {
  const risk = (before3Cm: number, dayCm: number, ridgeWindKmh: number | null) => app.snowRisk({ before3Cm, dayCm, ridgeWindKmh });

  it('warns from 10 cm, and of avalanches from 30 cm or from 10 cm with a strong wind', () => {
    expect(risk(5, 4, 90)).toBeNull();
    expect(risk(5, 5, 49)).toBe('deep');
    expect(risk(5, 5, 50)).toBe('danger');
    expect(risk(5, 5, null)).toBe('deep');
    expect(risk(20, 9, 10)).toBe('deep');
    expect(risk(20, 10, 10)).toBe('danger');
    expect(app.snowRisk(null)).toBeNull();
  });

  it('names the wind only when it is part of the danger', () => {
    expect(app.snowWarning({ before3Cm: 8, dayCm: 7, ridgeWindKmh: 62 }, 'ru')).toBe(
      'Повышен риск лавин: 15 см свежего снега, на гребнях ветер до 62 км/ч. Не выходите на склоны круче 30° и не идите под ними.'
    );
    expect(app.snowWarning({ before3Cm: 30, dayCm: 7, ridgeWindKmh: 20 }, 'ru')).toContain('37 см свежего снега. Не');
  });

  it('takes the wind near the height of the route', () => {
    expect([1800, 3000, 4200, 5200].map(app.ridgeWindVariable)).toEqual([
      'wind_speed_800hPa',
      'wind_speed_700hPa',
      'wind_speed_600hPa',
      'wind_speed_500hPa'
    ]);
  });
});
