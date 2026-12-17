// Guide checks of routes. A guide who walked a route sends what they found (the route matches the
// trail or not, a note, and optionally the GPS track they recorded). The owner approves or rejects
// it from Telegram, like community points. Approved checks are public: the app shows "Checked by a
// guide: name, organisation, date" on the route. The guide's contact is only for the moderator and
// is erased as soon as the check is decided.

import { sendTrackPicture } from './trackImage.js';

const DAY_MS = 24 * 3600 * 1000;
const MAX_TRACK_POINTS = 1500;
const VERDICTS = ['matches', 'differs'];

export async function ensureRouteChecksTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS route_checks (
        id TEXT PRIMARY KEY,
        route_id TEXT NOT NULL,
        route_name TEXT NOT NULL DEFAULT '',
        guide_name TEXT NOT NULL,
        guide_org TEXT NOT NULL DEFAULT '',
        guide_contact TEXT,
        walked_on TEXT NOT NULL,
        verdict TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        track_json TEXT,
        track_km REAL,
        near_share REAL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        decided_at INTEGER
      )`
    )
    .run();
}

export const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Track as [[lon, lat, alt|null], ...] inside Kyrgyzstan, thinned to at most MAX_TRACK_POINTS. */
export function parseTrack(raw) {
  if (!Array.isArray(raw)) return null;
  const pts = [];
  for (const p of raw) {
    if (!Array.isArray(p)) continue;
    const lon = Number(p[0]);
    const lat = Number(p[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 39 || lat > 44 || lon < 69 || lon > 81) continue;
    const alt = Number.isFinite(Number(p[2])) && p[2] !== null ? Math.round(Number(p[2])) : null;
    pts.push([Number(lon.toFixed(5)), Number(lat.toFixed(5)), alt]);
  }
  if (pts.length < 2) return null;
  if (pts.length <= MAX_TRACK_POINTS) return pts;
  const step = (pts.length - 1) / (MAX_TRACK_POINTS - 1);
  return Array.from({ length: MAX_TRACK_POINTS }, (_, i) => pts[Math.round(i * step)]);
}

/** Validates a submitted check; returns null when a required field is missing or wrong. */
export function parseRouteCheck(body, nowMs) {
  const routeId = clean(body?.routeId, 80);
  const guideName = clean(body?.guideName, 80);
  const guideContact = clean(body?.guideContact, 120);
  const verdict = VERDICTS.includes(body?.verdict) ? body.verdict : null;
  const walkedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.walkedOn ?? '')) ? body.walkedOn : null;
  const walkedMs = walkedOn ? Date.parse(`${walkedOn}T00:00:00Z`) : NaN;
  if (!routeId || guideName.length < 2 || guideContact.length < 3 || !verdict || !walkedOn) return null;
  // A walk from the last two years, not in the future (one day of slack for time zones).
  if (!Number.isFinite(walkedMs) || walkedMs > nowMs + DAY_MS || walkedMs < nowMs - 730 * DAY_MS) return null;
  if (body?.consent !== true) return null;
  const track = parseTrack(body?.track);
  const num = (v, lo, hi) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : null);
  return {
    routeId,
    routeName: clean(body?.routeName, 160),
    guideName,
    guideOrg: clean(body?.guideOrg, 120),
    guideContact,
    walkedOn,
    verdict,
    note: clean(body?.note, 600),
    track,
    trackKm: track ? num(body?.trackKm, 0, 500) : null,
    nearShare: track ? num(body?.nearShare, 0, 1) : null
  };
}

const escapeXml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

/**
 * The guide's track as GPX. `meta` goes into <metadata><extensions> so that
 * scripts/apply-guide-track.mjs can put the track into the route without retyping anything.
 */
export function buildGpx(name, track, meta = null) {
  const pts = track
    .map(([lon, lat, alt]) => `<trkpt lat="${lat}" lon="${lon}">${alt === null ? '' : `<ele>${alt}</ele>`}</trkpt>`)
    .join('');
  const attrs = meta
    ? Object.entries(meta)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => ` ${k}="${escapeXml(String(v).replace(/\s+/g, ' '))}"`)
        .join('')
    : '';
  const metadata = meta
    ? `<metadata><name>${escapeXml(name)}</name><extensions><ag:check${attrs}/></extensions></metadata>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="AlaToo Guard" xmlns="http://www.topografix.com/GPX/1/1" xmlns:ag="https://alatoo-guard.pages.dev/gpx/1">${metadata}<trk><name>${escapeXml(name)}</name><trkseg>${pts}</trkseg></trk></gpx>\n`;
}

export async function sendTelegramDocument(botToken, chatId, fileName, text, caption) {
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption.slice(0, 1000));
    form.append('document', new Blob([text], { type: 'application/gpx+xml' }), fileName);
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, { method: 'POST', body: form });
    return Boolean((await res.json())?.ok);
  } catch {
    return false;
  }
}

function checkLines(c, escapeHtml, header) {
  const verdictText =
    c.verdict === 'matches' ? '✅ Трек в приложении совпадает с тропой' : '⚠️ Трек в приложении отличается от тропы';
  const lines = [
    header,
    `🏔 <b>Маршрут:</b> ${escapeHtml(c.routeName || c.routeId)} <code>${escapeHtml(c.routeId)}</code>`,
    `👤 <b>Гид:</b> ${escapeHtml(c.guideName)}${c.guideOrg ? `, ${escapeHtml(c.guideOrg)}` : ''}`
  ];
  if (c.guideContact) lines.push(`📞 <b>Контакт (не публикуется):</b> ${escapeHtml(c.guideContact)}`);
  lines.push(`📅 <b>Прошёл:</b> ${escapeHtml(c.walkedOn)}`, verdictText);
  if (c.note) lines.push(`📝 ${escapeHtml(c.note)}`);
  if (c.track) {
    const share = c.nearShare === null ? '' : `, ${Math.round(c.nearShare * 100)}% точек в 150 м от линии маршрута`;
    lines.push(`🛰 <b>GPS-трек:</b> ${c.track.length} точек${c.trackKm === null ? '' : `, ${c.trackKm.toFixed(1)} км`}${share}`);
  } else {
    lines.push('🛰 GPS-трека нет');
  }
  return lines;
}

/** POST /api/route-checks */
export async function handleCreateRouteCheck(request, env, ctx, deps) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const now = Date.now();
  const check = parseRouteCheck(body, now);
  if (!check) return deps.jsonResponse(request, { ok: false, error: 'Invalid route check' }, 400);

  const ipHash = await deps.getClientIpHash(request, 'alatoo-routecheck-v1');
  const rl = await deps.consumeRateLimit(env.DB, `routecheck:${ipHash}`, 5, 3600 * 1000, now);
  if (!rl.allowed) {
    return deps.jsonResponse(request, { ok: false, error: 'Rate limit exceeded' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  }

  await ensureRouteChecksTable(env.DB);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO route_checks (id, route_id, route_name, guide_name, guide_org, guide_contact, walked_on, verdict, note,
       track_json, track_km, near_share, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  )
    .bind(
      id,
      check.routeId,
      check.routeName,
      check.guideName,
      check.guideOrg,
      check.guideContact,
      check.walkedOn,
      check.verdict,
      check.note,
      check.track ? JSON.stringify(check.track) : null,
      check.trackKm,
      check.nearShare,
      now
    )
    .run();
  await deps.bumpCount(env.DB, 'route_check_submitted', now);

  if (env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
    const lines = checkLines(check, deps.escapeHtml, '🧭 <b>ПРОВЕРКА МАРШРУТА ГИДОМ</b>');
    lines.push('', 'Перед публикацией свяжитесь с гидом и убедитесь, что это он.');
    const markup = {
      inline_keyboard: [
        [
          { text: '✅ Опубликовать', callback_data: `rc_approve:${id}` },
          { text: '❌ Отклонить', callback_data: `rc_reject:${id}` }
        ]
      ]
    };
    ctx.waitUntil(
      (async () => {
        await deps.sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, env.ADMIN_CHAT_ID, lines.join('\n'), markup);
        if (check.track) {
          await sendTelegramDocument(
            env.TELEGRAM_BOT_TOKEN,
            env.ADMIN_CHAT_ID,
            `${check.routeId}-${check.walkedOn}.gpx`,
            buildGpx(`${check.routeName || check.routeId} — ${check.guideName}, ${check.walkedOn}`, check.track, {
              id,
              route: check.routeId,
              guide: check.guideName,
              org: check.guideOrg,
              walkedOn: check.walkedOn,
              verdict: check.verdict
            }),
            `GPS-трек гида: ${check.guideName}, ${check.walkedOn}`
          );
          // Last: drawing takes the most CPU, and the card and the GPX are already sent.
          await sendTrackPicture(env, check.track, `Трек гида на маршруте «${check.routeName || check.routeId}»: ${check.guideName}, ${check.walkedOn}`);
        }
      })()
    );
  }
  return deps.jsonResponse(request, { ok: true, id, status: 'pending' });
}

/** GET /api/route-checks: approved checks only, without contacts or tracks. */
export async function handleGetRouteChecks(request, env, deps) {
  await ensureRouteChecksTable(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT id, route_id, guide_name, guide_org, walked_on, verdict, note FROM route_checks
     WHERE status = 'approved' ORDER BY walked_on DESC LIMIT 500`
  ).all();
  const checks = (results ?? []).map((r) => ({
    id: r.id,
    routeId: r.route_id,
    guideName: r.guide_name,
    guideOrg: r.guide_org,
    walkedOn: r.walked_on,
    verdict: r.verdict,
    note: r.note
  }));
  return deps.jsonResponse(request, { ok: true, checks }, 200, { 'Cache-Control': 'public, max-age=300' });
}

/** Telegram buttons rc_approve:<id> / rc_reject:<id>, admin only. */
export async function handleRouteCheckDecision(env, ctx, cb, deps) {
  const data = String(cb.data ?? '');
  const isAdmin =
    Boolean(env.ADMIN_CHAT_ID) && (await deps.timingSafeEqualStr(String(cb.from?.id ?? ''), String(env.ADMIN_CHAT_ID)));
  if (!isAdmin) {
    ctx.waitUntil(deps.answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Только администратор может модерировать'));
    return;
  }
  const sep = data.indexOf(':');
  const action = data.slice(0, sep);
  const id = data.slice(sep + 1);
  await ensureRouteChecksTable(env.DB);
  const row = id ? await env.DB.prepare('SELECT * FROM route_checks WHERE id = ?').bind(id).first() : null;
  if (!row) {
    ctx.waitUntil(deps.answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Заявка не найдена'));
    return;
  }
  const status = action === 'rc_approve' ? 'approved' : 'rejected';
  // The contact was only needed to reach the guide before deciding.
  await env.DB.prepare('UPDATE route_checks SET status = ?, decided_at = ?, guide_contact = NULL WHERE id = ?')
    .bind(status, Date.now(), id)
    .run();
  const check = {
    routeId: row.route_id,
    routeName: row.route_name,
    guideName: row.guide_name,
    guideOrg: row.guide_org,
    guideContact: '',
    walkedOn: row.walked_on,
    verdict: row.verdict,
    note: row.note,
    track: row.track_json ? JSON.parse(row.track_json) : null,
    trackKm: row.track_km,
    nearShare: row.near_share
  };
  const header = status === 'approved' ? '✅ <b>ПРОВЕРКА ОПУБЛИКОВАНА</b>' : '❌ <b>ПРОВЕРКА ОТКЛОНЕНА</b>';
  const lines = checkLines(check, deps.escapeHtml, header);
  if (status === 'approved' && check.track) {
    lines.push(
      '',
      env.GUIDE_TRACKS_TOKEN
        ? 'GitHub в течение нескольких часов откроет PR, который заменит линию маршрута треком гида.'
        : 'Чтобы заменить линию маршрута треком гида: node scripts/apply-guide-track.mjs <файл>.gpx'
    );
  }
  const tasks = [
    deps.answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, status === 'approved' ? 'Опубликовано' : 'Отклонено')
  ];
  if (cb.message?.chat?.id && cb.message?.message_id) {
    tasks.push(
      deps.editTelegramMessageText(
        env.TELEGRAM_BOT_TOKEN,
        String(cb.message.chat.id),
        cb.message.message_id,
        lines.join('\n')
      )
    );
  }
  ctx.waitUntil(Promise.all(tasks));
}

/** Cron: rejected checks go after 30 days; contacts of checks nobody decided go after 90 days. */
export async function cleanupRouteChecks(db, nowMs) {
  await ensureRouteChecksTable(db);
  await db.prepare("DELETE FROM route_checks WHERE status = 'rejected' AND decided_at < ?").bind(nowMs - 30 * DAY_MS).run();
  await db
    .prepare("UPDATE route_checks SET guide_contact = NULL WHERE status = 'pending' AND created_at < ?")
    .bind(nowMs - 90 * DAY_MS)
    .run();
}
