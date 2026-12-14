// Health check: the cron records each run, and GET /api/health says whether the timer check is
// running on schedule, the database answers and the Telegram webhook works. A GitHub workflow
// calls it every 15 minutes and fails (which emails the repo owner) when anything is wrong.

/** A cron run older than this means overdue timers are not being checked. */
export const CRON_STALE_MS = 10 * 60 * 1000;
/** A Telegram delivery error newer than this means the bot is not getting messages. */
export const WEBHOOK_ERROR_RECENT_MS = 30 * 60 * 1000;

export async function ensureHeartbeatTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS worker_heartbeat (
        name TEXT PRIMARY KEY,
        at INTEGER NOT NULL,
        ok INTEGER NOT NULL,
        error TEXT
      )`
    )
    .run();
}

/** Records one cron run; never throws (a failing heartbeat must not stop the timer check). */
export async function recordHeartbeat(db, name, nowMs, error = null) {
  try {
    await ensureHeartbeatTable(db);
    await db
      .prepare(
        `INSERT INTO worker_heartbeat (name, at, ok, error) VALUES (?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET at = excluded.at, ok = excluded.ok, error = excluded.error`
      )
      .bind(name, nowMs, error ? 0 : 1, error ? String(error).slice(0, 300) : null)
      .run();
  } catch {
    // ignored
  }
}

/**
 * Pure verdict from what was read. `webhook` is Telegram's getWebhookInfo result, or null when
 * no bot is configured.
 */
export function assessHealth({ nowMs, cron, dbOk, botConfigured, webhook }) {
  const problems = [];
  if (!dbOk) problems.push('database_unavailable');
  if (!cron) problems.push('cron_never_ran');
  else {
    if (nowMs - cron.at > CRON_STALE_MS) problems.push('cron_stale');
    if (!cron.ok) problems.push('cron_failed');
  }
  if (botConfigured) {
    if (!webhook) problems.push('telegram_unreachable');
    else {
      if (!webhook.url) problems.push('telegram_webhook_missing');
      const lastErrorMs = webhook.last_error_date ? webhook.last_error_date * 1000 : null;
      if (lastErrorMs && nowMs - lastErrorMs < WEBHOOK_ERROR_RECENT_MS) problems.push('telegram_webhook_errors');
    }
  }
  return {
    ok: problems.length === 0,
    problems,
    cron: cron
      ? { lastRunAgeSec: Math.round((nowMs - cron.at) / 1000), lastRunOk: Boolean(cron.ok), error: cron.error ?? null }
      : null,
    database: dbOk,
    telegram: botConfigured
      ? {
          webhookSet: Boolean(webhook?.url),
          pendingUpdates: webhook?.pending_update_count ?? null,
          lastError: webhook?.last_error_message ?? null,
          lastErrorAgeSec: webhook?.last_error_date ? Math.round(nowMs / 1000 - webhook.last_error_date) : null
        }
      : null
  };
}

export async function readHealth(env, nowMs, getWebhookInfo) {
  let dbOk = false;
  let cron = null;
  try {
    await ensureHeartbeatTable(env.DB);
    cron = await env.DB.prepare("SELECT at, ok, error FROM worker_heartbeat WHERE name = 'cron'").first();
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const botConfigured = Boolean(env.TELEGRAM_BOT_TOKEN);
  let webhook = null;
  if (botConfigured) {
    try {
      const info = await getWebhookInfo();
      webhook = info?.ok ? info.result : null;
    } catch {
      webhook = null;
    }
  }
  return assessHealth({ nowMs, cron, dbOk, botConfigured, webhook });
}
