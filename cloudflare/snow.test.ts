import { describe, expect, it } from 'vitest';
import * as app from '../src/utils/snow';
import * as bot from './snow.js';
import { buildDigestMessage, DIGEST_ROUTES } from './weekendDigest.js';
import { buildForecastMessage, fetchForecastDay, FORECAST_I18N, summarizeForecastDay } from './weatherReminder.js';

const DAYS = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'];
const daily = (snow: (number | null)[]) => ({ time: DAYS, snowfall_sum: snow });
const hourly = (windByDay: number[]) => ({
  time: DAYS.flatMap((d) => [`${d}T03:00`, `${d}T15:00`]),
  wind_speed_600hPa: windByDay.flatMap((w) => [w - 5, w])
});
const forecast = (snow: number[], wind: number[]) => ({
  daily: {
    ...daily(snow),
    temperature_2m_min: DAYS.map(() => 2),
    temperature_2m_max: DAYS.map(() => 6),
    precipitation_probability_max: DAYS.map(() => 10),
    wind_speed_10m_max: DAYS.map(() => 12)
  },
  hourly: hourly(wind)
});

describe('the app and the bot agree', () => {
  it('on numbers, levels and every text', () => {
    for (const elevation of [900, 2499, 2500, 3649, 3650, 4949, 4950, 7000]) {
      expect(bot.ridgeWindVariable(elevation)).toBe(app.ridgeWindVariable(elevation));
    }
    for (const snow of [[0, 0, 0, 0, 0], [4, 3, 2, 6, 1], [12, 11, 9, 4, 0], [1, null, 2, 3, 4]]) {
      for (const wind of [[10, 10, 10, 10, 10], [20, 30, 55, 40, 60]]) {
        for (const date of DAYS) {
          const mine = app.snowOutlook(daily(snow), hourly(wind), date);
          expect(bot.snowOutlook(daily(snow), hourly(wind), date)).toEqual(mine);
          expect(bot.snowRisk(mine)).toBe(app.snowRisk(mine));
          for (const lang of ['ky', 'ru', 'en'] as const) {
            expect(bot.snowWarning(mine, lang)).toBe(app.snowWarning(mine, lang));
            expect(bot.SNOW_TEXT[lang].note).toBe(app.SNOW_TEXT[lang].note);
            expect(bot.SNOW_TEXT[lang].amount(3, 4)).toBe(app.SNOW_TEXT[lang].amount(3, 4));
          }
        }
      }
    }
  });
});

describe('fresh snow in the bot', () => {
  const stormy = summarizeForecastDay(forecast([4, 3, 2, 6, 1], [10, 10, 30, 62, 20]), '2026-12-22');
  const calm = summarizeForecastDay(forecast([0, 0, 0, 0, 0], [10, 10, 10, 90, 20]), '2026-12-22');

  it('warns in the reminder instead of calling the weather suitable', () => {
    for (const lang of ['ky', 'ru', 'en'] as const) {
      const html = buildForecastMessage(lang, '2026-12-22', 3900, stormy);
      expect(html).toContain(`❄️ <b>${app.snowWarning({ before3Cm: 9, dayCm: 6, ridgeWindKmh: 62 }, lang)}</b>`);
      expect(html).toContain(app.SNOW_TEXT[lang].amount(9, 6));
      expect(html).toContain(app.SNOW_TEXT[lang].note);
      expect(html).not.toContain(FORECAST_I18N[lang].ok);
      expect(html.replace(/<\/?b>/g, '')).not.toMatch(/[<>&]/);
      const quiet = buildForecastMessage(lang, '2026-12-22', 3900, calm);
      expect(quiet).not.toContain('❄️');
      expect(quiet).toContain(FORECAST_I18N[lang].ok);
    }
  });

  it('puts one warning per route in the weekend digest, and the note once', () => {
    const [a, b] = DIGEST_ROUTES.chuy;
    const build = (items: object[]) =>
      buildDigestMessage({ lang: 'ru', region: 'chuy', satDate: '2026-12-22', sunDate: '2026-12-23', items }).text as string;
    const html = build([
      { route: a, sat: stormy, sun: stormy },
      { route: b, sat: stormy, sun: null }
    ]);
    expect(html.split('Повышен риск лавин').length - 1).toBe(2);
    expect(html.split(app.SNOW_TEXT.ru.note).length - 1).toBe(1);
    expect(build([{ route: a, sat: calm, sun: calm }])).not.toContain('❄️');
  });

  it('asks Open-Meteo for the three days before the hike, across a month boundary too', async () => {
    let asked = '';
    await fetchForecastDay(42.5, 74.5, 3900, '2027-01-02', (async (u: string) => {
      asked = u;
      return { ok: false };
    }) as unknown as typeof fetch);
    const q = new URL(asked).searchParams;
    expect([q.get('start_date'), q.get('end_date')]).toEqual(['2026-12-30', '2027-01-02']);
    expect(q.get('daily')).toContain('snowfall_sum');
    expect(q.get('hourly')).toContain('wind_speed_600hPa');
  });
});
