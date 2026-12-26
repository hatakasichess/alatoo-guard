// After the alarm: a contact taps "I am on it" so the others know someone is handling it. Until
// someone does, the alarm is repeated every 30 minutes, at most 3 times (people asleep, sound off).
// Only chats that actually received the alarm (rescue_alerts, status 'sent') get repeats and can
// press the button.
//
// A session can raise more than one alarm: the hiker extends the deadline after the first one and is
// late again. safety_sessions.alert_sent_at is when the current alarm fired. Everything recorded
// before it (rescue_alerts, the follow-up row) belongs to an earlier alarm and must not affect this one.

export const REPEAT_EVERY_MS = 30 * 60 * 1000;
export const MAX_REPEATS = 3;

const hhmm = (ms) => new Date(Number(ms) + 6 * 3600 * 1000).toISOString().slice(11, 16);

export const FOLLOWUP_I18N = {
  ky: {
    btnAck: '🙋 Мен кабардармын, аракет кылып жатам',
    repeat: (hiker, deadline, n) =>
      `🔁 <b>Тревога дагы эле активдүү (кайталоо ${n}/${MAX_REPEATS})</b>\n${hiker} саат ${hhmm(deadline)} чейин белги берген жок. Жакындардын эч бири азырынча «Мен кабардармын» баскычын баскан жок.`,
    ackThanks: 'Рахмат. Башка жакындарга сиз аракет кылып жатканыңызды билдирдик. Тревога мындан ары кайталанбайт.',
    ackOthers: (who, hiker) => `🙋 <b>${who}</b> тревогадан (${hiker}) кабардар жана аракет кылып жатат.`,
    ackAlready: (who) => `Буга чейин кабардар: ${who}.`,
    ackNotNeeded: 'Тревога азыр активдүү эмес.',
    someone: 'Жакындардын бири'
  },
  ru: {
    btnAck: '🙋 Я в курсе, занимаюсь',
    repeat: (hiker, deadline, n) =>
      `🔁 <b>Тревога всё ещё активна (повтор ${n} из ${MAX_REPEATS})</b>\n${hiker} не отметился к ${hhmm(deadline)}. Никто из близких пока не нажал «Я в курсе».`,
    ackThanks: 'Спасибо. Остальные близкие узнают, что вы занимаетесь. Повторов тревоги больше не будет.',
    ackOthers: (who, hiker) => `🙋 <b>${who}</b> в курсе тревоги (${hiker}) и занимается.`,
    ackAlready: (who) => `Уже в курсе: ${who}.`,
    ackNotNeeded: 'Тревога сейчас не активна.',
    someone: 'Один из близких'
  },
  en: {
    btnAck: '🙋 I am on it',
    repeat: (hiker, deadline, n) =>
      `🔁 <b>The alarm is still active (repeat ${n} of ${MAX_REPEATS})</b>\n${hiker} did not check in by ${hhmm(deadline)}. None of the contacts has tapped "I am on it" yet.`,
    ackThanks: 'Thank you. The other contacts will know you are handling it. The alarm will not be repeated.',
    ackOthers: (who, hiker) => `🙋 <b>${who}</b> knows about the alarm (${hiker}) and is handling it.`,
    ackAlready: (who) => `Already on it: ${who}.`,
    ackNotNeeded: 'The alarm is not active now.',
    someone: 'One of the contacts'
  }
};

export const followupLang = (lang) => (FOLLOWUP_I18N[lang] ? lang : 'ru');

export function ackButton(lang, rescueToken) {
  return { text: FOLLOWUP_I18N[followupLang(lang)].btnAck, callback_data: `ack:${rescueToken}` };
}

export async function ensureFollowupTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS alarm_followups (
        session_id TEXT PRIMARY KEY,
        repeats INTEGER NOT NULL DEFAULT 0,
        last_sent_at INTEGER NOT NULL,
        acked_by TEXT,
        acked_name TEXT,
        acked_at INTEGER
      )`
    )
    .run();
}

/**
 * Called when the alarm has reached at least one chat. Does nothing if the current alarm already has
 * its follow-up (a late delivery to one more chat keeps the answer and the repeat count); a row left
 * by an earlier alarm starts over.
 */
export async function startFollowup(db, sessionId, nowMs) {
  await ensureFollowupTable(db);
  await db
    .prepare(
      `INSERT INTO alarm_followups (session_id, repeats, last_sent_at) VALUES (?, 0, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         repeats = 0, last_sent_at = excluded.last_sent_at, acked_by = NULL, acked_name = NULL, acked_at = NULL
       WHERE alarm_followups.last_sent_at <
         (SELECT COALESCE(s.alert_sent_at, 0) FROM safety_sessions s WHERE s.id = alarm_followups.session_id)`
    )
    .bind(sessionId, nowMs)
    .run();
}

/** Chats that received the session's current alarm. */
export async function alarmRecipients(db, sessionId) {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT a.recipient FROM rescue_alerts a JOIN safety_sessions s ON s.id = a.session_id
       WHERE a.session_id = ? AND a.channel = 'telegram' AND a.status = 'sent'
         AND a.created_at >= COALESCE(s.alert_sent_at, 0)`
    )
    .bind(sessionId)
    .all();
  return (results ?? []).map((r) => String(r.recipient));
}

/**
 * "I am on it". Returns what to tell the presser and whom else to notify:
 * { result: 'acked' | 'already' | 'not_active' | 'not_recipient', ackedName?, others?, session? }
 */
export async function acknowledgeAlarm(db, rescueToken, chatId, name, nowMs) {
  await ensureFollowupTable(db);
  const session = await db
    .prepare('SELECT id, hiker_name, status, lang FROM safety_sessions WHERE rescue_token = ?')
    .bind(rescueToken)
    .first();
  if (!session) return { result: 'not_active' };
  const recipients = await alarmRecipients(db, session.id);
  if (!recipients.includes(String(chatId))) return { result: 'not_recipient' };
  if (session.status !== 'overdue') return { result: 'not_active' };
  // The tap can come before the cron run that sent the alarm has recorded its follow-up.
  await startFollowup(db, session.id, nowMs);
  const res = await db
    .prepare(
      `UPDATE alarm_followups SET acked_by = ?, acked_name = ?, acked_at = ?
       WHERE session_id = ? AND acked_by IS NULL`
    )
    .bind(String(chatId), name, nowMs, session.id)
    .run();
  if (!res.meta?.changes) {
    const row = await db.prepare('SELECT acked_name FROM alarm_followups WHERE session_id = ?').bind(session.id).first();
    return { result: 'already', ackedName: row?.acked_name ?? null, session };
  }
  return { result: 'acked', session, others: recipients.filter((r) => r !== String(chatId)) };
}

/** Cron: repeats unanswered alarms. `send(chatId, html, session)` sends one message. */
export async function sendAlarmRepeats(db, nowMs, send) {
  await ensureFollowupTable(db);
  const { results } = await db
    .prepare(
      `SELECT s.*, f.repeats FROM alarm_followups f JOIN safety_sessions s ON s.id = f.session_id
       WHERE f.acked_by IS NULL AND f.repeats < ? AND f.last_sent_at <= ? AND s.status = 'overdue'
         AND f.last_sent_at >= COALESCE(s.alert_sent_at, 0)
       LIMIT 25`
    )
    .bind(MAX_REPEATS, nowMs - REPEAT_EVERY_MS)
    .all();
  let sent = 0;
  for (const row of results ?? []) {
    const n = Number(row.repeats) + 1;
    await db
      .prepare('UPDATE alarm_followups SET repeats = ?, last_sent_at = ? WHERE session_id = ?')
      .bind(n, nowMs, row.id)
      .run();
    for (const chatId of await alarmRecipients(db, row.id)) {
      if (await send(chatId, n, row)) sent++;
    }
  }
  return sent;
}
