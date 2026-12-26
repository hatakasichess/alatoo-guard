// "I am back" and "hike cancelled" messages that Telegram did not take. A contact who got the alarm
// and never gets the all-clear keeps looking for someone who is home, so the cron sends the message
// again until it is delivered. Only failures are stored: one row per chat, removed on delivery.

/** After this long the contact has found out some other way. */
export const END_NOTICE_RETRY_WINDOW_MS = 6 * 3600 * 1000;
/** The cron runs every 2 minutes. A notice tried less than this ago may still be on its way in another run. */
const RETRY_EVERY_MS = 60 * 1000;

const migrated = new WeakSet();

export async function ensureEndNoticesTable(db) {
  if (migrated.has(db)) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS end_notices (
        session_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        status TEXT NOT NULL,
        via_group INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        last_try_at INTEGER NOT NULL,
        PRIMARY KEY (session_id, chat_id)
      )`
    )
    .run();
  migrated.add(db);
}

/** Sends one notice now and keeps it for the cron if Telegram fails. `send()` resolves to { ok, blocked }. */
export async function sendOrQueueEndNotice(db, { sessionId, chatId, status, viaGroup }, nowMs, send) {
  const res = await send();
  if (res.ok || res.blocked) return;
  await ensureEndNoticesTable(db);
  await db
    .prepare(
      `INSERT INTO end_notices (session_id, chat_id, status, via_group, created_at, last_try_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id, chat_id) DO UPDATE SET
         status = excluded.status, via_group = excluded.via_group,
         created_at = excluded.created_at, last_try_at = excluded.last_try_at`
    )
    .bind(sessionId, chatId, status, viaGroup ? 1 : 0, nowMs, nowMs)
    .run();
}

/**
 * Cron: tries the stored notices again. One that is too old, or whose session is gone or no longer in
 * that state (the hiker started the timer again), is dropped. `send(row, notice)` resolves to { ok, blocked }.
 */
export async function retryEndNotices(db, nowMs, send) {
  await ensureEndNoticesTable(db);
  await db
    .prepare(
      `DELETE FROM end_notices WHERE created_at <= ? OR NOT EXISTS (
         SELECT 1 FROM safety_sessions s WHERE s.id = end_notices.session_id AND s.status = end_notices.status
       )`
    )
    .bind(nowMs - END_NOTICE_RETRY_WINDOW_MS)
    .run();
  const { results } = await db
    .prepare(
      `SELECT s.*, n.chat_id AS notice_chat_id, n.via_group AS notice_via_group
       FROM end_notices n JOIN safety_sessions s ON s.id = n.session_id
       WHERE n.last_try_at <= ? ORDER BY n.last_try_at LIMIT 50`
    )
    .bind(nowMs - RETRY_EVERY_MS)
    .all();
  let sent = 0;
  for (const row of results ?? []) {
    const chatId = String(row.notice_chat_id);
    // Claimed before sending, so two overlapping cron runs do not both send it.
    const claim = await db
      .prepare('UPDATE end_notices SET last_try_at = ? WHERE session_id = ? AND chat_id = ? AND last_try_at <= ?')
      .bind(nowMs, row.id, chatId, nowMs - RETRY_EVERY_MS)
      .run();
    if (!claim.meta?.changes) continue;
    const res = await send(row, { chatId, viaGroup: Boolean(row.notice_via_group), status: row.status });
    if (!res.ok && !res.blocked) continue;
    if (res.ok) sent++;
    await db.prepare('DELETE FROM end_notices WHERE session_id = ? AND chat_id = ?').bind(row.id, chatId).run();
  }
  return sent;
}
