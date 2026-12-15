import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { BOT_I18N } from './worker.js';
import { fakeD1 } from './testD1';

/**
 * The whole "I am back" alarm, end to end, on a real SQLite database: the contact connects in the
 * bot, the app starts a timer and sends positions, the deadline passes, the cron raises the alarm
 * in Telegram. Only Telegram itself is replaced (every call is recorded).
 */

const TOKEN = 'test-bot-token';
const API = 'https://alatoo-guard-api.test';
const START = Date.UTC(2026, 11, 15, 3); // 09:00 Bishkek
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const WEBHOOK_SECRET = createHmac('sha256', TOKEN).update('alatoo-tg-webhook-v1').digest('hex').slice(0, 48);

type TgCall = { method: string; chatId: string; text: string; body: Record<string, unknown> };

let env: { DB: ReturnType<typeof fakeD1>; TELEGRAM_BOT_TOKEN: string; APP_BASE_URL: string };
let calls: TgCall[];
let pending: Promise<unknown>[];
const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };

async function settle() {
  while (pending.length) await Promise.all(pending.splice(0));
}

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await worker.fetch(
    new Request(`${API}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body)
    }),
    env,
    ctx
  );
  await settle();
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

async function botReceives(chatId: number, username: string, text: string) {
  return call(
    'POST',
    '/api/telegram/webhook',
    { update_id: 1, message: { message_id: 1, chat: { id: chatId }, from: { id: chatId, username, first_name: 'Азамат', language_code: 'ru' }, text } },
    { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET }
  );
}

async function runCron() {
  await worker.scheduled({ cron: '*/2 * * * *', scheduledTime: Date.now() }, env, ctx);
  await settle();
}

const session = (overrides: Record<string, unknown> = {}) => ({
  id: 'sess-1',
  editSecret: 'secret-1',
  rescueToken: 'rescue-token-1',
  routeId: 'ala-archa-aksai',
  routeName: 'Ала-Арча — Водопад Ак-Сай',
  lang: 'ru',
  hikerName: 'Айбек',
  contactName: 'Азамат',
  contactChannel: '@azamat_kg',
  clothingDesc: 'Красная куртка, синий рюкзак',
  deadlineAt: START + 3600_000,
  lastLat: 42.556,
  lastLon: 74.5,
  photoDataUrl: PHOTO,
  ...overrides
});

const sentTo = (chatId: string, method = 'sendMessage') => calls.filter((c) => c.chatId === chatId && c.method === method);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  env = { DB: fakeD1({ schema: true }), TELEGRAM_BOT_TOKEN: TOKEN, APP_BASE_URL: 'https://alatoo-guard.pages.dev' };
  calls = [];
  pending = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = url.split('/').pop() ?? '';
    let body: Record<string, unknown> = {};
    if (init?.body instanceof FormData) body = Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '(file)']));
    else if (typeof init?.body === 'string') body = JSON.parse(init.body);
    calls.push({ method, chatId: String(body.chat_id ?? ''), text: String(body.text ?? body.caption ?? ''), body });
    const result = method === 'getMe' ? { username: 'AlaTooGuardBot' } : { message_id: calls.length };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'Content-Type': 'application/json' } });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('"I am back" alarm, end to end', () => {
  it('alerts the contact on Telegram once the deadline passes, with clothes, photo and last position', async () => {
    await botReceives(777, 'Azamat_KG', '/start');

    const created = await call('POST', '/api/sessions', session());
    expect(created).toEqual({ status: 200, json: { ok: true, telegramLinked: true } });
    expect(sentTo('777').at(-1)!.text).toContain(BOT_I18N.ru.sessionStartedTitle);

    // The app sends positions on the way; a wrong secret is refused.
    expect((await call('PATCH', '/api/sessions/sess-1', { lastLat: 42.6 }, { 'X-Edit-Secret': 'nope' })).status).toBe(401);
    vi.setSystemTime(START + 40 * 60_000);
    const moved = await call('PATCH', '/api/sessions/sess-1', { lastLat: 42.5421, lastLon: 74.4987, lastAlt: 2780 }, { 'X-Edit-Secret': 'secret-1' });
    expect(moved.status).toBe(200);

    // Before the deadline the cron does nothing.
    calls = [];
    await runCron();
    expect(sentTo('777')).toHaveLength(0);
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ status: 'active' });

    // Two minutes after the deadline: the alarm goes out.
    vi.setSystemTime(START + 3600_000 + 2 * 60_000);
    await runCron();
    const alert = sentTo('777');
    expect(alert).toHaveLength(1);
    expect(alert[0].text).toContain('Айбек');
    expect(alert[0].text).toContain('Красная куртка, синий рюкзак');
    expect(alert[0].text).toContain('42.54210');
    expect(alert[0].text).toContain('/#/rescue/rescue-token-1');
    expect(sentTo('777', 'sendPhoto')).toHaveLength(1);
    expect(sentTo('777', 'sendLocation')[0].body).toMatchObject({ latitude: 42.5421, longitude: 74.4987 });

    const row = env.DB.sqlite.prepare('SELECT status, alert_sent_at FROM safety_sessions WHERE id = ?').get('sess-1') as { status: string; alert_sent_at: number };
    expect(row.status).toBe('overdue');
    expect(env.DB.sqlite.prepare('SELECT channel, recipient, status FROM rescue_alerts').all()).toEqual([
      { channel: 'telegram', recipient: '777', status: 'sent' }
    ]);
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ status: 'overdue', hikerName: 'Айбек' });

    // The weekly summary counts it (numbers only).
    expect(env.DB.sqlite.prepare("SELECT key, n FROM daily_counts ORDER BY key").all()).toEqual([
      { key: 'alarm_sent', n: 1 },
      { key: 'timer_started', n: 1 }
    ]);

    // The next cron runs do not repeat the alarm.
    calls = [];
    vi.setSystemTime(START + 3600_000 + 4 * 60_000);
    await runCron();
    expect(sentTo('777')).toHaveLength(0);
  });

  it('a contact who opens the watch link later still gets the alarm', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    await botReceives(555, 'sister', '/start watch_rescue-token-1_ru');
    vi.setSystemTime(START + 3600_000 + 60_000);
    calls = [];
    await runCron();
    expect(sentTo('555')).toHaveLength(1);
    expect(sentTo('555')[0].text).toContain('Айбек');
  });

  it('no alarm after "I am back", after cancelling, or before an extended deadline', async () => {
    await botReceives(777, 'azamat_kg', '/start');
    await call('POST', '/api/sessions', session());
    await call('POST', '/api/sessions', session({ id: 'sess-2', editSecret: 'secret-2', rescueToken: 'rescue-token-2' }));
    await call('POST', '/api/sessions', session({ id: 'sess-3', editSecret: 'secret-3', rescueToken: 'rescue-token-3' }));
    calls = [];

    await call('PATCH', '/api/sessions/sess-1', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-1' });
    expect(sentTo('777').at(-1)!.text).toContain(BOT_I18N.ru.sessionCheckedInTitle);
    await call('PATCH', '/api/sessions/sess-2', { status: 'cancelled' }, { 'X-Edit-Secret': 'secret-2' });
    expect(sentTo('777').at(-1)!.text).toContain(BOT_I18N.ru.sessionCancelledTitle);
    await call('PATCH', '/api/sessions/sess-3', { deadlineAt: START + 3 * 3600_000 }, { 'X-Edit-Secret': 'secret-3' });
    expect(sentTo('777').at(-1)!.text).toContain(BOT_I18N.ru.sessionExtendedTitle);

    calls = [];
    vi.setSystemTime(START + 2 * 3600_000);
    await runCron();
    expect(sentTo('777')).toHaveLength(0);

    vi.setSystemTime(START + 3 * 3600_000 + 60_000);
    await runCron();
    expect(sentTo('777')).toHaveLength(1);
    expect(env.DB.sqlite.prepare("SELECT id FROM safety_sessions WHERE status = 'overdue'").all()).toEqual([{ id: 'sess-3' }]);
  });

  it('a contact reachable only by phone is logged as no recipient, and the cron records its run', async () => {
    const created = await call('POST', '/api/sessions', session({ contactChannel: '+996 555 123 456' }));
    expect(created.json).toEqual({ ok: true, telegramLinked: false });
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(env.DB.sqlite.prepare('SELECT status FROM rescue_alerts').all()).toEqual([{ status: 'no_recipient' }]);

    const health = await call('GET', '/api/health');
    expect(health.json).toMatchObject({ cron: { lastRunAgeSec: 0, lastRunOk: true }, database: true });
  });
});

describe('"Check the connection" test alert', () => {
  it('reaches a connected contact, clearly marked as a test, at most 3 times an hour', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    const secret = { 'X-Edit-Secret': 'secret-1' };

    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, secret)).json).toEqual({ ok: false, error: 'not_linked' });
    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, { 'X-Edit-Secret': 'nope' })).status).toBe(401);

    await botReceives(555, 'sister', '/start watch_rescue-token-1_ky');
    calls = [];
    const ok = await call('POST', '/api/sessions/sess-1/test-alert', {}, secret);
    expect(ok).toEqual({ status: 200, json: { ok: true, delivered: true } });
    expect(sentTo('555')[0].text).toContain('ТЕКШЕРҮҮ');
    expect(sentTo('555')[0].text).toContain('Айбек');

    await call('POST', '/api/sessions/sess-1/test-alert', {}, secret);
    await call('POST', '/api/sessions/sess-1/test-alert', {}, secret);
    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, secret)).status).toBe(429);

    // A test never counts as an alarm.
    expect(env.DB.sqlite.prepare("SELECT status FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({ status: 'active' });
    expect(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM rescue_alerts').get()).toEqual({ n: 0 });
  });

  it('config says whether alarms can also go by email', async () => {
    expect((await call('GET', '/api/config')).json).toMatchObject({ emailAlerts: false, botUsername: 'AlaTooGuardBot' });
  });
});
