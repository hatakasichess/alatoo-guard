// Usage counts and the weekly summary for the project owner. Only numbers are kept (per day and
// event name), no names, chats or places. "open_*" counts come from the app itself: each device
// reports at most once a day that it was opened, with its platform and language and no id. Every Monday at 09:00 Bishkek time the cron sends last
// week's numbers to ADMIN_CHAT_ID, the same chat that gets the moderation cards.

const BISHKEK_OFFSET_MS = 6 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const bishkekDate = (ms) => new Date(ms + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);

export const COUNT_KEYS = [
  'timer_started',
  'timer_checked_in',
  'alarm_sent',
  'alarm_no_recipient',
  'alarm_telegram_failed',
  'alarm_sent_late',
  'weather_reminder_set',
  'weather_forecast_sent',
  'digest_subscribed',
  'digest_sent',
  'report_submitted',
  'app_error',
  'open_web',
  'open_android',
  'open_ios',
  'open_lang_ky',
  'open_lang_ru',
  'open_lang_en',
  'track_started',
  'track_resumed',
  'open_ref_contact',
  'open_ref_digest',
  'open_ref_page',
  'route_check_submitted',
  'route_proposal_submitted',
  'rate_limited'
];

async function readSummary(db, fromDate, toDate) {
  const { results } = await db
    .prepare('SELECT key, SUM(n) AS n FROM daily_counts WHERE day >= ? AND day <= ? GROUP BY key')
    .bind(fromDate, toDate)
    .all();
  const counts = Object.fromEntries((results ?? []).map((r) => [r.key, Number(r.n)]));
  const one = async (sql, ...args) => Number((await db.prepare(sql).bind(...args).first())?.n ?? 0);
  const snapshot = {
    pendingReports: await one("SELECT COUNT(*) AS n FROM community_reports WHERE status = 'pending'"),
    botUsers: await one('SELECT COUNT(*) AS n FROM telegram_subscribers'),
    activeTimers: await one("SELECT COUNT(*) AS n FROM safety_sessions WHERE status = 'active'")
  };
  return { counts, snapshot };
}

/** For the admin's /stats command: the last 7 days including today. */
export async function buildStatsNow(db, nowMs) {
  await ensureCountsTable(db);
  const fromDate = bishkekDate(nowMs - 6 * DAY_MS);
  const toDate = bishkekDate(nowMs);
  const { counts, snapshot } = await readSummary(db, fromDate, toDate);
  return buildWeeklySummary(fromDate, toDate, counts, snapshot, '7 дней');
}

async function ensureCountsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS daily_counts (
        day TEXT NOT NULL,
        key TEXT NOT NULL,
        n INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (day, key)
      )`
    )
    .run();
}

/** Adds one to today's count for `key`; never throws (counting must not break the real work). */
export async function bumpCount(db, key, nowMs = Date.now()) {
  try {
    await ensureCountsTable(db);
    await db
      .prepare(
        `INSERT INTO daily_counts (day, key, n) VALUES (?, ?, 1)
         ON CONFLICT(day, key) DO UPDATE SET n = n + 1`
      )
      .bind(bishkekDate(nowMs), key)
      .run();
  } catch {
    // ignored
  }
}

/** The most recent Monday 09:00 Bishkek time at or before `nowMs`. */
export function lastSummaryTime(nowMs) {
  const local = new Date(nowMs + BISHKEK_OFFSET_MS);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  let t = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMonday, 9) - BISHKEK_OFFSET_MS;
  if (t > nowMs) t -= 7 * DAY_MS;
  return t;
}

const fmt = (date) => `${date.slice(8, 10)}.${date.slice(5, 7)}`;

export function buildWeeklySummary(fromDate, toDate, counts, snapshot, title = 'неделя') {
  const c = (k) => counts[k] ?? 0;
  const failed = c('alarm_no_recipient') + c('alarm_telegram_failed');
  return [
    `📊 <b>AlaToo Guard — ${title} ${fmt(fromDate)}–${fmt(toDate)}</b>`,
    '',
    `⏱ Таймеры «Я вернулся»: запущено ${c('timer_started')}, отметились «вернулся» ${c('timer_checked_in')}`,
    `🚨 Тревоги: отправлено ${c('alarm_sent')}, не доставлено ${failed}` +
      (failed ? ` (нет получателя ${c('alarm_no_recipient')}, ошибка Telegram ${c('alarm_telegram_failed')})` : '') +
      (c('alarm_sent_late') ? `, доставлено повторной попыткой ${c('alarm_sent_late')}` : ''),
    `🌦 Напоминания о погоде: поставлено ${c('weather_reminder_set')}, прогнозов отправлено ${c('weather_forecast_sent')}`,
    `🗓 Дайджест на выходные: подписок ${c('digest_subscribed')}, отправлено ${c('digest_sent')}`,
    `📍 Точки сообщества: новых ${c('report_submitted')}, ждут проверки сейчас ${snapshot.pendingReports}`,
    `🧭 Гиды: проверок маршрутов ${c('route_check_submitted')}, новых маршрутов ${c('route_proposal_submitted')}`,
    `📱 Открывали приложение (устройств за день, сумма): Android ${c('open_android')}, сайт ${c('open_web')}` +
      (c('open_ios') ? `, iPhone ${c('open_ios')}` : '') +
      ` · языки: кырг. ${c('open_lang_ky')}, рус. ${c('open_lang_ru')}, англ. ${c('open_lang_en')}`,
    `🥾 Походы: записывали трек (устройств за день, сумма) ${c('track_started')}, запускали таймер ${c('timer_started')}` +
      (c('track_resumed') ? ` · трек продолжен после закрытия приложения: ${c('track_resumed')}` : ''),
    `🔗 Пришли по ссылке: от бота близким ${c('open_ref_contact')}, из пятничной сводки ${c('open_ref_digest')}, со страниц маршрутов ${c('open_ref_page')}`,
    `🐞 Сбои в приложении: ${c('app_error')}`,
    ...(c('rate_limited') ? [`🛡 Упёрлись в лимит частоты (адресов за день, сумма): ${c('rate_limited')}`] : []),
    `👥 Писали боту за всё время: ${snapshot.botUsers}, активных таймеров сейчас: ${snapshot.activeTimers}`
  ].join('\n');
}

/**
 * Cron: once a week, after Monday 09:00 Bishkek, sends last week's numbers (Monday to Sunday).
 * The first run after deploy only marks the time, so the first summary has a full week of counts.
 */
export async function maybeSendWeeklySummary(env, nowMs, send) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.ADMIN_CHAT_ID) return false;
  const db = env.DB;
  await ensureCountsTable(db);
  await db
    .prepare('CREATE TABLE IF NOT EXISTS worker_heartbeat (name TEXT PRIMARY KEY, at INTEGER NOT NULL, ok INTEGER NOT NULL, error TEXT)')
    .run();
  const due = lastSummaryTime(nowMs);
  const last = await db.prepare("SELECT at FROM worker_heartbeat WHERE name = 'weekly_summary'").first();
  const mark = () =>
    db
      .prepare(
        `INSERT INTO worker_heartbeat (name, at, ok, error) VALUES ('weekly_summary', ?, 1, NULL)
         ON CONFLICT(name) DO UPDATE SET at = excluded.at`
      )
      .bind(nowMs)
      .run();
  if (!last) {
    await mark();
    return false;
  }
  if (last.at >= due) return false;
  await mark();

  const fromDate = bishkekDate(due - 7 * DAY_MS);
  const toDate = bishkekDate(due - DAY_MS);
  const { counts, snapshot } = await readSummary(db, fromDate, toDate);
  await db.prepare('DELETE FROM daily_counts WHERE day < ?').bind(bishkekDate(nowMs - 400 * DAY_MS)).run();
  return send(env.ADMIN_CHAT_ID, buildWeeklySummary(fromDate, toDate, counts, snapshot));
}

/** Blocked addresses in a day (Bishkek date) at which the owner hears about it; then at each doubling. */
export const FLOOD_ALERT_AT = 30;

/**
 * Cron: tells the owner in Telegram when many addresses hit the rate limits today. Each address is
 * counted once per limit window (see consumeRateLimit), so this is "how many senders were turned
 * away", not how many requests. A flood eats the free plan's daily request quota; when the quota
 * runs out, the server stops until midnight UTC and return-timer alarms do not go out.
 */
export async function maybeSendFloodAlert(env, nowMs, send) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.ADMIN_CHAT_ID) return false;
  const db = env.DB;
  await ensureCountsTable(db);
  const day = bishkekDate(nowMs);
  const row = await db.prepare("SELECT n FROM daily_counts WHERE day = ? AND key = 'rate_limited'").bind(day).first();
  const blocked = Number(row?.n ?? 0);
  if (blocked < FLOOD_ALERT_AT) return false;
  await db.prepare('CREATE TABLE IF NOT EXISTS admin_alerts (name TEXT PRIMARY KEY, day TEXT NOT NULL, level INTEGER NOT NULL)').run();
  const last = await db.prepare("SELECT day, level FROM admin_alerts WHERE name = 'flood'").first();
  const lastLevel = last && last.day === day ? Number(last.level) : 0;
  if (lastLevel && blocked < lastLevel * 2) return false;
  await db
    .prepare(
      `INSERT INTO admin_alerts (name, day, level) VALUES ('flood', ?, ?)
       ON CONFLICT(name) DO UPDATE SET day = excluded.day, level = excluded.level`
    )
    .bind(day, blocked)
    .run();
  return send(env.ADMIN_CHAT_ID, buildFloodAlert(blocked, day));
}

export function buildFloodAlert(blocked, day) {
  return [
    '🛡 <b>Много отказов по лимиту частоты</b>',
    '',
    `Сегодня (${fmt(day)}) в лимиты упёрлись ${blocked} адресов. Обычно это единицы, так что похоже на флуд или бота.`,
    '',
    'Что проверить: Cloudflare → Workers & Pages → alatoo-guard-api → Metrics, число запросов за сутки. ' +
      'Если оно близко к лимиту бесплатного плана, сервер до полуночи UTC перестанет отвечать и тревоги таймеров не уйдут: ' +
      'тогда включите платный план Workers или правило ограничения частоты на своём домене.'
  ].join('\n');
}
