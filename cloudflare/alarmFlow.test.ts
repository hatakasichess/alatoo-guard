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
    // Named by @username, the contact is only invited: nothing is linked until they agree.
    expect(created).toEqual({ status: 200, json: { ok: true, telegramLinked: false, invited: true } });
    const invite = sentTo('777').at(-1)!;
    expect(invite.text).toContain('Вас указали контактом безопасности');
    expect(JSON.stringify(invite.body.reply_markup)).toContain('watch_ok:rescue-token-1');
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ telegramLinked: false });
    await botTaps(777, 'watch_ok:rescue-token-1');
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ telegramLinked: true, watchers: 1 });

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
    expect(alert[0].text).not.toContain('ref=contact');
    expect(JSON.stringify(alert[0].body.reply_markup)).not.toContain('ref=contact');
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

  it('with no GPS from the phone the alarm says so, with no map pin', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '', lastLat: null, lastLon: null }));
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(sentTo('501')[0].text).toContain('телефон не передал GPS');
    expect(JSON.stringify(sentTo('501')[0].body.reply_markup)).not.toContain('maps.google');
    expect(sentTo('501', 'sendLocation')).toHaveLength(0);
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

  it('refuses a deadline in the past or beyond a week, and a short rescue token', async () => {
    expect((await call('POST', '/api/sessions', session({ deadlineAt: START - 3600_000 }))).status).toBe(400);
    expect((await call('POST', '/api/sessions', session({ deadlineAt: START + 8 * 24 * 3600_000 }))).status).toBe(400);
    expect((await call('POST', '/api/sessions', session({ rescueToken: 'abc' }))).status).toBe(400);
    expect(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM safety_sessions').get()).toEqual({ n: 0 });
  });

  it('no alarm after "I am back", after cancelling, or before an extended deadline', async () => {
    await botReceives(777, 'azamat_kg', '/start');
    await call('POST', '/api/sessions', session());
    await call('POST', '/api/sessions', session({ id: 'sess-2', editSecret: 'secret-2', rescueToken: 'rescue-token-2' }));
    await call('POST', '/api/sessions', session({ id: 'sess-3', editSecret: 'secret-3', rescueToken: 'rescue-token-3' }));
    for (const n of [1, 2, 3]) await botTaps(777, `watch_ok:rescue-token-${n}`);
    // A fourth invitation to the same person on the same day is not sent.
    calls = [];
    const fourth = await call('POST', '/api/sessions', session({ id: 'sess-4', editSecret: 'secret-4', rescueToken: 'rescue-token-4' }));
    expect(fourth.json).toMatchObject({ invited: false });
    expect(sentTo('777')).toHaveLength(0);
    await call('PATCH', '/api/sessions/sess-4', { status: 'cancelled' }, { 'X-Edit-Secret': 'secret-4' });
    calls = [];

    await call('PATCH', '/api/sessions/sess-1', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-1' });
    const checkedInMsg = sentTo('777').at(-1)!.text;
    expect(checkedInMsg).toContain(BOT_I18N.ru.sessionCheckedInTitle);
    expect(checkedInMsg).toContain('https://alatoo-guard.pages.dev/?ref=contact');
    await call('PATCH', '/api/sessions/sess-2', { status: 'cancelled' }, { 'X-Edit-Secret': 'secret-2' });
    const cancelledMsg = sentTo('777').at(-1)!.text;
    expect(cancelledMsg).toContain(BOT_I18N.ru.sessionCancelledTitle);
    expect(cancelledMsg).toContain('https://alatoo-guard.pages.dev/?ref=contact');
    await call('PATCH', '/api/sessions/sess-3', { deadlineAt: START + 3 * 3600_000 }, { 'X-Edit-Secret': 'secret-3' });
    const extendedMsg = sentTo('777').at(-1)!.text;
    expect(extendedMsg).toContain(BOT_I18N.ru.sessionExtendedTitle);
    expect(extendedMsg).not.toContain('ref=contact');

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
    expect(created.json).toEqual({ ok: true, telegramLinked: false, invited: false });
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
    expect(ok).toEqual({ status: 200, json: { ok: true, delivered: true, reached: 1, of: 1 } });
    expect(sentTo('555')[0].text).toContain('ТЕКШЕРҮҮ');
    expect(sentTo('555')[0].text).toContain('Айбек');

    await call('POST', '/api/sessions/sess-1/test-alert', {}, secret);
    await call('POST', '/api/sessions/sess-1/test-alert', {}, secret);
    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, secret)).status).toBe(429);
    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, secret)).status).toBe(429);
    // The turned-away sender is counted once for the flood alert, however often it retries.
    expect(env.DB.sqlite.prepare("SELECT SUM(n) AS n FROM daily_counts WHERE key = 'rate_limited'").get()).toEqual({ n: 1 });

    // A test never counts as an alarm.
    expect(env.DB.sqlite.prepare("SELECT status FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({ status: 'active' });
    expect(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM rescue_alerts').get()).toEqual({ n: 0 });
  });

  it('config says whether alarms can also go by email', async () => {
    expect((await call('GET', '/api/config')).json).toMatchObject({ emailAlerts: false, botUsername: 'AlaTooGuardBot' });
  });
});

async function botTaps(chatId: number, data: string) {
  return call(
    'POST',
    '/api/telegram/webhook',
    { update_id: 2, callback_query: { id: 'cb1', data, from: { id: chatId }, message: { message_id: 9, chat: { id: chatId } } } },
    { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET }
  );
}

describe('group hikes', () => {
  it('migrates old sessions, limits the public response and includes the count in both alarms', async () => {
    env.DB.sqlite.exec('ALTER TABLE safety_sessions DROP COLUMN group_size');
    Object.assign(env, { RESEND_API_KEY: 'test' });
    const hike = session({ groupSize: 8, hikerName: 'Айбек Тест', contactChannel: 'test@example.org' });
    expect((await call('POST', '/api/sessions', hike)).status).toBe(200);
    const path = '/api/group/rescue-token-1';
    expect((await call('GET', path)).json).toEqual({ ok: true, session: {
      organizer: 'Айбек', routeId: hike.routeId, routeName: hike.routeName, deadlineAt: hike.deadlineAt, status: 'active'
    } });
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ groupSize: 8 });
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    vi.setSystemTime(hike.deadlineAt + 1);
    expect((await call('GET', path)).json.session).toMatchObject({ status: 'overdue' });
    calls = [];
    await runCron();
    expect(sentTo('501')[0].text).toContain('Человек в группе:</b> 8');
    expect(calls.find(c => c.method === 'emails')?.body.html).toContain('Человек в группе:</strong> 8');
    vi.setSystemTime(START + 8 * 86400_000);
    expect((await call('GET', path)).status).toBe(404);
  });

  it('the group code opens only the group view; its watchers see details once the alarm is due', async () => {
    // A database from before the group code: the columns are added on first use.
    env.DB.sqlite.exec('DROP INDEX idx_sessions_group_token; ALTER TABLE safety_sessions DROP COLUMN group_token; ALTER TABLE session_watchers DROP COLUMN via_group');
    const hike = session({ groupSize: 4, groupToken: 'group-token-1', hikerName: 'Айбек Тестов', contactChannel: '' });
    expect((await call('POST', '/api/sessions', hike)).status).toBe(200);
    expect((await call('GET', '/api/group/group-token-1')).json.session).toMatchObject({ organizer: 'Айбек', status: 'active' });
    expect((await call('GET', '/api/group/rescue-token-1')).status).toBe(404);
    expect((await call('GET', '/api/rescue/group-token-1')).status).toBe(404);

    const secret = /Тестов|Красная куртка|42\.556|rescue-token-1|#\/rescue/;
    const lastTo = (chatId: string) => {
      const msg = calls.filter(c => c.chatId === chatId && /sendMessage|editMessageText/.test(c.method)).at(-1)!;
      return msg.text + JSON.stringify(msg.body.reply_markup ?? '');
    };
    // A member's mother connects with the group code.
    await botReceives(601, 'aunt', '/start watch_group-token-1_ru');
    expect(lastTo('601')).toContain('Организатор группы:</b> Айбек');
    expect(lastTo('601')).not.toMatch(secret);
    const linked = env.DB.sqlite.prepare('SELECT telegram_chat_id FROM safety_sessions WHERE id = ?').get('sess-1') as { telegram_chat_id: string | null };
    expect(linked.telegram_chat_id).toBeNull();
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ watchers: 1 });

    await botReceives(601, 'aunt', '/status');
    expect(lastTo('601')).toContain('Айбек');
    expect(lastTo('601')).not.toMatch(secret);
    await botTaps(601, 'watch_chk:group-token-1');
    expect(lastTo('601')).toContain('Айбек');
    expect(lastTo('601')).not.toMatch(secret);

    // The organizer extends the deadline and checks the connection: first name only, no rescue page.
    const extended = START + 2 * 3600_000;
    await call('PATCH', '/api/sessions/sess-1', { deadlineAt: extended }, { 'X-Edit-Secret': 'secret-1' });
    expect(lastTo('601')).toContain('продлено');
    expect(lastTo('601')).toContain('Айбек');
    expect(lastTo('601')).not.toMatch(secret);
    await call('POST', '/api/sessions/sess-1/test-alert', {}, { 'X-Edit-Secret': 'secret-1' });
    expect(lastTo('601')).toContain('ПРОВЕРКА');
    expect(lastTo('601')).not.toMatch(secret);

    // Someone with the organizer's own link sees everything, even if they joined with the group code first.
    await botReceives(602, 'brother', '/start watch_group-token-1_ru');
    await botReceives(602, 'brother', '/start watch_rescue-token-1_ru');
    await botReceives(602, 'brother', '/status');
    expect(lastTo('602')).toContain('Красная куртка');

    // The group is late: the alarm reaches the group watcher with everything rescuers need.
    vi.setSystemTime(extended + 2 * 60_000);
    calls = [];
    await runCron();
    const alarm = sentTo('601')[0];
    expect(alarm.text).toContain('Красная куртка');
    expect(alarm.text + JSON.stringify(alarm.body.reply_markup)).toContain('/#/rescue/rescue-token-1');
    await botReceives(601, 'aunt', '/status');
    expect(lastTo('601')).toContain('Тестов');
  });

  it.each(['short', 'rescue-token-1', 'with spaces in it'])('rejects group code %s', async groupToken => {
    expect((await call('POST', '/api/sessions', session({ groupToken }))).status).toBe(400);
  });

  it('rate limits lookups even when the token is unknown', async () => {
    for (let i = 0; i < 60; i++) {
      expect((await call('GET', '/api/group/unknown-token-' + i)).status).toBe(404);
    }
    expect((await call('GET', '/api/group/unknown-token-60')).status).toBe(429);
  });

  it.each([0, 1.5, 31])('rejects group size %s', async groupSize => {
    expect((await call('POST', '/api/sessions', session({ groupSize }))).status).toBe(400);
  });

  it.each([[2, 4], [30, 15]])('caps watchers for %i hikers at %i', async (groupSize, limit) => {
    await call('POST', '/api/sessions', session({ groupSize }));
    for (let i = 1; i <= limit + 1; i++) await botReceives(i, 'contact', '/start watch_rescue-token-1_en');
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ watchers: limit });
    expect(sentTo(String(limit + 1))[0].text).toContain(String(limit));
  });
});

describe('several contacts on one timer', () => {
  it('everyone who tapped Start gets the alarm, at most 3 people', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    for (const [id, name] of [[501, 'mom'], [502, 'brother'], [503, 'friend']] as const) {
      await botReceives(id, name, '/start watch_rescue-token-1_ru');
    }
    await botReceives(502, 'brother', '/start watch_rescue-token-1_ru'); // tapping twice is fine
    calls = [];
    await botReceives(504, 'neighbour', '/start watch_rescue-token-1_ru');
    expect(sentTo('504')[0].text).toContain('уже подключены 3 человека');

    const rescue = await call('GET', '/api/rescue/rescue-token-1');
    expect(rescue.json.session).toMatchObject({ telegramLinked: true, watchers: 3, hikerLinked: false });

    // "Check the connection" reaches all three.
    calls = [];
    expect((await call('POST', '/api/sessions/sess-1/test-alert', {}, { 'X-Edit-Secret': 'secret-1' })).json).toMatchObject({ reached: 3, of: 3 });

    // The deadline passes: all three get the alarm, the photo and the location; nobody else does.
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    for (const id of ['501', '502', '503']) {
      expect(sentTo(id)[0].text).toContain('Айбек');
      expect(sentTo(id, 'sendPhoto')).toHaveLength(1);
      expect(sentTo(id, 'sendLocation')).toHaveLength(1);
    }
    expect(sentTo('504')).toHaveLength(0);
    expect(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM rescue_alerts WHERE status = 'sent'").get()).toEqual({ n: 3 });
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'alarm_sent'").get()).toEqual({ n: 1 });

    // Checking in afterwards tells all three.
    calls = [];
    await call('PATCH', '/api/sessions/sess-1', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-1' });
    for (const id of ['501', '502', '503']) expect(sentTo(id)).toHaveLength(1);

    // Each of them sees the timer in the bot's status screen.
    expect(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM session_watchers').get()).toEqual({ n: 3 });
  });
});

describe("the hiker's own reminder in Telegram", () => {
  async function connectHiker() {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    expect((await call('POST', '/api/sessions/sess-1/hiker-link', {}, { 'X-Edit-Secret': 'nope' })).status).toBe(401);
    const link = await call('POST', '/api/sessions/sess-1/hiker-link', {}, { 'X-Edit-Secret': 'secret-1' });
    const code = String(link.json.code);
    expect(code).toMatch(/^[0-9a-f]{24}$/);
    // The same code on every call, so the app can ask again after a reload.
    expect((await call('POST', '/api/sessions/sess-1/hiker-link', {}, { 'X-Edit-Secret': 'secret-1' })).json.code).toBe(code);
    calls = [];
    await botReceives(777, 'aibek', `/start hk_${code}_ru`);
    expect(sentTo('777')[0].text).toContain('Подключено');
    expect(sentTo('777')[0].text).toContain('срок 10:00');
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ hikerLinked: true, watchers: 1 });
    return code;
  }

  it('reminds once, 30 minutes before; "+1 hour" moves the deadline and tells the contact', async () => {
    const code = await connectHiker();

    calls = [];
    vi.setSystemTime(START + 20 * 60_000); // 40 minutes left
    await runCron();
    expect(sentTo('777')).toHaveLength(0);

    vi.setSystemTime(START + 31 * 60_000); // 29 minutes left
    await runCron();
    await runCron();
    const reminders = sentTo('777');
    expect(reminders).toHaveLength(1);
    expect(reminders[0].text).toContain('До срока 30 минут');
    expect(JSON.stringify(reminders[0].body.reply_markup)).toContain(`hk_ext:${code}`);

    // Someone else's chat cannot press the hiker's buttons.
    await botTaps(501, `hk_ext:${code}`);
    expect(env.DB.sqlite.prepare("SELECT deadline_at FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({ deadline_at: START + 3600_000 });

    calls = [];
    await botTaps(777, `hk_ext:${code}`);
    expect(env.DB.sqlite.prepare("SELECT deadline_at, status FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({
      deadline_at: START + 2 * 3600_000,
      status: 'active'
    });
    expect(sentTo('501')[0].text).toContain('продлил');
    expect(calls.find((c) => c.method === 'editMessageText')?.text).toContain('Срок продлён до 11:00');

    // The app sees the new deadline; a new reminder comes before it, and no alarm at the old one.
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ deadlineAt: START + 2 * 3600_000, status: 'active' });
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(sentTo('501')).toHaveLength(0);
    vi.setSystemTime(START + 2 * 3600_000 - 20 * 60_000);
    await runCron();
    expect(sentTo('777')).toHaveLength(1);
  });

  it('after the alarm the hiker is told and can still say "I am back"', async () => {
    const code = await connectHiker();
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(sentTo('501')[0].text).toContain('Айбек');
    const toHiker = sentTo('777').at(-1)!;
    expect(toHiker.text).toContain('Срок прошёл, близким отправлена тревога');
    expect(JSON.stringify(toHiker.body.reply_markup)).not.toContain('hk_ext');

    // "+1 hour" no longer works after the alarm, "I am back" does and stands the contact down.
    await botTaps(777, `hk_ext:${code}`);
    expect(env.DB.sqlite.prepare("SELECT status FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({ status: 'overdue' });
    calls = [];
    await botTaps(777, `hk_in:${code}`);
    expect(env.DB.sqlite.prepare("SELECT status FROM safety_sessions WHERE id = 'sess-1'").get()).toEqual({ status: 'checked_in' });
    expect(sentTo('501')).toHaveLength(1);
    expect((await call('GET', '/api/rescue/rescue-token-1')).json.session).toMatchObject({ status: 'checked_in' });
  });

  it('tells the hiker when nobody could get the alarm', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    const { code } = (await call('POST', '/api/sessions/sess-1/hiker-link', {}, { 'X-Edit-Secret': 'secret-1' })).json as { code: string };
    await botReceives(777, 'aibek', `/start hk_${code}`);
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(sentTo('777')[0].text).toContain('тревогу получить некому');
  });
});

describe('Telegram is down when the alarm fires', () => {
  /** Telegram answers every sendMessage with an error until `up()` is called. */
  function telegramDown() {
    const realFetch = globalThis.fetch;
    let down = true;
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (down && url.endsWith('/sendMessage')) {
        calls.push({ method: 'failed', chatId: '', text: '', body: {} });
        return new Response(JSON.stringify({ ok: false, error_code: 502, description: 'Bad Gateway' }), { status: 502 });
      }
      return realFetch(input, init);
    });
    return { up: () => void (down = false) };
  }
  const alertsFor = () =>
    env.DB.sqlite.prepare("SELECT recipient, status FROM rescue_alerts WHERE channel = 'telegram' ORDER BY created_at").all();

  it('the alarm is sent again on the next cron run, once, and the repeats start', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    const telegram = telegramDown();

    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(alertsFor()).toEqual([{ recipient: '501', status: 'telegram_failed' }]);

    // Still down: tried again, but the failure is not logged a second time.
    vi.setSystemTime(START + 3600_000 + 3 * 60_000);
    await runCron();
    expect(alertsFor()).toHaveLength(1);

    telegram.up();
    calls = [];
    vi.setSystemTime(START + 3600_000 + 5 * 60_000);
    await runCron();
    const alert = sentTo('501');
    expect(alert).toHaveLength(1);
    expect(alert[0].text).toContain('Айбек');
    expect(sentTo('501', 'sendLocation')).toHaveLength(1);
    expect(alertsFor()).toEqual([
      { recipient: '501', status: 'telegram_failed' },
      { recipient: '501', status: 'sent' }
    ]);

    // Delivered: no more retries, and the 30-minute repeats now include this contact.
    calls = [];
    vi.setSystemTime(START + 3600_000 + 7 * 60_000);
    await runCron();
    expect(sentTo('501')).toHaveLength(0);
    vi.setSystemTime(START + 3600_000 + 36 * 60_000);
    await runCron();
    expect(sentTo('501').filter((c) => c.text.includes('Тревога всё ещё активна'))).toHaveLength(1);
    expect(env.DB.sqlite.prepare("SELECT n FROM daily_counts WHERE key = 'alarm_sent_late'").get()).toEqual({ n: 1 });
  });

  it('gives up after 6 hours, and never retries once the hiker is back', async () => {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    const telegram = telegramDown();
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();

    telegram.up();
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000 + 6 * 3600_000 + 60_000);
    await runCron();
    expect(sentTo('501')).toHaveLength(0);

    // A fresh failure, then "I am back" before Telegram recovers.
    await call('POST', '/api/sessions', session({ id: 'sess-2', editSecret: 'secret-2', rescueToken: 'rescue-token-2', deadlineAt: Date.now() + 3600_000, contactChannel: '' }));
    await botReceives(502, 'brother', '/start watch_rescue-token-2_ru');
    const again = telegramDown();
    vi.setSystemTime(Date.now() + 3600_000 + 60_000);
    await runCron();
    await call('PATCH', '/api/sessions/sess-2', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-2' });
    again.up();
    calls = [];
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await runCron();
    expect(sentTo('502').filter((c) => c.text.includes('Айбек') && c.text.includes('rescue'))).toHaveLength(0);
  });
});

describe('after the alarm: "I am on it" and repeats', () => {
  async function overdueWithTwoContacts() {
    await call('POST', '/api/sessions', session({ contactChannel: '' }));
    await botReceives(501, 'mom', '/start watch_rescue-token-1_ru');
    await botReceives(502, 'brother', '/start watch_rescue-token-1_ru');
    calls = [];
    vi.setSystemTime(START + 3600_000 + 60_000);
    await runCron();
    expect(JSON.stringify(sentTo('501')[0].body.reply_markup)).toContain('ack:rescue-token-1');
  }
  const tapAck = (chatId: number, name: string) =>
    call(
      'POST',
      '/api/telegram/webhook',
      { update_id: 3, callback_query: { id: 'cb2', data: 'ack:rescue-token-1', from: { id: chatId, first_name: name }, message: { message_id: 9, chat: { id: chatId } } } },
      { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET }
    );

  it('repeats every 30 minutes, at most 3 times, while nobody answers', async () => {
    await overdueWithTwoContacts();
    calls = [];
    vi.setSystemTime(START + 3600_000 + 20 * 60_000);
    await runCron();
    expect(sentTo('501')).toHaveLength(0);

    for (let i = 1; i <= 4; i++) {
      vi.setSystemTime(START + 3600_000 + 60_000 + i * 31 * 60_000);
      await runCron();
    }
    const repeats = sentTo('501').filter((c) => c.text.includes('Тревога всё ещё активна'));
    expect(repeats.map((c) => c.text.match(/повтор (\d) из 3/)?.[1])).toEqual(['1', '2', '3']);
    expect(repeats.every((c) => !c.text.includes('ref=contact'))).toBe(true);
    expect(sentTo('502').filter((c) => c.text.includes('Тревога всё ещё активна'))).toHaveLength(3);
    expect(JSON.stringify(repeats[0].body.reply_markup)).toContain('ack:rescue-token-1');
  });

  it('one contact answers: the others are told and the repeats stop', async () => {
    await overdueWithTwoContacts();

    // Someone who did not get the alarm cannot answer for the family.
    await tapAck(999, 'Stranger');
    expect(env.DB.sqlite.prepare('SELECT acked_by FROM alarm_followups').get()).toEqual({ acked_by: null });

    calls = [];
    await tapAck(501, 'Гульнара');
    expect(sentTo('501').at(-1)!.text).toContain('Повторов тревоги больше не будет');
    expect(sentTo('502')[0].text).toContain('<b>Гульнара</b> в курсе тревоги (Айбек)');

    // A second tap says who is already on it.
    calls = [];
    await tapAck(502, 'Азамат');
    const toast = calls.find((c) => c.method === 'answerCallbackQuery');
    expect(JSON.stringify(toast?.body)).toContain('Уже в курсе: Гульнара');

    calls = [];
    vi.setSystemTime(START + 3 * 3600_000);
    await runCron();
    expect(calls.filter((c) => c.text.includes('Тревога всё ещё активна'))).toHaveLength(0);
  });

  it('no repeats once the hiker is back', async () => {
    await overdueWithTwoContacts();
    await call('PATCH', '/api/sessions/sess-1', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-1' });
    calls = [];
    vi.setSystemTime(START + 3 * 3600_000);
    await runCron();
    expect(calls.filter((c) => c.text.includes('Тревога всё ещё активна'))).toHaveLength(0);
    await tapAck(501, 'Гульнара');
    expect(JSON.stringify(calls.find((c) => c.method === 'answerCallbackQuery')?.body)).toContain('Тревога сейчас не активна');
  });
});

describe('app opens and the owner\'s /stats', () => {
  it('counts each ping by platform and language, and shows them only to the admin chat', async () => {
    expect((await call('POST', '/api/ping', { platform: 'android', lang: 'ky' })).json).toEqual({ ok: true });
    await call('POST', '/api/ping', { platform: 'android', lang: 'ru' });
    await call('POST', '/api/ping', { platform: 'web', lang: 'xx' });
    expect((await call('POST', '/api/ping', { platform: 'toaster' })).status).toBe(400);
    expect(env.DB.sqlite.prepare("SELECT key, n FROM daily_counts WHERE key LIKE 'open_%' ORDER BY key").all()).toEqual([
      { key: 'open_android', n: 2 },
      { key: 'open_lang_ky', n: 1 },
      { key: 'open_lang_ru', n: 1 },
      { key: 'open_web', n: 1 }
    ]);

    // Someone else typing /stats gets the usual hint, not the numbers.
    await botReceives(777, 'Azamat_KG', '/stats');
    expect(sentTo('777').at(-1)!.text).not.toContain('AlaToo Guard — 7 дней');

    (env as Record<string, unknown>).ADMIN_CHAT_ID = '900';
    await botReceives(900, 'owner', '/stats');
    const stats = sentTo('900').at(-1)!.text;
    expect(stats).toContain('AlaToo Guard — 7 дней 09.12–15.12');
    expect(stats).toContain('Android 2, сайт 1');
    expect(stats).toContain('кырг. 1, рус. 1, англ. 0');
  });

  it('counts hikes and where openings came from, without counting them as openings', async () => {
    await call('POST', '/api/ping', { platform: 'android', event: 'track_started' });
    await call('POST', '/api/ping', { platform: 'android', event: 'track_resumed' });
    await call('POST', '/api/ping', { platform: 'web', event: 'ref', ref: 'contact' });
    await call('POST', '/api/ping', { platform: 'web', event: 'ref', ref: 'page' });
    expect((await call('POST', '/api/ping', { platform: 'web', event: 'ref', ref: 'evil' })).status).toBe(400);
    expect((await call('POST', '/api/ping', { platform: 'web', event: 'install_malware' })).status).toBe(400);
    expect(env.DB.sqlite.prepare('SELECT key, n FROM daily_counts ORDER BY key').all()).toEqual([
      { key: 'open_ref_contact', n: 1 },
      { key: 'open_ref_page', n: 1 },
      { key: 'track_resumed', n: 1 },
      { key: 'track_started', n: 1 }
    ]);

    (env as Record<string, unknown>).ADMIN_CHAT_ID = '900';
    await botReceives(900, 'owner', '/stats');
    const stats = sentTo('900').at(-1)!.text;
    expect(stats).toContain('записывали трек (устройств за день, сумма) 1');
    expect(stats).toContain('трек продолжен после закрытия приложения: 1');
    expect(stats).toContain('от бота близким 1, из пятничной сводки 0, со страниц маршрутов 1');
  });
});

describe('guide checks of routes', () => {
  const check = (overrides: Record<string, unknown> = {}) => ({
    routeId: 'kegeti-waterfall-easy',
    routeName: 'Кегети — Водопад Кегети',
    guideName: 'Бакыт Асанов',
    guideOrg: 'Альпклуб «Тянь-Шань»',
    guideContact: '+996 555 000 111',
    walkedOn: '2026-12-10',
    verdict: 'matches',
    note: 'Тропа чистая, у водопада наледь',
    consent: true,
    track: [
      [75.141, 42.619, 1490],
      [75.13, 42.59, 1650],
      [75.118, 42.566, 1800]
    ],
    trackKm: 6.7,
    nearShare: 0.93,
    ...overrides
  });
  const tapModerate = (fromId: number, data: string) =>
    call(
      'POST',
      '/api/telegram/webhook',
      { update_id: 2, callback_query: { id: 'cb-rc', from: { id: fromId, first_name: 'Owner' }, data, message: { message_id: 9, chat: { id: fromId } } } },
      { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET }
    );

  it('goes to the owner with the GPX, and after approval is public without the contact', async () => {
    (env as Record<string, unknown>).ADMIN_CHAT_ID = '900';
    expect((await call('POST', '/api/route-checks', check({ consent: false }))).status).toBe(400);
    expect((await call('POST', '/api/route-checks', check({ walkedOn: '2031-01-01' }))).status).toBe(400);

    const sent = await call('POST', '/api/route-checks', check());
    expect(sent.json).toMatchObject({ ok: true, status: 'pending' });
    const card = sentTo('900').at(-1)!;
    expect(card.text).toContain('ПРОВЕРКА МАРШРУТА ГИДОМ');
    expect(card.text).toContain('+996 555 000 111');
    expect(card.text).toContain('93% точек в 150 м');
    expect(sentTo('900', 'sendDocument')).toHaveLength(1);
    // Then the track on a map (no tiles in tests: drawn on the plain grid).
    expect(sentTo('900', 'sendPhoto')).toHaveLength(1);
    expect(sentTo('900', 'sendPhoto')[0].text).toContain('Трек гида на маршруте');
    expect((await call('GET', '/api/route-checks')).json.checks).toEqual([]);

    // Only the owner can decide.
    await tapModerate(777, `rc_approve:${sent.json.id}`);
    expect((await call('GET', '/api/route-checks')).json.checks).toEqual([]);

    await tapModerate(900, `rc_approve:${sent.json.id}`);
    const pub = (await call('GET', '/api/route-checks')).json.checks as Array<Record<string, unknown>>;
    expect(pub).toEqual([
      {
        id: sent.json.id,
        routeId: 'kegeti-waterfall-easy',
        guideName: 'Бакыт Асанов',
        guideOrg: 'Альпклуб «Тянь-Шань»',
        walkedOn: '2026-12-10',
        verdict: 'matches',
        note: 'Тропа чистая, у водопада наледь'
      }
    ]);
    expect(env.DB.sqlite.prepare('SELECT guide_contact FROM route_checks').get()).toEqual({ guide_contact: null });
    expect(calls.find((c) => c.method === 'editMessageText')?.text).toContain('ПРОВЕРКА ОПУБЛИКОВАНА');
  });
});

describe('new routes from guides and the guide-tracks feed', () => {
  const TOKEN_HDR = { Authorization: `Bearer ${'t'.repeat(24)}` };
  const track = (n: number) => Array.from({ length: n }, (_, i) => [74.5 + i * 0.001, 42.5 + i * 0.0005, 2000 + i * 10]);
  const proposal = (overrides: Record<string, unknown> = {}) => ({
    routeName: 'Ущелье Кашка-Суу — водопад',
    lang: 'ru',
    difficulty: 'moderate',
    description: 'Тропа вдоль реки, брод в начале',
    guideName: 'Айгуль Т.',
    guideOrg: 'Альпклуб',
    guideContact: '@aigul_guide',
    walkedOn: '2026-12-10',
    consent: true,
    track: track(25),
    trackKm: 4.2,
    ...overrides
  });
  const tap = (fromId: number, data: string) =>
    call(
      'POST',
      '/api/telegram/webhook',
      { update_id: 3, callback_query: { id: 'cb-rp', from: { id: fromId, first_name: 'Owner' }, data, message: { message_id: 11, chat: { id: fromId } } } },
      { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET }
    );

  it('needs a track, goes to the owner, and once accepted reaches the workflow without the contact', async () => {
    (env as Record<string, unknown>).ADMIN_CHAT_ID = '900';
    expect((await call('POST', '/api/route-proposals', proposal({ track: undefined }))).status).toBe(400);
    expect((await call('POST', '/api/route-proposals', proposal({ track: track(10) }))).status).toBe(400);
    expect((await call('POST', '/api/route-proposals', proposal({ difficulty: 'extreme' }))).status).toBe(400);

    const sent = await call('POST', '/api/route-proposals', proposal());
    expect(sent.json).toMatchObject({ ok: true, status: 'pending' });
    const card = sentTo('900').at(-1)!;
    expect(card.text).toContain('НОВЫЙ МАРШРУТ ОТ ГИДА');
    expect(card.text).toContain('@aigul_guide');
    expect(sentTo('900', 'sendDocument')).toHaveLength(1);
    expect(sentTo('900', 'sendPhoto')).toHaveLength(1);
    expect(sentTo('900', 'sendPhoto')[0].text).toContain('Зелёная точка — старт');
    expect(calls.findIndex((c) => c.method === 'sendPhoto')).toBeGreaterThan(calls.findIndex((c) => c.method === 'sendDocument'));

    // The feed does not exist until the secret is set, and needs it.
    expect((await call('GET', '/api/guide-tracks', undefined, TOKEN_HDR)).status).toBe(404);
    (env as Record<string, unknown>).GUIDE_TRACKS_TOKEN = 't'.repeat(24);
    expect((await call('GET', '/api/guide-tracks')).status).toBe(401);
    expect((await call('GET', '/api/guide-tracks', undefined, { Authorization: `Bearer ${'x'.repeat(24)}` })).status).toBe(401);
    expect((await call('GET', '/api/guide-tracks', undefined, TOKEN_HDR)).json).toEqual({ ok: true, checks: [], proposals: [] });

    await tap(777, `rp_approve:${sent.json.id}`);
    expect(((await call('GET', '/api/guide-tracks', undefined, TOKEN_HDR)).json.proposals as unknown[]).length).toBe(0);

    // The guide's app asks for the status of what it sent: pending until the owner decides.
    const unknownId = '00000000-0000-4000-8000-000000000000';
    expect((await call('POST', '/api/submission-status', { ids: ['not-a-uuid'] })).status).toBe(400);
    expect((await call('POST', '/api/submission-status', { ids: [sent.json.id, unknownId] })).json).toEqual({
      ok: true,
      statuses: { [sent.json.id as string]: { kind: 'proposal', status: 'pending', decidedAt: null } }
    });

    await tap(900, `rp_approve:${sent.json.id}`);
    const feed = (await call('GET', '/api/guide-tracks', undefined, TOKEN_HDR)).json;
    const [p] = feed.proposals as Array<Record<string, unknown>>;
    expect(p).toMatchObject({
      id: sent.json.id,
      routeName: 'Ущелье Кашка-Суу — водопад',
      lang: 'ru',
      difficulty: 'moderate',
      guideName: 'Айгуль Т.',
      guideOrg: 'Альпклуб',
      walkedOn: '2026-12-10'
    });
    expect(p.track).toHaveLength(25);
    expect(JSON.stringify(feed)).not.toContain('aigul_guide');
    expect(env.DB.sqlite.prepare('SELECT guide_contact FROM route_proposals').get()).toEqual({ guide_contact: null });
    const edited = calls.filter((c) => c.method === 'editMessageText').at(-1)!.text;
    expect(edited).toContain('НОВЫЙ МАРШРУТ ПРИНЯТ');
    expect(edited).toContain('PR');
    const status = (await call('POST', '/api/submission-status', { ids: [sent.json.id] })).json.statuses as Record<string, { status: string; decidedAt: number }>;
    expect(status[sent.json.id as string].status).toBe('approved');
    expect(status[sent.json.id as string].decidedAt).toBeGreaterThan(0);
  });

  it('lists approved guide checks that carry a track', async () => {
    (env as Record<string, unknown>).ADMIN_CHAT_ID = '900';
    (env as Record<string, unknown>).GUIDE_TRACKS_TOKEN = 't'.repeat(24);
    const body = {
      routeId: 'kegeti-waterfall-easy',
      routeName: 'Кегети',
      guideName: 'Бакыт',
      guideContact: '+996 555 000 111',
      walkedOn: '2026-12-10',
      verdict: 'differs',
      consent: true
    };
    const withTrack = await call('POST', '/api/route-checks', { ...body, track: track(30) });
    const without = await call('POST', '/api/route-checks', body);
    await tap(900, `rc_approve:${withTrack.json.id}`);
    await tap(900, `rc_approve:${without.json.id}`);
    const checks = (await call('GET', '/api/guide-tracks', undefined, TOKEN_HDR)).json.checks as Array<Record<string, unknown>>;
    expect(checks.map((c) => c.id)).toEqual([withTrack.json.id]);
    expect(checks[0]).toMatchObject({ routeId: 'kegeti-waterfall-easy', verdict: 'differs', guideName: 'Бакыт' });
    expect(checks[0].track).toHaveLength(30);
  });
});

describe('the rescue link and what it keeps to itself', () => {
  it('shows clothes, photo and position while the hiker is out, and none of them once they are back', async () => {
    await call('POST', '/api/sessions', session());
    const out = await call('GET', '/api/rescue/rescue-token-1');
    expect(out.json.session).toMatchObject({
      clothingDesc: 'Красная куртка, синий рюкзак',
      photoDataUrl: PHOTO,
      lastLat: 42.556,
      contactName: 'Азамат'
    });

    await call('PATCH', '/api/sessions/sess-1', { status: 'checked_in' }, { 'X-Edit-Secret': 'secret-1' });
    const res = await worker.fetch(new Request(`${API}/api/rescue/rescue-token-1`, { headers: { 'CF-Connecting-IP': '203.0.113.7' } }), env, ctx);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const back = ((await res.json()) as { session: Record<string, unknown> }).session;
    expect(back).toMatchObject({
      status: 'checked_in',
      hikerName: 'Айбек',
      clothingDesc: '',
      photoDataUrl: null,
      lastLat: null,
      lastLon: null,
      lastAlt: null,
      lastUpdatedAt: null,
      contactName: ''
    });
  });

  it('answers one address 120 times a minute, then asks it to wait', async () => {
    await call('POST', '/api/sessions', session());
    for (let i = 0; i < 120; i++) expect((await call('GET', '/api/rescue/rescue-token-1')).status).toBe(200);
    const limited = await call('GET', '/api/rescue/guessed-token-x');
    expect(limited.status).toBe(429);
    // Another address is not affected, and the next minute the first one is back
    expect((await call('GET', '/api/rescue/rescue-token-1', undefined, { 'CF-Connecting-IP': '198.51.100.9' })).status).toBe(200);
    vi.setSystemTime(START + 61_000);
    expect((await call('GET', '/api/rescue/rescue-token-1')).status).toBe(200);
  });

  it('keeps starting timers past the daily photo cap, without the photo', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await call('POST', '/api/sessions', session({ id: `s-${i}`, rescueToken: `rescue-token-${i}x`, contactChannel: '' }));
      expect(res.json).toEqual({ ok: true, telegramLinked: false, invited: false });
    }
    const over = await call('POST', '/api/sessions', session({ id: 's-10', rescueToken: 'rescue-token-10x', contactChannel: '' }));
    expect(over).toEqual({ status: 200, json: { ok: true, telegramLinked: false, invited: false, photoStored: false } });
    expect((await call('GET', '/api/rescue/rescue-token-10x')).json.session).toMatchObject({
      photoDataUrl: null,
      clothingDesc: 'Красная куртка, синий рюкзак'
    });
    // A timer without a photo does not count against the cap
    expect((await call('POST', '/api/sessions', session({ id: 's-11', rescueToken: 'rescue-token-11x', contactChannel: '', photoDataUrl: undefined }))).json).toEqual({
      ok: true,
      telegramLinked: false,
      invited: false
    });
    // The cap for everyone: other addresses run into it too
    for (let i = 0; i < 90; i++) {
      await call('POST', '/api/sessions', session({ id: `o-${i}`, rescueToken: `other-token-${i}x`, contactChannel: '' }), {
        'CF-Connecting-IP': `198.51.${Math.floor(i / 9)}.${i % 9}`
      });
    }
    const crowd = await call('POST', '/api/sessions', session({ id: 'o-last', rescueToken: 'other-token-lastx', contactChannel: '' }), {
      'CF-Connecting-IP': '192.0.2.200'
    });
    expect(crowd.json).toMatchObject({ ok: true, photoStored: false });
    // A day later photos are kept again
    vi.setSystemTime(START + 24 * 3600_000 + 1);
    const nextDay = await call('POST', '/api/sessions', session({ id: 's-next', rescueToken: 'rescue-token-nextx', contactChannel: '', deadlineAt: START + 25 * 3600_000 }));
    expect(nextDay.json).toEqual({ ok: true, telegramLinked: false, invited: false });
  });
});
