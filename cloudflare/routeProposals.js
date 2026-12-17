// New routes from guides. A guide sends a route that is not in the app: a name, how hard it is, a
// description and the GPS track they recorded on it (required: it becomes the route's line). The
// owner approves or rejects it from Telegram. Approved proposals and approved guide checks with a
// track are then picked up by the "Guide tracks" GitHub workflow (GET /api/guide-tracks, behind
// GUIDE_TRACKS_TOKEN), which opens a pull request that adds the route or replaces its line. The
// guide's contact is only for the moderator and is erased as soon as the proposal is decided.
import { buildGpx, clean, ensureRouteChecksTable, parseTrack, sendTelegramDocument } from './routeChecks.js';
import { sendTrackPicture } from './trackImage.js';

const DAY_MS = 24 * 3600 * 1000;
const MIN_TRACK_POINTS = 20;
const DIFFICULTIES = ['easy', 'moderate', 'hard'];
const LANGS = ['ky', 'ru', 'en'];
const DIFFICULTY_RU = { easy: 'лёгкий', moderate: 'средний', hard: 'сложный' };

export async function ensureRouteProposalsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS route_proposals (
        id TEXT PRIMARY KEY,
        route_name TEXT NOT NULL,
        lang TEXT NOT NULL DEFAULT 'ru',
        difficulty TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        guide_name TEXT NOT NULL,
        guide_org TEXT NOT NULL DEFAULT '',
        guide_contact TEXT,
        walked_on TEXT NOT NULL,
        track_json TEXT NOT NULL,
        track_km REAL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL,
        decided_at INTEGER
      )`
    )
    .run();
}

/** Validates a proposed route; returns null when a required field is missing or wrong. */
export function parseRouteProposal(body, nowMs) {
  const routeName = clean(body?.routeName, 120);
  const guideName = clean(body?.guideName, 80);
  const guideContact = clean(body?.guideContact, 120);
  const difficulty = DIFFICULTIES.includes(body?.difficulty) ? body.difficulty : null;
  const walkedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.walkedOn ?? '')) ? body.walkedOn : null;
  const walkedMs = walkedOn ? Date.parse(`${walkedOn}T00:00:00Z`) : NaN;
  if (routeName.length < 3 || guideName.length < 2 || guideContact.length < 3 || !difficulty || !walkedOn) return null;
  if (!Number.isFinite(walkedMs) || walkedMs > nowMs + DAY_MS || walkedMs < nowMs - 730 * DAY_MS) return null;
  if (body?.consent !== true) return null;
  const track = parseTrack(body?.track);
  if (!track || track.length < MIN_TRACK_POINTS) return null;
  const km = Number(body?.trackKm);
  return {
    routeName,
    lang: LANGS.includes(body?.lang) ? body.lang : 'ru',
    difficulty,
    description: clean(body?.description, 1000),
    guideName,
    guideOrg: clean(body?.guideOrg, 120),
    guideContact,
    walkedOn,
    track,
    trackKm: Number.isFinite(km) ? Math.min(500, Math.max(0, km)) : null
  };
}

function proposalLines(p, escapeHtml, header) {
  const lines = [
    header,
    `🗺 <b>Маршрут:</b> ${escapeHtml(p.routeName)} (${DIFFICULTY_RU[p.difficulty] ?? p.difficulty})`,
    `👤 <b>Гид:</b> ${escapeHtml(p.guideName)}${p.guideOrg ? `, ${escapeHtml(p.guideOrg)}` : ''}`
  ];
  if (p.guideContact) lines.push(`📞 <b>Контакт (не публикуется):</b> ${escapeHtml(p.guideContact)}`);
  lines.push(`📅 <b>Прошёл:</b> ${escapeHtml(p.walkedOn)}`);
  if (p.description) lines.push(`📝 ${escapeHtml(p.description)}`);
  lines.push(`🛰 <b>GPS-трек:</b> ${p.track.length} точек${p.trackKm === null ? '' : `, ${p.trackKm.toFixed(1)} км`}`);
  return lines;
}

/** POST /api/route-proposals */
export async function handleCreateRouteProposal(request, env, ctx, deps) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const now = Date.now();
  const p = parseRouteProposal(body, now);
  if (!p) return deps.jsonResponse(request, { ok: false, error: 'Invalid route proposal' }, 400);

  // One pool with route checks: both come from the same guides.
  const ipHash = await deps.getClientIpHash(request, 'alatoo-routecheck-v1');
  const rl = await deps.consumeRateLimit(env.DB, `routecheck:${ipHash}`, 5, 3600 * 1000, now);
  if (!rl.allowed) {
    return deps.jsonResponse(request, { ok: false, error: 'Rate limit exceeded' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  }

  await ensureRouteProposalsTable(env.DB);
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO route_proposals (id, route_name, lang, difficulty, description, guide_name, guide_org, guide_contact,
       walked_on, track_json, track_km, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  )
    .bind(
      id,
      p.routeName,
      p.lang,
      p.difficulty,
      p.description,
      p.guideName,
      p.guideOrg,
      p.guideContact,
      p.walkedOn,
      JSON.stringify(p.track),
      p.trackKm,
      now
    )
    .run();
  await deps.bumpCount(env.DB, 'route_proposal_submitted', now);

  if (env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
    const lines = proposalLines(p, deps.escapeHtml, '🗺 <b>НОВЫЙ МАРШРУТ ОТ ГИДА</b>');
    lines.push('', 'Перед публикацией свяжитесь с гидом и убедитесь, что это он. Трек — в файле и на картинке ниже.');
    const markup = {
      inline_keyboard: [
        [
          { text: '✅ Принять', callback_data: `rp_approve:${id}` },
          { text: '❌ Отклонить', callback_data: `rp_reject:${id}` }
        ]
      ]
    };
    ctx.waitUntil(
      (async () => {
        await deps.sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, env.ADMIN_CHAT_ID, lines.join('\n'), markup);
        await sendTelegramDocument(
          env.TELEGRAM_BOT_TOKEN,
          env.ADMIN_CHAT_ID,
          `new-route-${p.walkedOn}-${id.slice(0, 8)}.gpx`,
          buildGpx(`${p.routeName} — ${p.guideName}, ${p.walkedOn}`, p.track, proposalMeta(id, p)),
          `GPS-трек нового маршрута: ${p.guideName}, ${p.walkedOn}`
        );
        // Last: drawing takes the most CPU, and the card and the GPX are already sent.
        await sendTrackPicture(env, p.track, `Новый маршрут «${p.routeName}»: ${p.guideName}, ${p.walkedOn}`);
      })()
    );
  }
  return deps.jsonResponse(request, { ok: true, id, status: 'pending' });
}

/** What scripts/apply-guide-track.mjs needs to add the route, written into the GPX. */
function proposalMeta(id, p) {
  return {
    kind: 'proposal',
    id,
    name: p.routeName,
    lang: p.lang,
    difficulty: p.difficulty,
    description: p.description,
    guide: p.guideName,
    org: p.guideOrg,
    walkedOn: p.walkedOn
  };
}

/** Telegram buttons rp_approve:<id> / rp_reject:<id>, admin only. */
export async function handleRouteProposalDecision(env, ctx, cb, deps) {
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
  await ensureRouteProposalsTable(env.DB);
  const row = id ? await env.DB.prepare('SELECT * FROM route_proposals WHERE id = ?').bind(id).first() : null;
  if (!row) {
    ctx.waitUntil(deps.answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Заявка не найдена'));
    return;
  }
  const status = action === 'rp_approve' ? 'approved' : 'rejected';
  await env.DB.prepare('UPDATE route_proposals SET status = ?, decided_at = ?, guide_contact = NULL WHERE id = ?')
    .bind(status, Date.now(), id)
    .run();
  const p = {
    routeName: row.route_name,
    difficulty: row.difficulty,
    description: row.description,
    guideName: row.guide_name,
    guideOrg: row.guide_org,
    guideContact: '',
    walkedOn: row.walked_on,
    track: JSON.parse(row.track_json),
    trackKm: row.track_km
  };
  const header = status === 'approved' ? '✅ <b>НОВЫЙ МАРШРУТ ПРИНЯТ</b>' : '❌ <b>НОВЫЙ МАРШРУТ ОТКЛОНЁН</b>';
  const lines = proposalLines(p, deps.escapeHtml, header);
  if (status === 'approved') {
    lines.push(
      '',
      env.GUIDE_TRACKS_TOKEN
        ? 'GitHub в течение нескольких часов откроет PR с этим маршрутом. В нём проверьте линию и переведите название.'
        : 'Чтобы добавить маршрут: node scripts/apply-guide-track.mjs <файл>.gpx'
    );
  }
  const tasks = [
    deps.answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, status === 'approved' ? 'Принято' : 'Отклонено')
  ];
  if (cb.message?.chat?.id && cb.message?.message_id) {
    tasks.push(
      deps.editTelegramMessageText(env.TELEGRAM_BOT_TOKEN, String(cb.message.chat.id), cb.message.message_id, lines.join('\n'))
    );
  }
  ctx.waitUntil(Promise.all(tasks));
}

/** Cron: rejected proposals go after 30 days; contacts of proposals nobody decided go after 90 days. */
export async function cleanupRouteProposals(db, nowMs) {
  await ensureRouteProposalsTable(db);
  await db.prepare("DELETE FROM route_proposals WHERE status = 'rejected' AND decided_at < ?").bind(nowMs - 30 * DAY_MS).run();
  await db
    .prepare("UPDATE route_proposals SET guide_contact = NULL WHERE status = 'pending' AND created_at < ?")
    .bind(nowMs - 90 * DAY_MS)
    .run();
}

/**
 * GET /api/guide-tracks for the "Guide tracks" GitHub workflow: approved checks that carry a track
 * and approved new routes, with the tracks. Needs `Authorization: Bearer <GUIDE_TRACKS_TOKEN>`;
 * without that secret on the worker the endpoint does not exist. Never returns contacts.
 */
export async function handleGetGuideTracks(request, env, deps) {
  const expected = String(env.GUIDE_TRACKS_TOKEN ?? '');
  if (expected.length < 16) return deps.jsonResponse(request, { ok: false, error: 'Not found' }, 404);
  const auth = request.headers.get('Authorization') ?? '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!(await deps.timingSafeEqualStr(given, expected))) {
    return deps.jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401);
  }
  await Promise.all([ensureRouteChecksTable(env.DB), ensureRouteProposalsTable(env.DB)]);
  const [checks, proposals] = await Promise.all([
    env.DB.prepare(
      `SELECT id, route_id, route_name, guide_name, guide_org, walked_on, verdict, track_json FROM route_checks
       WHERE status = 'approved' AND track_json IS NOT NULL ORDER BY decided_at DESC LIMIT 200`
    ).all(),
    env.DB.prepare(
      `SELECT id, route_name, lang, difficulty, description, guide_name, guide_org, walked_on, track_json FROM route_proposals
       WHERE status = 'approved' ORDER BY decided_at DESC LIMIT 200`
    ).all()
  ]);
  return deps.jsonResponse(
    request,
    {
      ok: true,
      checks: (checks.results ?? []).map((r) => ({
        id: r.id,
        routeId: r.route_id,
        routeName: r.route_name,
        guideName: r.guide_name,
        guideOrg: r.guide_org,
        walkedOn: r.walked_on,
        verdict: r.verdict,
        track: JSON.parse(r.track_json)
      })),
      proposals: (proposals.results ?? []).map((r) => ({
        id: r.id,
        routeName: r.route_name,
        lang: r.lang,
        difficulty: r.difficulty,
        description: r.description,
        guideName: r.guide_name,
        guideOrg: r.guide_org,
        walkedOn: r.walked_on,
        track: JSON.parse(r.track_json)
      }))
    },
    200,
    { 'Cache-Control': 'no-store' }
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * POST /api/submission-status { ids: [...] }: the status of the guide's own checks and proposals,
 * which the app keeps on the phone by id. An id is a random UUID only its sender knows; the answer
 * carries nothing but the status. Unknown ids (never sent, or rejected and deleted after 30 days)
 * are left out.
 */
export async function handleSubmissionStatus(request, env, deps) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.map(String).filter((id) => UUID.test(id)))].slice(0, 30) : [];
  if (ids.length === 0) return deps.jsonResponse(request, { ok: false, error: 'No ids' }, 400);
  const ipHash = await deps.getClientIpHash(request, 'alatoo-routecheck-v1');
  const rl = await deps.consumeRateLimit(env.DB, `substatus:${ipHash}`, 60, 3600 * 1000, Date.now());
  if (!rl.allowed) return deps.jsonResponse(request, { ok: false, error: 'Too many requests' }, 429);

  await ensureRouteChecksTable(env.DB);
  await ensureRouteProposalsTable(env.DB);
  const marks = ids.map(() => '?').join(',');
  const [checks, proposals] = await Promise.all([
    env.DB.prepare(`SELECT id, status, decided_at FROM route_checks WHERE id IN (${marks})`).bind(...ids).all(),
    env.DB.prepare(`SELECT id, status, decided_at FROM route_proposals WHERE id IN (${marks})`).bind(...ids).all()
  ]);
  const statuses = {};
  for (const [kind, res] of [
    ['check', checks],
    ['proposal', proposals]
  ]) {
    for (const r of res.results ?? []) statuses[r.id] = { kind, status: r.status, decidedAt: r.decided_at ?? null };
  }
  return deps.jsonResponse(request, { ok: true, statuses }, 200, { 'Cache-Control': 'no-store' });
}
