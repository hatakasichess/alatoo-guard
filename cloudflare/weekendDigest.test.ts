import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { BOT_PROFILE_SPECS, SUPPORTED_LANGS, buildMainMenuMarkup } from './worker.js';
import {
  DIGEST_BATCH_LIMIT,
  DIGEST_I18N,
  DIGEST_REGIONS,
  DIGEST_ROUTES,
  WINTER_MAX_ELEVATION_M,
  buildDigestMessage,
  buildRegionPickerView,
  buildSubscribedView,
  buildSubscriptionStatusView,
  buildUnsubscribedView,
  digestRouteUrl,
  isWinterMonth,
  selectWeekendRoutes,
  sendWeekendDigests,
  subscribeDigest,
  weekendSchedule
} from './weekendDigest.js';
import { fakeD1 } from './testD1';
import { MOUNTAIN_ROUTES } from '../src/data/routes';
import { seasonWarning } from '../src/utils/season';
import { extractRouteIdFromUrl } from '../src/utils/geo';

const TOKEN = 'test-digest-token';
const API = 'https://alatoo-guard-api.test';
const APP_URL = 'https://alatoo-guard.pages.dev';
const WEBHOOK_SECRET = createHmac('sha256', TOKEN).update('alatoo-tg-webhook-v1').digest('hex').slice(0, 48);

// Friday 2026-12-18 18:00 Bishkek = 2026-12-18 12:00 UTC (winter)
const FRI_DEC_1800 = Date.UTC(2026, 11, 18, 12, 0);
// Friday 2026-07-17 18:00 Bishkek = 2026-07-17 12:00 UTC (summer)
const FRI_JUL_1800 = Date.UTC(2026, 6, 17, 12, 0);

function assertValidTelegramHtml(html: string, label: string) {
  const rawAmp = html.replace(/&(amp|lt|gt|quot);/g, '');
  expect(rawAmp, `${label}: unescaped &`).not.toContain('&');
  const stack: string[] = [];
  const tagRe = /<([^>]*?)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    expect(html.slice(lastIndex, match.index), `${label}: raw < or >`).not.toMatch(/[<>]/);
    const inside = match[1];
    if (/^\/(b|i|code|a)$/.test(inside)) {
      expect(stack.pop(), `${label}: mismatched closing </${inside.slice(1)}>`).toBe(inside.slice(1));
    } else if (/^(b|i|code)$/.test(inside)) {
      stack.push(inside);
    } else if (/^a\s+href="https?:\/\/[^"]+"$/.test(inside)) {
      stack.push('a');
    } else {
      throw new Error(`${label}: unsupported HTML tag <${inside}>`);
    }
    lastIndex = tagRe.lastIndex;
  }
  expect(html.slice(lastIndex), `${label}: trailing < or >`).not.toMatch(/[<>]/);
  expect(stack, `${label}: unclosed tags`).toEqual([]);
}

function assertValidCallbacks(markup: { inline_keyboard: Array<Array<{ callback_data?: string; text: string }>> }, label: string) {
  for (const row of markup.inline_keyboard) {
    for (const btn of row) {
      expect(btn.text.length, `${label}: empty button text`).toBeGreaterThan(0);
      if (btn.callback_data !== undefined) {
        expect(Buffer.byteLength(btn.callback_data), `${label}: callback > 64 bytes`).toBeLessThanOrEqual(64);
      }
    }
  }
}

const sampleOpenMeteo = (satDate: string, sunDate: string) => ({
  daily: {
    time: [satDate, sunDate],
    temperature_2m_min: [-3.2, -1.4],
    temperature_2m_max: [6.4, 8.9],
    precipitation_probability_max: [15, 45],
    sunrise: [`${satDate}T08:12`, `${sunDate}T08:13`],
    sunset: [`${satDate}T17:19`, `${sunDate}T17:20`],
    wind_speed_10m_max: [18.1, 24.6]
  },
  hourly: {
    time: [
      ...Array.from({ length: 24 }, (_, h) => `${satDate}T${String(h).padStart(2, '0')}:00`),
      ...Array.from({ length: 24 }, (_, h) => `${sunDate}T${String(h).padStart(2, '0')}:00`)
    ],
    weather_code: Array.from({ length: 48 }, () => 2),
    cape: Array.from({ length: 48 }, () => 0),
    precipitation_probability: Array.from({ length: 48 }, () => 20)
  }
});

describe('weekend digest route catalog, winter rule and templates', () => {
  it('matches real repo routes in src/data/routes.ts with exact ids, regions, elevations, coordinates and names', () => {
    const byId = new Map(MOUNTAIN_ROUTES.map((r) => [r.id, r]));
    for (const region of DIGEST_REGIONS) {
      const list = DIGEST_ROUTES[region];
      expect(list.length, region).toBeGreaterThanOrEqual(4);
      for (const item of list) {
        const repoRoute = byId.get(item.id);
        expect(repoRoute, `missing route ${item.id}`).toBeDefined();
        expect(repoRoute!.regionCode).toBe(region);
        expect(repoRoute!.maxElevationM).toBe(item.maxElevationM);
        expect(item.lat).toBeCloseTo(repoRoute!.summit.lat, 4);
        expect(item.lon).toBeCloseTo(repoRoute!.summit.lon, 4);
        expect(item.name).toEqual(repoRoute!.name);

        const url = new URL(digestRouteUrl(APP_URL, item.id));
        expect(url.searchParams.get('ref')).toBe('digest');
        expect(extractRouteIdFromUrl(url.hash, url.search)).toBe(item.id);
      }
    }
  });

  it('mirrors src/utils/season.ts winter rule and filters >= 3000 m routes in winter across all 7 regions', () => {
    for (let month = 1; month <= 12; month++) {
      const highWarning = seasonWarning({ maxElevationM: WINTER_MAX_ELEVATION_M }, month);
      expect(isWinterMonth(month)).toBe(highWarning?.kind === 'winter_high');
    }

    for (const region of DIGEST_REGIONS) {
      const winterRoutes = selectWeekendRoutes(region, FRI_DEC_1800, 3);
      expect(winterRoutes, `${region} winter`).toHaveLength(3);
      for (const r of winterRoutes) {
        expect(r.maxElevationM, `${region} winter route ${r.id}`).toBeLessThan(WINTER_MAX_ELEVATION_M);
      }
      const summerRoutes = selectWeekendRoutes(region, FRI_JUL_1800, 3);
      expect(summerRoutes, `${region} summer`).toHaveLength(3);
      expect(summerRoutes.some((r) => r.maxElevationM >= WINTER_MAX_ELEVATION_M), `${region} summer high`).toBe(true);
    }
  });

  it('has matching i18n keys, valid Telegram HTML and <= 64 byte callbacks in ky/ru/en', () => {
    const ruKeys = Object.keys(DIGEST_I18N.ru).sort();
    expect(Object.keys(DIGEST_I18N.ky).sort()).toEqual(ruKeys);
    expect(Object.keys(DIGEST_I18N.en).sort()).toEqual(ruKeys);

    for (const lang of SUPPORTED_LANGS) {
      expect(BOT_PROFILE_SPECS.commands[lang].some((c) => c.command === 'weekend')).toBe(true);
      const menu = buildMainMenuMarkup(lang, APP_URL);
      expect(JSON.stringify(menu)).toContain('wd:open');

      for (const view of [
        buildRegionPickerView(lang, null),
        buildRegionPickerView(lang, 'chuy'),
        buildSubscriptionStatusView(lang, 'jalalabad'),
        buildSubscribedView(lang, 'issykkul'),
        buildUnsubscribedView(lang)
      ]) {
        assertValidTelegramHtml(view.text, `${lang}.view`);
        assertValidCallbacks(view.markup, `${lang}.view`);
      }

      const items = selectWeekendRoutes('jalalabad', FRI_DEC_1800, 3).map((route) => ({
        route,
        sat: { minC: -2, maxC: 7, windMaxKmh: 15, precipProbMax: 30, sunriseHM: '08:10', sunsetHM: '17:20', storm: null },
        sun: null
      }));
      const digest = buildDigestMessage({
        lang,
        region: 'jalalabad',
        satDate: '2026-12-19',
        sunDate: '2026-12-20',
        items,
        hazardCount: 2,
        isWinter: true,
        appBaseUrl: APP_URL
      });
      assertValidTelegramHtml(digest.text, `${lang}.digest`);
      assertValidCallbacks(digest.markup, `${lang}.digest`);
      expect(digest.text).toContain('?ref=digest#/route/jalalabad-arslanbob');
      expect(digest.text).toContain('2');
    }
  });

  it('fires only on Friday >= 18:00 Bishkek time and never on other days', () => {
    expect(weekendSchedule(Date.UTC(2026, 11, 18, 11, 58))).toBeNull(); // Fri 17:58 KG
    expect(weekendSchedule(FRI_DEC_1800)).toEqual({
      fridayDate: '2026-12-18',
      satDate: '2026-12-19',
      sunDate: '2026-12-20'
    });
    expect(weekendSchedule(Date.UTC(2026, 11, 18, 17, 58))).not.toBeNull(); // Fri 23:58 KG
    expect(weekendSchedule(Date.UTC(2026, 11, 18, 18, 0))).toBeNull(); // Sat 00:00 KG
    for (const day of [14, 15, 16, 17, 19, 20]) {
      // Mon..Thu, Sat..Sun at 18:00 KG
      expect(weekendSchedule(Date.UTC(2026, 11, day, 12, 0))).toBeNull();
    }
  });
});

describe('weekend digest webhook flow and scheduled delivery', () => {
  type TgCall = { method: string; chatId: string; text: string; body: Record<string, unknown> };
  let env: { DB: ReturnType<typeof fakeD1>; TELEGRAM_BOT_TOKEN: string; APP_BASE_URL: string };
  let tgCalls: TgCall[];
  let meteoUrls: string[];
  let pending: Promise<unknown>[];
  let blockedChats: Set<string>;
  let transientFailChats: Set<string>;
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };

  async function settle() {
    while (pending.length) await Promise.all(pending.splice(0));
  }

  async function postWebhook(payload: unknown) {
    const res = await worker.fetch(
      new Request(`${API}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET
        },
        body: JSON.stringify(payload)
      }),
      env,
      ctx
    );
    await settle();
    return res.status;
  }

  const sendMsg = (chatId: number, text: string, lang = 'ru') =>
    postWebhook({
      update_id: 1,
      message: { message_id: 1, chat: { id: chatId }, from: { id: chatId, first_name: 'Hiker', language_code: lang }, text }
    });

  const tap = (chatId: number, data: string, lang = 'ru') =>
    postWebhook({
      update_id: 2,
      callback_query: {
        id: 'cb-wd',
        from: { id: chatId, first_name: 'Hiker', language_code: lang },
        message: { message_id: 10, chat: { id: chatId } },
        data
      }
    });

  async function runCron() {
    await worker.scheduled({ cron: '*/2 * * * *', scheduledTime: Date.now() }, env, ctx);
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.UTC(2026, 11, 16, 6, 0)); // Wed 12:00 KG
    env = { DB: fakeD1({ schema: true }), TELEGRAM_BOT_TOKEN: TOKEN, APP_BASE_URL: APP_URL };
    tgCalls = [];
    meteoUrls = [];
    pending = [];
    blockedChats = new Set();
    transientFailChats = new Set();

    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith('https://api.open-meteo.com/v1/forecast')) {
        meteoUrls.push(url);
        const u = new URL(url);
        const satDate = u.searchParams.get('start_date') ?? '2026-12-19';
        const sunDate = u.searchParams.get('end_date') ?? '2026-12-20';
        return new Response(JSON.stringify(sampleOpenMeteo(satDate, sunDate)), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (url.startsWith(`https://api.telegram.org/bot${TOKEN}/`)) {
        const method = url.split('/').pop() ?? '';
        const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
        const chatId = String(body.chat_id ?? '');
        tgCalls.push({ method, chatId, text: String(body.text ?? ''), body });
        if (method === 'sendMessage' && blockedChats.has(chatId)) {
          return new Response(
            JSON.stringify({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (method === 'sendMessage' && transientFailChats.has(chatId)) {
          return new Response(JSON.stringify({ ok: false, error_code: 502, description: 'Bad Gateway' }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return new Response(JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('handles subscribe, region change and unsubscribe via webhook and counts subscriptions anonymously', async () => {
    expect(await sendMsg(101, '/weekend', 'ru')).toBe(200);
    const picker = tgCalls.find((c) => c.method === 'sendMessage' && c.chatId === '101');
    expect(picker?.text).toContain('Выберите регион');
    expect(JSON.stringify(picker?.body.reply_markup)).toContain('wd:set:chuy');

    tgCalls = [];
    expect(await tap(101, 'wd:set:chuy', 'ru')).toBe(200);
    expect(env.DB.sqlite.prepare('SELECT chat_id, region, lang FROM weekend_digest_subs').all()).toEqual([
      { chat_id: '101', region: 'chuy', lang: 'ru' }
    ]);
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'digest_subscribed'").get()).toEqual({ n: 1 });
    const subEdit = tgCalls.find((c) => c.method === 'editMessageText');
    expect(subEdit?.text).toContain('Чуйская область');

    // Opening /weekend again shows current status with change/unsubscribe buttons.
    tgCalls = [];
    expect(await sendMsg(101, '/weekend', 'ru')).toBe(200);
    const statusMsg = tgCalls.find((c) => c.method === 'sendMessage');
    expect(statusMsg?.text).toContain('Чуйская область');
    expect(JSON.stringify(statusMsg?.body.reply_markup)).toContain('wd:pick');
    expect(JSON.stringify(statusMsg?.body.reply_markup)).toContain('wd:off');

    // Changing region updates the row without double-counting digest_subscribed.
    await tap(101, 'wd:pick', 'ru');
    await tap(101, 'wd:set:issykkul', 'ru');
    expect(env.DB.sqlite.prepare('SELECT region FROM weekend_digest_subs WHERE chat_id = ?').get('101')).toEqual({
      region: 'issykkul'
    });
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'digest_subscribed'").get()).toEqual({ n: 1 });

    // Unsubscribing removes the row.
    tgCalls = [];
    await tap(101, 'wd:off', 'ru');
    expect(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM weekend_digest_subs').get()).toEqual({ n: 0 });
    expect(tgCalls.find((c) => c.method === 'editMessageText')?.text).toContain('отписались');
  });

  it('sends once on Friday 18:00 Bishkek, not before or on other days, caches forecasts, includes hazards and winter filtering', async () => {
    await sendMsg(101, '/start', 'ru');
    await tap(101, 'wd:set:chuy', 'ru');
    await sendMsg(102, '/start', 'en');
    await tap(102, 'wd:set:chuy', 'en');

    // Add 1 verified recent hazard in Chuy, 1 pending hazard (ignored), and 1 verified hazard in Osh (different region).
    env.DB.sqlite
      .prepare(
        `INSERT INTO community_reports (id, route_id, type, lat, lon, title, status, expires_at, created_at)
         VALUES (?, ?, 'hazard', ?, ?, 'Ice', ?, ?, ?)`
      )
      .run('h1', 'ala-archa-aksai', 42.55, 74.51, 'verified', FRI_DEC_1800 + 10 * 86400_000, FRI_DEC_1800 - 2 * 86400_000);
    env.DB.sqlite
      .prepare(
        `INSERT INTO community_reports (id, route_id, type, lat, lon, title, status, expires_at, created_at)
         VALUES (?, ?, 'hazard', ?, ?, 'Pending', ?, ?, ?)`
      )
      .run('h2', 'ala-archa-aksai', 42.55, 74.51, 'pending', FRI_DEC_1800 + 10 * 86400_000, FRI_DEC_1800 - 86400_000);
    env.DB.sqlite
      .prepare(
        `INSERT INTO community_reports (id, route_id, type, lat, lon, title, status, expires_at, created_at)
         VALUES (?, ?, 'hazard', ?, ?, 'Osh', ?, ?, ?)`
      )
      .run('h3', 'osh-tulpar-travellers', 39.43, 72.89, 'verified', FRI_DEC_1800 + 10 * 86400_000, FRI_DEC_1800 - 86400_000);

    // Thursday 18:00 KG -> nothing sent
    tgCalls = [];
    meteoUrls = [];
    vi.setSystemTime(FRI_DEC_1800 - 24 * 3600_000);
    await runCron();
    expect(tgCalls).toHaveLength(0);
    expect(meteoUrls).toHaveLength(0);

    // Friday 17:58 KG -> nothing sent
    vi.setSystemTime(FRI_DEC_1800 - 2 * 60_000);
    await runCron();
    expect(tgCalls).toHaveLength(0);

    // Friday 18:00 KG -> sent once to both subscribers, Open-Meteo fetched only 3 times (cached across both!)
    vi.setSystemTime(FRI_DEC_1800);
    await runCron();
    const sent = tgCalls.filter((c) => c.method === 'sendMessage');
    expect(sent).toHaveLength(2);
    expect(meteoUrls).toHaveLength(3);

    const ruMsg = sent.find((c) => c.chatId === '101')!;
    const enMsg = sent.find((c) => c.chatId === '102')!;
    assertValidTelegramHtml(ruMsg.text, 'cron.ru');
    assertValidTelegramHtml(enMsg.text, 'cron.en');
    // Winter: Ratsek (3369 m) must be excluded; lower Chuy routes included with ?ref=digest links
    expect(ruMsg.text).not.toContain('ala-archa-ratsek');
    expect(ruMsg.text).toContain('?ref=digest#/route/ala-archa-aksai');
    expect(ruMsg.text).toContain('?ref=digest#/route/alamedin-waterfall');
    expect(ruMsg.text).toContain('?ref=digest#/route/issyk-ata-waterfall');
    expect(ruMsg.text).toContain('<b>1</b>');
    expect(enMsg.text).toContain('Weekend in the mountains: Chuy Region');
    expect(enMsg.text).toContain('Winter picks');
    expect(JSON.stringify(ruMsg.body.reply_markup)).toContain('wd:pick');
    expect(JSON.stringify(ruMsg.body.reply_markup)).toContain('wd:off');

    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'digest_sent'").get()).toEqual({ n: 2 });

    // Friday 18:02 KG -> idempotent, nothing sent a second time
    tgCalls = [];
    meteoUrls = [];
    vi.setSystemTime(FRI_DEC_1800 + 2 * 60_000);
    await runCron();
    expect(tgCalls).toHaveLength(0);
    expect(meteoUrls).toHaveLength(0);

    // Saturday 18:00 KG -> nothing sent
    vi.setSystemTime(FRI_DEC_1800 + 24 * 3600_000);
    await runCron();
    expect(tgCalls).toHaveLength(0);

    // Next Friday 18:00 KG -> sent again!
    vi.setSystemTime(FRI_DEC_1800 + 7 * 24 * 3600_000);
    await runCron();
    expect(tgCalls.filter((c) => c.method === 'sendMessage')).toHaveLength(2);
  });

  it('removes subscriber when Telegram returns 403 (bot blocked), and retries transient failures', async () => {
    await sendMsg(201, '/start', 'ru');
    await tap(201, 'wd:set:talas', 'ru');
    await sendMsg(202, '/start', 'ky');
    await tap(202, 'wd:set:talas', 'ky');

    blockedChats.add('201');
    transientFailChats.add('202');

    tgCalls = [];
    vi.setSystemTime(FRI_DEC_1800);
    await runCron();

    // 201 was blocked (403) -> deleted immediately; 202 had 502 -> kept for retry.
    expect(env.DB.sqlite.prepare('SELECT chat_id, last_sent_friday FROM weekend_digest_subs').all()).toEqual([
      { chat_id: '202', last_sent_friday: null }
    ]);
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'digest_sent'").get()).toBeUndefined();

    // Telegram recovers: 202 succeeds on next cron run 2 minutes later; 201 is gone.
    transientFailChats.clear();
    tgCalls = [];
    vi.setSystemTime(FRI_DEC_1800 + 2 * 60_000);
    await runCron();
    const sent = tgCalls.filter((c) => c.method === 'sendMessage');
    expect(sent.map((c) => c.chatId)).toEqual(['202']);
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'digest_sent'").get()).toEqual({ n: 1 });
  });

  it('batches delivery to at most DIGEST_BATCH_LIMIT subscribers per cron run', async () => {
    const db = fakeD1({ schema: true });
    const total = DIGEST_BATCH_LIMIT + 5;
    for (let i = 1; i <= total; i++) {
      await subscribeDigest(db, String(1000 + i), 'batken', 'ru', FRI_DEC_1800 - 3600_000 + i);
    }
    let fetchCalls = 0;
    const sentIds: string[] = [];
    const deps = {
      fetchWeekend: async () => {
        fetchCalls++;
        return { sat: null, sun: null };
      },
      send: async (chatId: string) => {
        sentIds.push(chatId);
        return { ok: true, blocked: false };
      }
    };
    const batchEnv = { DB: db, TELEGRAM_BOT_TOKEN: TOKEN, APP_BASE_URL: APP_URL };
    expect(await sendWeekendDigests(batchEnv, FRI_DEC_1800, deps)).toBe(DIGEST_BATCH_LIMIT);
    expect(fetchCalls).toBe(3); // cached across all 25 subscribers
    expect(await sendWeekendDigests(batchEnv, FRI_DEC_1800 + 2 * 60_000, deps)).toBe(5);
    expect(await sendWeekendDigests(batchEnv, FRI_DEC_1800 + 4 * 60_000, deps)).toBe(0);
    expect(new Set(sentIds).size).toBe(total);
  });
});
