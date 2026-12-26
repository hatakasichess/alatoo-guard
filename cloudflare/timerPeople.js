// The people around a running timer, besides the server:
// - watchers: contacts who tapped Start in the bot from the hiker's link. All of them get
//   the alarm, the "I am back" notice and the extended deadline.
// - the hiker: can connect the bot too, to get a reminder 30 minutes before the deadline with
//   "I am back" and "+1 hour" buttons, and a message if the alarm went out.
// Both are kept in their own tables, so old sessions (one contact in safety_sessions) keep working.

export function watcherLimit(row) {
  return row.group_size > 1 ? Math.min(15, row.group_size + 2) : 3;
}

const migrated = new WeakSet();

async function ensureColumn(db, table, column, type) {
  const hasColumn = async () => (await db.prepare(`PRAGMA table_info(${table})`).all())
    .results.some((c) => c.name === column);
  if (await hasColumn()) return;
  try {
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run();
  } catch (error) {
    // Another isolate may have migrated the table concurrently.
    if (!(await hasColumn())) throw error;
  }
}

/** Columns added to safety_sessions after launch: group size and the group's own invite code. */
export async function ensureGroupSize(db) {
  if (migrated.has(db)) return;
  await ensureColumn(db, 'safety_sessions', 'group_size', 'INTEGER');
  await ensureColumn(db, 'safety_sessions', 'group_token', 'TEXT');
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_group_token ON safety_sessions (group_token)').run();
  migrated.add(db);
}

/** "Aibek Toktosunov" -> "Aibek": all that people with the group link see before an alarm. */
export function firstName(name) {
  const first = String(name ?? '').trim().split(/\s+/)[0];
  return /^[\p{L}\p{M}’'-]+$/u.test(first) ? first : '—';
}

export const HIKER_REMIND_BEFORE_MS = 30 * 60 * 1000;
const EXTEND_MS = 60 * 60 * 1000;

const peopleMigrated = new WeakSet();

export async function ensurePeopleTables(db) {
  if (peopleMigrated.has(db)) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS session_watchers (
        session_id TEXT NOT NULL,
        chat_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        via_group INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (session_id, chat_id)
      )`
    )
    .run();
  // Joined with the group's code (a member's family): until the alarm they see only the organizer's
  // first name, the route and the deadline, not the clothes, the position or the rescue page.
  await ensureColumn(db, 'session_watchers', 'via_group', 'INTEGER NOT NULL DEFAULT 0');
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS session_hikers (
        session_id TEXT PRIMARY KEY,
        link_code TEXT NOT NULL UNIQUE,
        chat_id TEXT,
        reminded_deadline INTEGER
      )`
    )
    .run();
  peopleMigrated.add(db);
}

/** Everyone who gets the alarm, the first contact first; viaGroup: joined only with the group's code. */
export async function listWatcherEntries(db, row) {
  await ensurePeopleTables(db);
  const { results } = await db
    .prepare('SELECT chat_id, via_group FROM session_watchers WHERE session_id = ? ORDER BY created_at')
    .bind(row.id)
    .all();
  const entries = new Map();
  if (row.telegram_chat_id) entries.set(String(row.telegram_chat_id), false);
  for (const r of results ?? []) {
    const id = String(r.chat_id);
    entries.set(id, entries.has(id) ? entries.get(id) && Boolean(r.via_group) : Boolean(r.via_group));
  }
  return [...entries].map(([chatId, viaGroup]) => ({ chatId, viaGroup }));
}

/** Chat ids that get the alarm: the first contact (kept in safety_sessions) and the others. */
export async function listWatchers(db, row) {
  return (await listWatcherEntries(db, row)).map((e) => e.chatId);
}

/** 'added' | 'already' | 'full' */
export async function addWatcher(db, row, chatId, nowMs, viaGroup = false) {
  await ensurePeopleTables(db);
  // Count inside the insert so simultaneous joins cannot exceed the cap.
  const result = await db.prepare(
    `INSERT OR IGNORE INTO session_watchers (session_id, chat_id, created_at, via_group)
     SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM (
       SELECT chat_id FROM session_watchers WHERE session_id = ?
       UNION SELECT telegram_chat_id FROM safety_sessions WHERE id = ? AND telegram_chat_id IS NOT NULL
     )) < ?`
  ).bind(row.id, String(chatId), nowMs, viaGroup ? 1 : 0, row.id, row.id, watcherLimit(row)).run();
  if (!result.meta.changes) {
    const already = (await listWatchers(db, row)).includes(String(chatId));
    // A group member's relative who later gets the organizer's own link sees everything.
    if (already && !viaGroup) {
      await db.prepare('UPDATE session_watchers SET via_group = 0 WHERE session_id = ? AND chat_id = ?').bind(row.id, String(chatId)).run();
    }
    return already ? 'already' : 'full';
  }
  // safety_sessions.telegram_chat_id is the organizer's own contact: never someone from the group link.
  if (!row.telegram_chat_id && !viaGroup) {
    await db.prepare('UPDATE safety_sessions SET telegram_chat_id = ? WHERE id = ? AND telegram_chat_id IS NULL').bind(String(chatId), row.id).run();
  }
  return 'added';
}

/** Sessions a chat watches (for the bot's status screen). */
export function watchedSessionsWhere() {
  return '(telegram_chat_id = ? OR id IN (SELECT session_id FROM session_watchers WHERE chat_id = ?))';
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The code in the hiker's own bot link (`/start hk_<code>_<lang>`); the same code on every call. */
export async function hikerLinkCode(db, sessionId) {
  await ensurePeopleTables(db);
  const existing = await db.prepare('SELECT link_code FROM session_hikers WHERE session_id = ?').bind(sessionId).first();
  if (existing) return existing.link_code;
  const code = randomCode();
  await db.prepare('INSERT INTO session_hikers (session_id, link_code) VALUES (?, ?)').bind(sessionId, code).run();
  return code;
}

export async function getHiker(db, sessionId) {
  await ensurePeopleTables(db);
  return db.prepare('SELECT * FROM session_hikers WHERE session_id = ?').bind(sessionId).first();
}

export async function findHikerByCode(db, code) {
  await ensurePeopleTables(db);
  return db.prepare('SELECT * FROM session_hikers WHERE link_code = ?').bind(code).first();
}

export async function linkHiker(db, code, chatId) {
  await db.prepare('UPDATE session_hikers SET chat_id = ? WHERE link_code = ?').bind(String(chatId), code).run();
}

export function parseHikerStart(text) {
  const m = /^\/start hk_([0-9a-f]{24})(?:_(ky|ru|en))?$/.exec(String(text ?? '').trim());
  return m ? { code: m[1], lang: m[2] ?? null } : null;
}

/** New deadline for "+1 hour": an hour from now or from the old deadline, whichever is later. */
export function extendedDeadline(deadlineAt, nowMs) {
  return Math.max(Number(deadlineAt), nowMs) + EXTEND_MS;
}

const hhmm = (ms) =>
  new Date(ms + 6 * 3600 * 1000).toISOString().slice(11, 16);

/** 1 минута, 2 минуты, 5 минут, 11 минут, 21 минута */
function ruMinutes(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 14) return 'минут';
  return n % 10 === 1 ? 'минута' : n % 10 >= 2 && n % 10 <= 4 ? 'минуты' : 'минут';
}

/** A reminder sent on time says 30 (the cron runs every 2 minutes); one delayed by an outage says what is left. */
function minutesLeft(deadlineAt, nowMs) {
  const left = Math.max(1, Math.floor((Number(deadlineAt) - nowMs) / 60_000));
  return left >= 28 ? 30 : left;
}

export const HIKER_I18N = {
  ky: {
    btnBack: '✅ Мен кайттым',
    btnExtend: '⏱ +1 саат',
    linked: (route, deadline) =>
      `✅ <b>Туташты.</b> «${route}» таймери: мөөнөт ${hhmm(deadline)}. Мөөнөткө 30 мүнөт калганда эскертем, ошондо ушул жерден белги берсеңиз же убакытты узартсаңыз болот.`,
    reminder: (deadline, minutes) =>
      `⏰ <b>Мөөнөткө ${minutes} мүнөт калды.</b> ${hhmm(deadline)} чейин белги бербесеңиз, жакындарыңызга тревога кетет.`,
    overdueSent: '🚨 <b>Мөөнөт өттү, жакындарыңызга тревога жөнөтүлдү.</b> Баары жакшы болсо, «Мен кайттым» баскычын басыңыз: аларга кабар барат.',
    overdueNobody: '🚨 <b>Мөөнөт өттү, бирок тревоганы алчу эч ким жок</b>: жакыныңыз ботту туташтырган эмес. Жардам керек болсо, 112ге чалыңыз.',
    doneBack: '✅ Белгиленди: сиз кайттыңыз. Жакындарыңызга кабар жөнөтүлдү.',
    doneExtend: (deadline) => `⏱ Мөөнөт ${hhmm(deadline)} чейин узартылды. Жакындарыңызга кабар жөнөтүлдү.`,
    notActive: 'Бул таймер мындан ары иштебейт.',
    watchFull: (n) => `Бул таймерге ${n} адам туташып калган, бул эң көп саны. Туристтен башка шилтеме сураңыз.`,
    notFound: 'Шилтеме эскирип калган же таймер бүткөн.'
  },
  ru: {
    btnBack: '✅ Я вернулся',
    btnExtend: '⏱ +1 час',
    linked: (route, deadline) =>
      `✅ <b>Подключено.</b> Таймер «${route}», срок ${hhmm(deadline)}. За 30 минут до срока я напомню, и отсюда можно будет отметиться или продлить время.`,
    reminder: (deadline, minutes) =>
      `⏰ <b>До срока ${minutes} ${ruMinutes(minutes)}.</b> Если не отметитесь до ${hhmm(deadline)}, близким уйдёт тревога.`,
    overdueSent: '🚨 <b>Срок прошёл, близким отправлена тревога.</b> Если всё хорошо, нажмите «Я вернулся»: им придёт отбой.',
    overdueNobody: '🚨 <b>Срок прошёл, но тревогу получить некому</b>: близкий не подключил бота. Если нужна помощь, звоните 112.',
    doneBack: '✅ Отмечено: вы вернулись. Близким отправлено сообщение.',
    doneExtend: (deadline) => `⏱ Срок продлён до ${hhmm(deadline)}. Близким отправлено сообщение.`,
    notActive: 'Этот таймер уже не активен.',
    watchFull: (n) => `К этому таймеру уже подключены ${n} ${n < 5 ? 'человека' : 'человек'}, больше нельзя. Попросите у туриста другую ссылку.`,
    notFound: 'Ссылка устарела или таймер уже закончился.'
  },
  en: {
    btnBack: '✅ I am back',
    btnExtend: '⏱ +1 hour',
    linked: (route, deadline) =>
      `✅ <b>Connected.</b> Timer "${route}", deadline ${hhmm(deadline)}. I will remind you 30 minutes before, and you can check in or extend from here.`,
    reminder: (deadline, minutes) =>
      `⏰ <b>${minutes} ${minutes === 1 ? 'minute' : 'minutes'} to your deadline.</b> If you do not check in by ${hhmm(deadline)}, your contacts get an alarm.`,
    overdueSent: '🚨 <b>Your deadline passed and your contacts got an alarm.</b> If you are fine, tap "I am back" and they will be told.',
    overdueNobody: '🚨 <b>Your deadline passed, but nobody can receive the alarm</b>: your contact has not connected the bot. If you need help, call 112.',
    doneBack: '✅ Done: you are back. Your contacts have been told.',
    doneExtend: (deadline) => `⏱ Deadline extended to ${hhmm(deadline)}. Your contacts have been told.`,
    notActive: 'This timer is no longer running.',
    watchFull: (n) => `${n} people are already connected to this timer, which is the limit. Ask the hiker for another link.`,
    notFound: 'The link is out of date or the timer has ended.'
  }
};

export function hikerKeyboard(lang, code, withExtend = true) {
  const t = HIKER_I18N[lang] ?? HIKER_I18N.ru;
  const row = [{ text: t.btnBack, callback_data: `hk_in:${code}` }];
  if (withExtend) row.push({ text: t.btnExtend, callback_data: `hk_ext:${code}` });
  return { inline_keyboard: [row] };
}

/**
 * Cron: reminds each connected hiker once per deadline, 30 minutes before it. Extending the
 * deadline makes a new reminder due. If Telegram fails, the next runs try again until the deadline.
 * `send(chatId, html, markup)` resolves to { ok, blocked }.
 */
export async function sendHikerReminders(env, nowMs, send) {
  await ensurePeopleTables(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT h.session_id, h.link_code, h.chat_id, s.deadline_at, s.lang
     FROM session_hikers h JOIN safety_sessions s ON s.id = h.session_id
     WHERE h.chat_id IS NOT NULL AND s.status = 'active'
       AND s.deadline_at > ? AND s.deadline_at <= ?
       AND (h.reminded_deadline IS NULL OR h.reminded_deadline != s.deadline_at)
     LIMIT 50`
  )
    .bind(nowMs, nowMs + HIKER_REMIND_BEFORE_MS)
    .all();
  let sent = 0;
  for (const r of results ?? []) {
    // Claimed before sending, so two overlapping cron runs do not both send it.
    const claim = await env.DB.prepare(
      `UPDATE session_hikers SET reminded_deadline = ?
       WHERE session_id = ? AND (reminded_deadline IS NULL OR reminded_deadline != ?)`
    )
      .bind(r.deadline_at, r.session_id, r.deadline_at)
      .run();
    if (!claim.meta?.changes) continue;
    const lang = HIKER_I18N[r.lang] ? r.lang : 'ru';
    const res = await send(
      r.chat_id,
      HIKER_I18N[lang].reminder(Number(r.deadline_at), minutesLeft(r.deadline_at, nowMs)),
      hikerKeyboard(lang, r.link_code)
    );
    if (res.ok) sent++;
    else if (!res.blocked) {
      await env.DB.prepare('UPDATE session_hikers SET reminded_deadline = NULL WHERE session_id = ? AND reminded_deadline = ?')
        .bind(r.session_id, r.deadline_at)
        .run();
    }
  }
  return sent;
}

/**
 * Sent when the hiker named a Telegram contact by @username or chat id. The contact is not
 * linked until they tap the button: otherwise anyone could make the bot send timer messages and
 * alarms to any of its users.
 */
export const CONSENT_I18N = {
  ky: {
    invite: (hiker, route, deadline) =>
      [
        '🤝 <b>Сизди коопсуздук байланышы катары көрсөтүштү</b>',
        `${hiker} жөө жүрүшкө чыгат: «${route}», ${deadline} чейин кайтат. Эгер ${hiker} убагында белги бербесе, тревога ушул жерге келет.`,
        '',
        'Макул болсоңуз, баскычты басыңыз. Бул адамды тааныбасаңыз, эч нерсе кылбаңыз: макулдугуңузсуз бот бул жүрүш боюнча башка эч нерсе жибербейт.'
      ].join('\n'),
    btnAccept: '✅ Ооба, мен байланышмын'
  },
  ru: {
    invite: (hiker, route, deadline) =>
      [
        '🤝 <b>Вас указали контактом безопасности</b>',
        `${hiker} собирается в поход: «${route}», вернуться до ${deadline}. Если ${hiker} не отметится вовремя, тревогу пришлют сюда.`,
        '',
        'Если вы согласны, нажмите кнопку. Если вы не знаете этого человека, ничего не делайте: без вашего согласия бот больше ничего по этому походу не пришлёт.'
      ].join('\n'),
    btnAccept: '✅ Да, я контакт'
  },
  en: {
    invite: (hiker, route, deadline) =>
      [
        '🤝 <b>You were named as a safety contact</b>',
        `${hiker} is going on a hike: "${route}", back by ${deadline}. If ${hiker} does not check in on time, the alarm will come here.`,
        '',
        'If you agree, tap the button. If you do not know this person, do nothing: without your consent the bot sends nothing more about this hike.'
      ].join('\n'),
    btnAccept: '✅ Yes, I am the contact'
  }
};
