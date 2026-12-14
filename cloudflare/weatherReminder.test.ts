import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  FORECAST_I18N,
  bishkekDate,
  buildForecastMessage,
  parseForecastPayload,
  reminderDueAt,
  saveReminder,
  sendDueReminders,
  summarizeForecastDay
} from './weatherReminder.js';

// 2026-12-14 15:00 Bishkek
const NOW = Date.UTC(2026, 11, 14, 9);

describe('weather reminder payload', () => {
  it('reads coordinates, elevation, date and language', () => {
    expect(parseForecastPayload('/start wx_425561_745008_3386_20261215_ky', NOW)).toEqual({
      lat: 42.5561,
      lon: 74.5008,
      elevationM: 3386,
      date: '2026-12-15',
      lang: 'ky'
    });
  });

  it('rejects other payloads, far-away places and dates outside the next two weeks', () => {
    expect(parseForecastPayload('/start watch_abc_ru', NOW)).toBeNull();
    expect(parseForecastPayload('/start wx_515561_745008_3386_20261215_ru', NOW)).toBeNull();
    expect(parseForecastPayload('/start wx_425561_745008_3386_20261213_ru', NOW)).toBeNull();
    expect(parseForecastPayload('/start wx_425561_745008_3386_20270110_ru', NOW)).toBeNull();
    expect(parseForecastPayload('/start wx_425561_745008_3386_20261232_ru', NOW)).toBeNull();
  });

  it('is due at 18:00 Bishkek the day before', () => {
    expect(new Date(reminderDueAt('2026-12-15')).toISOString()).toBe('2026-12-14T12:00:00.000Z');
    expect(bishkekDate(Date.UTC(2026, 11, 14, 19))).toBe('2026-12-15');
  });

  it('fits in a Telegram start parameter', () => {
    const payload = 'wx_-425561_-745008_7500_20261215_ky';
    expect(payload.length).toBeLessThanOrEqual(64);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

const forecast = (overrides: { code?: number; cape?: number; rain?: number; wind?: number; min?: number } = {}) => ({
  daily: {
    time: ['2026-12-15'],
    temperature_2m_min: [overrides.min ?? 3.4],
    temperature_2m_max: [11.6],
    precipitation_probability_max: [overrides.rain ?? 10],
    sunrise: ['2026-12-15T08:01'],
    sunset: ['2026-12-15T17:12'],
    wind_speed_10m_max: [overrides.wind ?? 18.2]
  },
  hourly: {
    time: Array.from({ length: 24 }, (_, h) => `2026-12-15T${String(h).padStart(2, '0')}:00`),
    weather_code: Array.from({ length: 24 }, (_, h) => (h === 14 ? (overrides.code ?? 2) : 2)),
    cape: Array.from({ length: 24 }, (_, h) => (h === 13 ? (overrides.cape ?? 0) : 0)),
    precipitation_probability: Array.from({ length: 24 }, () => 40)
  }
});

describe('weather reminder message', () => {
  it('summarizes the day and spots storms', () => {
    const calm = summarizeForecastDay(forecast(), '2026-12-15');
    expect(calm).toMatchObject({ minC: 3, maxC: 12, windMaxKmh: 18, sunriseHM: '08:01', storm: null });
    expect(summarizeForecastDay(forecast({ code: 95 }), '2026-12-15')?.storm).toEqual({ level: 'likely', fromHM: '14:00' });
    expect(summarizeForecastDay(forecast({ cape: 900 }), '2026-12-15')?.storm).toEqual({ level: 'possible', fromHM: '13:00' });
    expect(summarizeForecastDay(forecast(), '2026-12-16')).toBeNull();
  });

  it('gives advice in every language and valid Telegram HTML', () => {
    for (const lang of ['ky', 'ru', 'en'] as const) {
      const calm = buildForecastMessage(lang, '2026-12-15', 3386, summarizeForecastDay(forecast(), '2026-12-15'));
      expect(calm).toContain('15.12');
      expect(calm).toContain('3386');
      expect(calm).toContain(FORECAST_I18N[lang].ok);
      const rough = buildForecastMessage(lang, '2026-12-15', 3386, summarizeForecastDay(forecast({ code: 95, wind: 60, min: -4 }), '2026-12-15'));
      expect(rough).toContain('14:00');
      expect(rough).toContain(FORECAST_I18N[lang].windy);
      expect(rough).toContain(FORECAST_I18N[lang].frost);
      expect(rough).not.toContain(FORECAST_I18N[lang].ok);
      expect(rough.replace(/<\/?b>/g, '')).not.toMatch(/[<>&]/);
      expect(buildForecastMessage(lang, '2026-12-15', 3386, null)).toContain('15.12');
    }
  });

  it('has the same keys in every language', () => {
    const keys = Object.keys(FORECAST_I18N.ru).sort();
    expect(Object.keys(FORECAST_I18N.ky).sort()).toEqual(keys);
    expect(Object.keys(FORECAST_I18N.en).sort()).toEqual(keys);
  });
});

/** Just enough of the D1 API over an in-memory SQLite database. */
function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  return {
    sqlite,
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a;
          return stmt;
        },
        async run() {
          const r = sqlite.prepare(sql).run(...(args as never[]));
          return { meta: { changes: Number(r.changes) } };
        },
        async first() {
          return sqlite.prepare(sql).get(...(args as never[])) ?? null;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...(args as never[])) };
        }
      };
      return stmt;
    }
  };
}

describe('weather reminder storage and sending', () => {
  const p = { lat: 42.5561, lon: 74.5008, elevationM: 3386, date: '2026-12-16', lang: 'ru' };

  it('saves once per place and day, sends at 18:00 the day before, then forgets past hikes', async () => {
    const db = fakeD1();
    const first = await saveReminder(db, '42', p, NOW);
    expect(first.due).toBe(false);
    const again = await saveReminder(db, '42', { ...p, lang: 'en' }, NOW);
    expect(again.id).toBe(first.id);

    const sent: string[] = [];
    const deps = {
      fetchDay: async () => summarizeForecastDay(forecast(), '2026-12-15'),
      send: async (_chat: string, html: string) => {
        sent.push(html);
        return true;
      }
    };
    const env = { DB: db, TELEGRAM_BOT_TOKEN: 'x' };
    expect(await sendDueReminders(env, Date.UTC(2026, 11, 15, 11, 58), deps)).toBe(0);
    expect(await sendDueReminders(env, Date.UTC(2026, 11, 15, 12, 0), deps)).toBe(1);
    expect(sent[0]).toContain('Forecast for 16.12');
    expect(await sendDueReminders(env, Date.UTC(2026, 11, 15, 12, 2), deps)).toBe(0);

    await sendDueReminders(env, Date.UTC(2026, 11, 18, 12), deps);
    expect(db.sqlite.prepare('SELECT COUNT(*) AS n FROM weather_reminders').get()).toEqual({ n: 0 });
  });

  it('is due right away for a hike tomorrow after 18:00, and caps pending reminders', async () => {
    const db = fakeD1();
    expect((await saveReminder(db, '7', p, Date.UTC(2026, 11, 15, 13))).due).toBe(true);
    for (let i = 0; i < 9; i++) await saveReminder(db, '7', { ...p, lat: 42 + i / 100 }, NOW);
    expect(await saveReminder(db, '7', { ...p, lat: 41 }, NOW)).toEqual({ tooMany: true });
  });
});

describe('the app link and the bot agree', () => {
  it('every route makes a link the bot accepts', async () => {
    const { forecastReminderLink } = await import('../src/utils/forecastReminder');
    const { MOUNTAIN_ROUTES: ROUTES } = await import('../src/data/routes');
    expect(ROUTES.length).toBeGreaterThan(100);
    for (const route of ROUTES) {
      const link = forecastReminderLink(route, '2026-12-15', 'ky');
      const start = new URL(link).searchParams.get('start')!;
      expect(start.length, route.id).toBeLessThanOrEqual(64);
      const parsed = parseForecastPayload(`/start ${start}`, NOW);
      expect(parsed, route.id).not.toBeNull();
      expect(parsed!.lat).toBeCloseTo(route.summit.lat, 3);
      expect(parsed!.elevationM).toBe(Math.round(route.maxElevationM));
    }
  });
});

describe('/reminders list', () => {
  it('lists pending reminders with a cancel button each, and explains when there are none', async () => {
    const { buildRemindersList, deleteReminder, listPendingReminders } = await import('./weatherReminder.js');
    const db = fakeD1();
    const p = { lat: 42.5561, lon: 74.5008, elevationM: 3386, date: '2026-12-17', lang: 'ru' };
    const a = await saveReminder(db, '5', p, NOW);
    await saveReminder(db, '5', { ...p, date: '2026-12-16', elevationM: 2797 }, NOW);
    await saveReminder(db, '6', p, NOW);

    const rows = await listPendingReminders(db, '5');
    expect(rows.map((r: { hike_date: string }) => r.hike_date)).toEqual(['2026-12-16', '2026-12-17']);
    for (const lang of ['ky', 'ru', 'en']) {
      const list = buildRemindersList(lang, rows, 'https://alatoo-guard.pages.dev');
      expect(list.text).toContain('16.12');
      expect(list.text).toContain('3386');
      expect(list.markup.inline_keyboard).toHaveLength(2);
      expect(list.text.replace(/<\/?b>/g, '')).not.toMatch(/[<>&]/);
      for (const [button] of list.markup.inline_keyboard) {
        expect(Buffer.byteLength(button.callback_data!)).toBeLessThanOrEqual(64);
      }
    }

    await deleteReminder(db, '6', a.id!); // another chat cannot delete it
    expect(await listPendingReminders(db, '5')).toHaveLength(2);
    await deleteReminder(db, '5', a.id!);
    expect(await listPendingReminders(db, '5')).toHaveLength(1);

    const empty = buildRemindersList('ky', [], 'https://alatoo-guard.pages.dev');
    expect(empty.text).toBe(FORECAST_I18N.ky.listEmpty);
  });
});
