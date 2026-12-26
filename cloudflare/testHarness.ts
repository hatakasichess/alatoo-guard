import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, vi } from 'vitest';
import worker from './worker.js';
import { fakeD1 } from './testD1';

/**
 * Drives the real worker on a real SQLite database. Only the clock and Telegram are replaced:
 * `tg.fail` decides, per chat, whether a sendMessage is answered with an error.
 */

const TOKEN = 'test-bot-token';
const WEBHOOK_SECRET = createHmac('sha256', TOKEN).update('alatoo-tg-webhook-v1').digest('hex').slice(0, 48);

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const START = Date.UTC(2026, 11, 15, 3); // 09:00 in Bishkek

export type Sent = { chatId: string; text: string; markup: string };
type Env = { DB: ReturnType<typeof fakeD1>; TELEGRAM_BOT_TOKEN: string; APP_BASE_URL: string };

export const tg: {
  fail: (chatId: string) => null | 502 | 403;
  sent: Sent[];
  /** Every sendMessage, delivered or not. */
  attempts: string[];
  toasts: string[];
} = { fail: () => null, sent: [], attempts: [], toasts: [] };

let env: Env;
let pending: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };
async function settle() {
  while (pending.length) await Promise.all(pending.splice(0));
}

export const sql = (query: string) => env.DB.sqlite.prepare(query).all() as Record<string, unknown>[];
/** Runs `during` once, right before the worker's next UPDATE of safety_sessions. */
export function beforeNextUpdate(during: () => Promise<void>) {
  const prepare = env.DB.prepare;
  env.DB.prepare = (query: string) => {
    const stmt = prepare(query);
    if (!/^\s*UPDATE\s+safety_sessions/i.test(query)) return stmt;
    const run = stmt.run;
    stmt.run = async () => {
      env.DB.prepare = prepare;
      await during();
      return run();
    };
    return stmt;
  };
}
export const setNow = (ms: number) => void vi.setSystemTime(ms);

export async function api(method: string, path: string, body: unknown = {}) {
  const res = await worker.fetch(
    new Request(`https://api.test${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', 'X-Edit-Secret': 'secret-1' },
      body: method === 'GET' ? undefined : JSON.stringify(body)
    }),
    env,
    ctx
  );
  await settle();
  if (res.status !== 200) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
}

async function webhook(update: Record<string, unknown>) {
  const res = await worker.fetch(
    new Request('https://api.test/api/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET },
      body: JSON.stringify({ update_id: 1, ...update })
    }),
    env,
    ctx
  );
  await settle();
  if (res.status !== 200) throw new Error(`webhook: ${res.status}`);
}

const from = (id: number, name: string) => ({ id, username: `user${id}`, first_name: name, language_code: 'ru' });
export const says = (id: number, text: string, name = `N${id}`) =>
  webhook({ message: { message_id: 1, chat: { id }, from: from(id, name), text } });
export const taps = (id: number, data: string, name = `N${id}`) =>
  webhook({ callback_query: { id: 'cb', data, from: from(id, name), message: { message_id: 9, chat: { id } } } });

/** One run of the 2-minute cron; `overlapping` starts that many runs at the same moment. */
export async function cron(overlapping = 1) {
  await Promise.all(
    Array.from({ length: overlapping }, () =>
      worker.scheduled({ cron: '*/2 * * * *', scheduledTime: Date.now() }, env, ctx)
    )
  );
  await settle();
}

/** Moves the clock forward and runs the cron every 2 minutes on the way. */
export async function pass(ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    setNow(Math.min(end, Date.now() + 2 * MIN));
    await cron();
  }
}

export const startTimer = (overrides: Record<string, unknown> = {}) =>
  api('POST', '/api/sessions', {
    id: 'sess-1',
    editSecret: 'secret-1',
    rescueToken: 'rescue-token-1',
    routeId: 'ala-archa-aksai',
    routeName: 'Ала-Арча — Водопад Ак-Сай',
    lang: 'ru',
    hikerName: 'Айбек Тестов',
    contactName: 'Азамат',
    contactChannel: '',
    clothingDesc: 'Красная куртка',
    deadlineAt: START + HOUR,
    ...overrides
  });
export const patchTimer = (body: Record<string, unknown>) => api('PATCH', '/api/sessions/sess-1', body);
export const watch = (id: number) => says(id, '/start watch_rescue-token-1_ru');

export const forget = () => {
  tg.sent = [];
  tg.attempts = [];
  tg.toasts = [];
};
export const to = (id: number, part = '') => tg.sent.filter((m) => m.chatId === String(id) && m.text.includes(part));

/** @param schema SQL of an existing database; by default a fresh install from d1_schema.sql. */
export function setUpWorker(schema?: string) {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setNow(START);
    const DB = schema ? fakeD1() : fakeD1({ schema: true });
    if (schema) DB.sqlite.exec(schema);
    env = { DB, TELEGRAM_BOT_TOKEN: TOKEN, APP_BASE_URL: 'https://alatoo-guard.pages.dev' };
    pending = [];
    tg.fail = () => null;
    forget();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const method = String(input instanceof Request ? input.url : input).split('/').pop() ?? '';
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
      const chatId = String(body.chat_id ?? '');
      const text = String(body.text ?? '');
      const reply = (json: unknown, status = 200) =>
        new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
      if (method === 'sendMessage') {
        tg.attempts.push(chatId);
        const code = tg.fail(chatId);
        if (code === 403) return reply({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }, 403);
        if (code) return reply({ ok: false, error_code: code, description: 'Bad Gateway' }, code);
        tg.sent.push({ chatId, text, markup: JSON.stringify(body.reply_markup ?? '') });
      }
      if (method === 'answerCallbackQuery') tg.toasts.push(text);
      return reply({ ok: true, result: method === 'getMe' ? { username: 'AlaTooGuardBot' } : { message_id: 1 } });
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
}
