// AlaToo Guard API Worker — Cloudflare Workers + D1 + Cron Triggers
// Powers cross-device Dead Man's Switch sessions, RescueView lookups, and Telegram Bot alerts.

const ROUTE_NAMES = {
  'ala-archa-aksai': 'Ала-Арча — Водопад Ак-Сай',
  'ala-archa-ratsek': 'Ала-Арча — Хижина Рацека (3386 м)',
  'ala-archa-uchitel': 'Ала-Арча — Пик Учитель (4527 м)',
  'alamedin-waterfall': 'Аламединское ущелье — Водопад',
  'issyk-ata-waterfall': 'Иссык-Ата — Мраморный водопад',
  'kegeti-koltor': 'Кегети — Озеро Кёль-Тор',
  'karakol-alakul': 'Каракол — Озеро Ала-Куль',
  'jeti-oguz-kokzhaiyk': 'Джети-Огуз — Долина Кок-Жайык',
  'sonkul-kyzart': 'Кызарт — Озеро Сон-Кёль',
  'naryn-kelsuu': 'Кок-Кыя — Озеро Кёль-Суу',
  'jalalabad-sarychelek': 'Сары-Челек — Заповедное озеро',
  'jalalabad-arslanbob': 'Арсланбоб — Водопады и ореховый лес',
  'osh-tulpar-travellers': 'Ош / Алай — Тулпар-Кёль → Пер. Путешественников',
  'talas-beshtash': 'Талас — Ущелье и озеро Беш-Таш',
  'batken-aigultash': 'Баткен — Гора Айгуль-Таш'
};

const TYPE_LABELS_RU = {
  signal: '📶 Точка связи',
  shelter: '🏠 Укрытие / Хижина',
  water: '💧 Источник воды',
  hazard: '⚠️ Опасность на тропе'
};

function getAllowedOrigin(origin) {
  if (!origin) return 'https://alatoo-guard.pages.dev';
  if (
    origin === 'https://alatoo-guard.pages.dev' ||
    /^https:\/\/[a-z0-9-]+\.alatoo-guard\.pages\.dev$/i.test(origin) ||
    /^https?:\/\/localhost(:\d+)?$/i.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin) ||
    /^(capacitor|ionic):\/\/localhost$/i.test(origin)
  ) {
    return origin;
  }
  return 'https://alatoo-guard.pages.dev';
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': getAllowedOrigin(origin),
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Edit-Secret, X-Admin-Secret',
    Vary: 'Origin'
  };
}

function jsonResponse(request, data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      ...corsHeaders(request),
      ...extraHeaders
    }
  });
}

async function sha256Buffer(input) {
  const bytes = new TextEncoder().encode(String(input ?? ''));
  return crypto.subtle.digest('SHA-256', bytes);
}

async function sha256Hex(input) {
  const buf = await sha256Buffer(input);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256Hex(key, message) {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Constant-time string comparison by hashing both inputs to fixed-length 32-byte digests first.
 */
async function timingSafeEqualStr(a, b) {
  const [hashA, hashB] = await Promise.all([sha256Buffer(a), sha256Buffer(b)]);
  return crypto.subtle.timingSafeEqual(hashA, hashB);
}

async function getClientIpHash(request, namespace) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return await sha256Hex(`${namespace}:${ip}`);
}

async function consumeRateLimit(db, bucketKey, maxCount, windowMs, now) {
  const row = await db
    .prepare('SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first();

  if (!row || Number(row.reset_at) <= now) {
    await db
      .prepare('INSERT OR REPLACE INTO rate_limits (bucket_key, count, reset_at) VALUES (?, 1, ?)')
      .bind(bucketKey, now + windowMs)
      .run();
    return { allowed: true, retryAfterSec: 0 };
  }

  if (Number(row.count) >= maxCount) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000))
    };
  }

  const upd = await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ? AND count < ?')
    .bind(bucketKey, maxCount)
    .run();

  if (!upd.meta?.changes) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000))
    };
  }

  return { allowed: true, retryAfterSec: 0 };
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendTelegramMessage(botToken, chatId, htmlText, replyMarkup = undefined) {
  if (!botToken || !chatId) return false;
  try {
    const payload = {
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: false
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function answerTelegramCallback(botToken, callbackQueryId, text) {
  if (!botToken || !callbackQueryId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: false
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function editTelegramMessageText(botToken, chatId, messageId, htmlText) {
  if (!botToken || !chatId || !messageId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
        reply_markup: { inline_keyboard: [] }
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function getTelegramBotUsername(botToken) {
  if (!botToken) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
    if (!res.ok) return null;
    const data = await res.json();
    return data?.result?.username ?? null;
  } catch {
    return null;
  }
}

async function resolveTelegramChatId(db, contactChannel) {
  const trimmed = String(contactChannel ?? '').trim();
  if (!trimmed) return null;
  if (/^-?\d+$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('@')) {
    const usernameLower = trimmed.slice(1).toLowerCase();
    const row = await db
      .prepare('SELECT chat_id FROM telegram_subscribers WHERE username_lower = ?')
      .bind(usernameLower)
      .first();
    return row?.chat_id ?? null;
  }
  return null;
}

function formatDeadlineBishkek(ms) {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Asia/Bishkek',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms)) + ' (KG)';
  } catch {
    return new Date(ms).toISOString();
  }
}

function buildOverdueTelegramAlert(row, appBaseUrl) {
  const routeLabel = ROUTE_NAMES[row.route_id] ?? row.route_id;
  const rescueUrl = `${appBaseUrl}/#/rescue/${row.rescue_token}`;
  const hasCoords = row.last_lat !== null && row.last_lon !== null;
  const coordsLine = hasCoords
    ? `<code>${Number(row.last_lat).toFixed(5)}, ${Number(row.last_lon).toFixed(5)}</code> (<a href="https://maps.google.com/?q=${row.last_lat},${row.last_lon}">Google Maps</a>)`
    : 'Нет координат';

  return [
    `🚨 <b>ALATOO GUARD — ТРЕВОГА!</b>`,
    `Человек не отметился в контрольное время (Dead Man’s Switch).`,
    ``,
    `👤 <b>Турист:</b> ${escapeHtml(row.hiker_name)}`,
    `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
    `⏰ <b>Дедлайн был:</b> ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}`,
    `🎒 <b>Одежда/приметы:</b> ${escapeHtml(row.clothing_desc || '—')}`,
    `📍 <b>Последний GPS:</b> ${coordsLine}`,
    ``,
    `🔗 <b>Карточка спасения (с фото и координатами):</b>`,
    `${rescueUrl}`,
    ``,
    `☎️ Попробуйте позвонить/SMS. Если нет ответа — срочно звоните <b>112 (МЧС КР)</b>!`
  ].join('\n');
}

async function handleGetConfig(request, env) {
  const telegramConfigured = Boolean(env.TELEGRAM_BOT_TOKEN);
  const botUsername = telegramConfigured
    ? await getTelegramBotUsername(env.TELEGRAM_BOT_TOKEN)
    : null;
  return jsonResponse(request, {
    ok: true,
    cloudEnabled: true,
    telegramConfigured,
    botUsername
  });
}

async function handleCreateSession(request, env, ctx) {
  const body = await request.json();
  const id = String(body.id ?? '').trim();
  const editSecret = String(body.editSecret ?? '').trim();
  const rescueToken = String(body.rescueToken ?? '').trim();
  const routeId = String(body.routeId ?? '').trim();
  const hikerName = String(body.hikerName ?? '').trim().slice(0, 120);
  const contactName = String(body.contactName ?? '').trim().slice(0, 120);
  const contactChannel = String(body.contactChannel ?? '').trim().slice(0, 120);
  const clothingDesc = String(body.clothingDesc ?? '').trim().slice(0, 500);
  const deadlineAt = Number(body.deadlineAt);
  const photoDataUrl =
    typeof body.photoDataUrl === 'string' && body.photoDataUrl.length <= 350000
      ? body.photoDataUrl
      : null;

  if (!id || !editSecret || !rescueToken || !routeId || !hikerName || !contactName || !Number.isFinite(deadlineAt)) {
    return jsonResponse(request, { ok: false, error: 'Missing required fields' }, 400);
  }

  const now = Date.now();
  const ipHash = await getClientIpHash(request, 'alatoo-rl-v1');
  const rl = await consumeRateLimit(env.DB, `session:${ipHash}`, 10, 3600 * 1000, now);
  if (!rl.allowed) {
    return jsonResponse(
      request,
      { ok: false, error: 'Too many sessions created. Try again later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const expiresAt = now + 7 * 24 * 3600 * 1000;
  const editSecretHash = await sha256Hex(editSecret);
  const telegramChatId = await resolveTelegramChatId(env.DB, contactChannel);

  const lastLat = typeof body.lastLat === 'number' && Number.isFinite(body.lastLat) ? body.lastLat : null;
  const lastLon = typeof body.lastLon === 'number' && Number.isFinite(body.lastLon) ? body.lastLon : null;
  const lastAlt = typeof body.lastAlt === 'number' && Number.isFinite(body.lastAlt) ? body.lastAlt : null;

  await env.DB.prepare(
    `INSERT INTO safety_sessions (
      id, edit_secret_hash, rescue_token, route_id, hiker_name, contact_name,
      contact_channel, telegram_chat_id, clothing_desc, photo_data_url, status,
      deadline_at, last_lat, last_lon, last_alt, last_updated_at, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      editSecretHash,
      rescueToken,
      routeId,
      hikerName,
      contactName,
      contactChannel,
      telegramChatId,
      clothingDesc,
      photoDataUrl,
      deadlineAt,
      lastLat,
      lastLon,
      lastAlt,
      now,
      expiresAt,
      now
    )
    .run();

  if (env.TELEGRAM_BOT_TOKEN && telegramChatId) {
    const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
    const routeLabel = ROUTE_NAMES[routeId] ?? routeId;
    const msg = [
      `🟢 <b>AlaToo Guard — Таймер безопасности запущен</b>`,
      `👤 <b>Турист:</b> ${escapeHtml(hikerName)}`,
      `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
      `⏰ <b>Контрольное время:</b> ${escapeHtml(formatDeadlineBishkek(deadlineAt))}`,
      `🎒 <b>Одежда:</b> ${escapeHtml(clothingDesc || '—')}`,
      ``,
      `Если отметка не поступит вовремя, вы получите тревогу автоматически.`,
      `Карточка наблюдения: ${appBaseUrl}/#/rescue/${rescueToken}`
    ].join('\n');
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, telegramChatId, msg));
  }

  return jsonResponse(request, {
    ok: true,
    telegramLinked: Boolean(telegramChatId)
  });
}

async function handlePatchSession(request, env, ctx, sessionId) {
  const providedSecret = request.headers.get('X-Edit-Secret') ?? '';
  if (!providedSecret) {
    return jsonResponse(request, { ok: false, error: 'Missing X-Edit-Secret' }, 401);
  }

  const row = await env.DB.prepare('SELECT * FROM safety_sessions WHERE id = ?')
    .bind(sessionId)
    .first();

  if (!row) {
    return jsonResponse(request, { ok: false, error: 'Session not found' }, 404);
  }

  const providedHash = await sha256Hex(providedSecret);
  const authorized = await timingSafeEqualStr(providedHash, row.edit_secret_hash);
  if (!authorized) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401);
  }

  const body = await request.json();
  const allowedStatuses = new Set(['active', 'checked_in', 'cancelled']);
  const nextStatus =
    typeof body.status === 'string' && allowedStatuses.has(body.status) ? body.status : row.status;
  const nextDeadline =
    typeof body.deadlineAt === 'number' && Number.isFinite(body.deadlineAt)
      ? body.deadlineAt
      : row.deadline_at;
  const nextLat =
    typeof body.lastLat === 'number' && Number.isFinite(body.lastLat) ? body.lastLat : row.last_lat;
  const nextLon =
    typeof body.lastLon === 'number' && Number.isFinite(body.lastLon) ? body.lastLon : row.last_lon;
  const nextAlt =
    typeof body.lastAlt === 'number' && Number.isFinite(body.lastAlt) ? body.lastAlt : row.last_alt;
  const now = Date.now();

  await env.DB.prepare(
    `UPDATE safety_sessions
     SET status = ?, deadline_at = ?, last_lat = ?, last_lon = ?, last_alt = ?, last_updated_at = ?
     WHERE id = ?`
  )
    .bind(nextStatus, nextDeadline, nextLat, nextLon, nextAlt, now, sessionId)
    .run();

  if (nextStatus === 'checked_in' && row.status !== 'checked_in' && row.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
    const msg = [
      `✅ <b>AlaToo Guard — Всё в порядке!</b>`,
      `👤 <b>${escapeHtml(row.hiker_name)}</b> подтвердил(а) безопасный спуск с маршрута.`,
      `Таймер безопасности закрыт.`
    ].join('\n');
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, row.telegram_chat_id, msg));
  }

  return jsonResponse(request, { ok: true });
}

async function handleGetRescue(request, env, token) {
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT id, rescue_token, route_id, hiker_name, contact_name, telegram_chat_id,
            clothing_desc, photo_data_url, status, deadline_at, created_at,
            last_lat, last_lon, last_alt, last_updated_at
     FROM safety_sessions
     WHERE rescue_token = ? AND expires_at > ?`
  )
    .bind(token, now)
    .first();

  if (!row) {
    return jsonResponse(request, { ok: false, error: 'Not found or expired' }, 404);
  }

  const effectiveStatus = row.status === 'active' && now > row.deadline_at ? 'overdue' : row.status;

  return jsonResponse(request, {
    ok: true,
    session: {
      id: row.id,
      token: row.rescue_token,
      routeId: row.route_id,
      hikerName: row.hiker_name,
      contactName: row.contact_name,
      clothingDesc: row.clothing_desc,
      photoDataUrl: row.photo_data_url,
      status: effectiveStatus,
      deadlineAt: row.deadline_at,
      createdAt: row.created_at,
      lastLat: row.last_lat,
      lastLon: row.last_lon,
      lastAlt: row.last_alt,
      lastUpdatedAt: row.last_updated_at,
      telegramLinked: Boolean(row.telegram_chat_id)
    }
  });
}

async function handleRegisterTelegramWebhook(request, env) {
  const providedSecret = request.headers.get('X-Admin-Secret') ?? '';
  const hasAdminSecret = Boolean(env.ADMIN_API_SECRET);
  const hasBotToken = Boolean(env.TELEGRAM_BOT_TOKEN);

  const authorized =
    providedSecret.length >= 16 &&
    ((hasAdminSecret && (await timingSafeEqualStr(providedSecret, String(env.ADMIN_API_SECRET)))) ||
      (hasBotToken && (await timingSafeEqualStr(providedSecret, String(env.TELEGRAM_BOT_TOKEN)))));

  if (!authorized) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401);
  }

  if (!env.TELEGRAM_BOT_TOKEN) {
    return jsonResponse(
      request,
      { ok: false, error: 'TELEGRAM_BOT_TOKEN secret not set yet' },
      400
    );
  }

  const secretToken = (await hmacSha256Hex(env.TELEGRAM_BOT_TOKEN, 'alatoo-tg-webhook-v1')).slice(0, 48);
  const webhookOrigin = env.WEBHOOK_ORIGIN || 'https://alatoo-guard-api.hatakasichess.workers.dev';
  const webhookUrl = `${webhookOrigin}/api/telegram/webhook`;

  const setRes = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query']
    })
  });
  const setJson = await setRes.json();
  const botUsername = await getTelegramBotUsername(env.TELEGRAM_BOT_TOKEN);

  return jsonResponse(request, {
    ok: Boolean(setJson.ok),
    botUsername,
    webhookSet: Boolean(setJson.ok),
    webhookUrl
  });
}

async function handleGetReports(request, env, url) {
  const now = Date.now();
  const routeId = String(url.searchParams.get('routeId') ?? '').trim();

  const stmt = routeId
    ? env.DB.prepare(
        `SELECT id, route_id, type, lat, lon, elevation_m, title, note, operator_info,
                author_name, confirmations, expires_at, created_at
         FROM community_reports
         WHERE status = 'verified' AND (expires_at IS NULL OR expires_at > ?) AND route_id = ?
         ORDER BY created_at DESC
         LIMIT 200`
      ).bind(now, routeId)
    : env.DB.prepare(
        `SELECT id, route_id, type, lat, lon, elevation_m, title, note, operator_info,
                author_name, confirmations, expires_at, created_at
         FROM community_reports
         WHERE status = 'verified' AND (expires_at IS NULL OR expires_at > ?)
         ORDER BY created_at DESC
         LIMIT 200`
      ).bind(now);

  const { results } = await stmt.all();
  const reports = (results || []).map((row) => ({
    id: row.id,
    routeId: row.route_id,
    type: row.type,
    lat: row.lat,
    lon: row.lon,
    elevationM: row.elevation_m,
    title: row.title,
    note: row.note,
    operatorInfo: row.operator_info,
    authorName: row.author_name,
    confirmations: row.confirmations,
    expiresAt: row.expires_at,
    createdAt: row.created_at
  }));

  return jsonResponse(request, { ok: true, reports });
}

async function handleCreateReport(request, env, ctx) {
  const body = await request.json();
  const rawId = String(body.id ?? '').trim();
  const id = /^[a-zA-Z0-9_-]{8,64}$/.test(rawId) ? rawId : crypto.randomUUID();
  const routeId = String(body.routeId ?? '').trim().slice(0, 80);
  const type = String(body.type ?? '').trim();
  const lat = Number(body.lat);
  const lon = Number(body.lon);
  const elevationM = Number.isFinite(Number(body.elevationM))
    ? Math.max(0, Math.min(7500, Math.round(Number(body.elevationM))))
    : 0;
  const title = String(body.title ?? '').trim().slice(0, 100);
  const note = String(body.note ?? '').trim().slice(0, 400);
  const operatorInfo = String(body.operatorInfo ?? '').trim().slice(0, 80);
  const authorName = String(body.authorName ?? '').trim().slice(0, 80);

  if (!routeId || !['signal', 'shelter', 'water', 'hazard'].includes(type) || title.length < 2) {
    return jsonResponse(request, { ok: false, error: 'Missing or invalid report fields' }, 400);
  }

  if (!Number.isFinite(lat) || lat < 39.0 || lat > 44.0 || !Number.isFinite(lon) || lon < 69.0 || lon > 81.0) {
    return jsonResponse(request, { ok: false, error: 'Coordinates outside Kyrgyzstan bounds' }, 400);
  }

  const existing = await env.DB.prepare('SELECT status FROM community_reports WHERE id = ?')
    .bind(id)
    .first();
  if (existing) {
    return jsonResponse(request, {
      ok: true,
      id,
      status: existing.status,
      deduplicated: true
    });
  }

  const now = Date.now();
  const ipHash = await getClientIpHash(request, 'alatoo-rl-v1');
  const rl = await consumeRateLimit(env.DB, `report:${ipHash}`, 5, 3600 * 1000, now);
  if (!rl.allowed) {
    return jsonResponse(
      request,
      { ok: false, error: 'Rate limit exceeded (max 5 reports per hour)' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const expiresAt = type === 'hazard' ? now + 45 * 24 * 3600 * 1000 : null;

  const insertRes = await env.DB.prepare(
    `INSERT OR IGNORE INTO community_reports (
      id, route_id, type, lat, lon, elevation_m, title, note, operator_info,
      author_name, status, confirmations, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)`
  )
    .bind(
      id,
      routeId,
      type,
      lat,
      lon,
      elevationM,
      title,
      note,
      operatorInfo,
      authorName,
      expiresAt,
      now
    )
    .run();

  if (insertRes.meta?.changes > 0 && env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
    const routeLabel = ROUTE_NAMES[routeId] ?? routeId;
    const typeLabel = TYPE_LABELS_RU[type] ?? type;
    const lines = [
      `📍 <b>НОВАЯ ТОЧКА НА МОДЕРАЦИЮ</b>`,
      `${typeLabel}`,
      `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
      `🏷 <b>Название:</b> ${escapeHtml(title)}`
    ];
    if (operatorInfo) {
      lines.push(`📡 <b>Связь / сеть:</b> ${escapeHtml(operatorInfo)}`);
    }
    if (note) {
      lines.push(`📝 <b>Детали:</b> ${escapeHtml(note)}`);
    }
    lines.push(
      `👤 <b>Автор:</b> ${escapeHtml(authorName || 'Аноним')}`,
      `🧭 <b>GPS:</b> <code>${lat.toFixed(5)}, ${lon.toFixed(5)}</code> • ${elevationM} м`,
      `🗺 <a href="https://maps.google.com/?q=${lat},${lon}">Проверить на Google Maps</a>`
    );

    const replyMarkup = {
      inline_keyboard: [
        [
          { text: '✅ Опубликовать на карте', callback_data: `mod_approve:${id}` },
          { text: '❌ Отклонить', callback_data: `mod_reject:${id}` }
        ]
      ]
    };

    ctx.waitUntil(
      sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, env.ADMIN_CHAT_ID, lines.join('\n'), replyMarkup)
    );
  }

  return jsonResponse(request, { ok: true, id, status: 'pending' });
}

async function handleGetReportStatuses(request, env) {
  const body = await request.json();
  const rawIds = Array.isArray(body?.ids) ? body.ids : [];
  const validIds = [...new Set(rawIds.map((v) => String(v ?? '').trim()).filter((id) => /^[a-zA-Z0-9_-]{8,64}$/.test(id)))].slice(0, 50);

  if (validIds.length === 0) {
    return jsonResponse(request, { ok: true, statuses: {} });
  }

  const placeholders = validIds.map(() => '?').join(', ');
  const { results } = await env.DB.prepare(
    `SELECT id, status FROM community_reports WHERE id IN (${placeholders})`
  )
    .bind(...validIds)
    .all();

  const foundMap = new Map((results || []).map((r) => [r.id, r.status]));
  const statuses = {};
  for (const id of validIds) {
    statuses[id] = foundMap.get(id) ?? 'not_found';
  }

  return jsonResponse(request, { ok: true, statuses });
}

async function handleConfirmReport(request, env, reportId) {
  const now = Date.now();
  const rlIpHash = await getClientIpHash(request, 'alatoo-rl-v1');
  const rl = await consumeRateLimit(env.DB, `confirm:${rlIpHash}`, 30, 3600 * 1000, now);
  if (!rl.allowed) {
    return jsonResponse(
      request,
      { ok: false, error: 'Too many confirmations. Try again later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const existing = await env.DB.prepare(
    `SELECT confirmations FROM community_reports WHERE id = ? AND status = 'verified'`
  )
    .bind(reportId)
    .first();

  if (!existing) {
    return jsonResponse(request, { ok: false, error: 'Report not found' }, 404);
  }

  const voterHash = await getClientIpHash(request, 'alatoo-vote-v1');
  const voteInsert = await env.DB.prepare(
    `INSERT OR IGNORE INTO report_confirmations (report_id, voter_hash, created_at)
     VALUES (?, ?, ?)`
  )
    .bind(reportId, voterHash, now)
    .run();

  const isNewVote = Boolean(voteInsert.meta?.changes > 0);
  if (isNewVote) {
    const hazardExpiry = now + 45 * 24 * 3600 * 1000;
    await env.DB.prepare(
      `UPDATE community_reports
       SET confirmations = confirmations + 1,
           expires_at = CASE WHEN type = 'hazard' THEN ? ELSE expires_at END
       WHERE id = ? AND status = 'verified'`
    )
      .bind(hazardExpiry, reportId)
      .run();
  }

  const updated = await env.DB.prepare(
    `SELECT confirmations FROM community_reports WHERE id = ? AND status = 'verified'`
  )
    .bind(reportId)
    .first();

  return jsonResponse(request, {
    ok: true,
    confirmations: updated ? updated.confirmations : existing.confirmations,
    alreadyConfirmed: !isNewVote
  });
}

async function handleTelegramWebhook(request, env, ctx) {
  if (!env.TELEGRAM_BOT_TOKEN) {
    return new Response('Bot not configured', { status: 503 });
  }

  const expectedSecret = (
    await hmacSha256Hex(env.TELEGRAM_BOT_TOKEN, 'alatoo-tg-webhook-v1')
  ).slice(0, 48);
  const providedSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';

  if (!(await timingSafeEqualStr(providedSecret, expectedSecret))) {
    return new Response('Unauthorized', { status: 401 });
  }

  const update = await request.json();

  if (update?.callback_query) {
    const cb = update.callback_query;
    const isAdmin =
      Boolean(env.ADMIN_CHAT_ID) &&
      (await timingSafeEqualStr(String(cb.from?.id ?? ''), String(env.ADMIN_CHAT_ID)));

    if (!isAdmin) {
      ctx.waitUntil(
        answerTelegramCallback(
          env.TELEGRAM_BOT_TOKEN,
          cb.id,
          'Только администратор может модерировать точки'
        )
      );
      return jsonResponse(request, { ok: true });
    }

    const dataStr = String(cb.data ?? '');
    const sepIdx = dataStr.indexOf(':');
    const action = sepIdx > 0 ? dataStr.slice(0, sepIdx) : '';
    const reportId = sepIdx > 0 ? dataStr.slice(sepIdx + 1) : '';

    if ((action !== 'mod_approve' && action !== 'mod_reject') || !reportId) {
      ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Неизвестное действие'));
      return jsonResponse(request, { ok: true });
    }

    const report = await env.DB.prepare('SELECT * FROM community_reports WHERE id = ?')
      .bind(reportId)
      .first();

    if (!report) {
      ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Заявка не найдена'));
      return jsonResponse(request, { ok: true });
    }

    const nextStatus = action === 'mod_approve' ? 'verified' : 'rejected';
    await env.DB.prepare('UPDATE community_reports SET status = ? WHERE id = ?')
      .bind(nextStatus, reportId)
      .run();

    const statusHeader =
      nextStatus === 'verified'
        ? '✅ <b>ОПУБЛИКОВАНО НА КАРТЕ</b>'
        : '❌ <b>ОТКЛОНЕНО</b>';
    const routeLabel = ROUTE_NAMES[report.route_id] ?? report.route_id;
    const typeLabel = TYPE_LABELS_RU[report.type] ?? report.type;

    const updatedLines = [
      statusHeader,
      `${typeLabel}`,
      `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
      `🏷 <b>Название:</b> ${escapeHtml(report.title)}`
    ];
    if (report.operator_info) {
      updatedLines.push(`📡 <b>Связь / сеть:</b> ${escapeHtml(report.operator_info)}`);
    }
    if (report.note) {
      updatedLines.push(`📝 <b>Детали:</b> ${escapeHtml(report.note)}`);
    }
    updatedLines.push(
      `👤 <b>Автор:</b> ${escapeHtml(report.author_name || 'Аноним')}`,
      `🧭 <b>GPS:</b> <code>${Number(report.lat).toFixed(5)}, ${Number(report.lon).toFixed(5)}</code> • ${report.elevation_m} м`
    );

    const tasks = [
      answerTelegramCallback(
        env.TELEGRAM_BOT_TOKEN,
        cb.id,
        nextStatus === 'verified' ? 'Точка опубликована!' : 'Заявка отклонена'
      )
    ];
    if (cb.message?.chat?.id && cb.message?.message_id) {
      tasks.push(
        editTelegramMessageText(
          env.TELEGRAM_BOT_TOKEN,
          String(cb.message.chat.id),
          cb.message.message_id,
          updatedLines.join('\n')
        )
      );
    }
    ctx.waitUntil(Promise.all(tasks));
    return jsonResponse(request, { ok: true });
  }

  const msg = update?.message;
  if (!msg || !msg.chat?.id) {
    return jsonResponse(request, { ok: true });
  }

  const chatId = String(msg.chat.id);
  const usernameLower = msg.from?.username ? String(msg.from.username).toLowerCase() : null;
  const firstName = String(msg.from?.first_name ?? '');
  const text = String(msg.text ?? '').trim();
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO telegram_subscribers (chat_id, username_lower, first_name, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET
       username_lower = excluded.username_lower,
       first_name = excluded.first_name,
       updated_at = excluded.updated_at`
  )
    .bind(chatId, usernameLower, firstName, now)
    .run();

  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';

  if (text.startsWith('/start watch_')) {
    const token = text.slice('/start watch_'.length).trim();
    if (token) {
      await env.DB.prepare(
        `UPDATE safety_sessions SET telegram_chat_id = ? WHERE rescue_token = ?`
      )
        .bind(chatId, token)
        .run();

      const session = await env.DB.prepare(
        `SELECT hiker_name, route_id, deadline_at FROM safety_sessions WHERE rescue_token = ?`
      )
        .bind(token)
        .first();

      if (session) {
        const routeLabel = ROUTE_NAMES[session.route_id] ?? session.route_id;
        const reply = [
          `✅ <b>Подписка на тревогу подключена! / Авто-билдирүү кошулду!</b>`,
          ``,
          `👤 <b>Турист:</b> ${escapeHtml(session.hiker_name)}`,
          `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
          `⏰ <b>Дедлайн:</b> ${escapeHtml(formatDeadlineBishkek(session.deadline_at))}`,
          ``,
          `Если отметка о возвращении не поступит до этого времени, бот автоматически пришлёт вам тревогу и координаты (даже если телефон в горах сядет).`,
          `🔗 Карточка: ${appBaseUrl}/#/rescue/${token}`
        ].join('\n');
        ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, reply));
        return jsonResponse(request, { ok: true });
      }
    }
  }

  if (text.startsWith('/start')) {
    const handleStr = usernameLower ? `@${usernameLower}` : `Chat ID ${chatId}`;
    const welcome = [
      `🏔 <b>AlaToo Guard Bot</b>`,
      `Вы подключены (${escapeHtml(handleStr)}).`,
      `Ваш Telegram Chat ID: <code>${chatId}</code>`,
      ``,
      `Теперь близкий человек может указать ваш <b>@${escapeHtml(usernameLower || chatId)}</b> в таймере безопасности «Я вернулся» — при просрочке вы получите автоматическую тревогу и ссылку на карту.`
    ].join('\n');
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, welcome));
  }

  return jsonResponse(request, { ok: true });
}

async function sendEmailAlert(resendApiKey, fromEmail, toEmail, row, appBaseUrl) {
  if (!resendApiKey || !toEmail) return false;
  try {
    const routeLabel = ROUTE_NAMES[row.route_id] ?? row.route_id;
    const rescueUrl = `${appBaseUrl}/#/rescue/${row.rescue_token}`;
    const hasCoords = row.last_lat !== null && row.last_lon !== null;
    const coordsText = hasCoords
      ? `${Number(row.last_lat).toFixed(5)}, ${Number(row.last_lon).toFixed(5)} (https://maps.google.com/?q=${row.last_lat},${row.last_lon})`
      : 'Нет координат';

    const html = [
      `<h2>🚨 ALATOO GUARD — ТРЕВОГА!</h2>`,
      `<p>Человек не отметился в контрольное время (Dead Man's Switch).</p>`,
      `<ul>`,
      `<li><strong>Турист:</strong> ${escapeHtml(row.hiker_name)}</li>`,
      `<li><strong>Маршрут:</strong> ${escapeHtml(routeLabel)}</li>`,
      `<li><strong>Дедлайн:</strong> ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}</li>`,
      `<li><strong>Одежда/приметы:</strong> ${escapeHtml(row.clothing_desc || '—')}</li>`,
      `<li><strong>Последний GPS:</strong> ${escapeHtml(coordsText)}</li>`,
      `</ul>`,
      `<p><a href="${rescueUrl}">Открыть карточку спасения</a></p>`,
      `<p>Попробуйте позвонить/SMS. Если нет ответа — срочно звоните <strong>112 (МЧС КР)</strong>.</p>`
    ].join('\n');

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: `🚨 AlaToo Guard: Тревога — ${row.hiker_name}`,
        html
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function runOverdueCheck(env) {
  const now = Date.now();
  await env.DB.prepare('DELETE FROM safety_sessions WHERE expires_at < ?').bind(now).run();
  await env.DB.prepare(
    "DELETE FROM community_reports WHERE (status = 'rejected' AND created_at < ?) OR (expires_at IS NOT NULL AND expires_at < ?)"
  )
    .bind(now - 7 * 24 * 3600 * 1000, now)
    .run();
  await env.DB.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(now).run();
  await env.DB.prepare(
    'DELETE FROM report_confirmations WHERE report_id NOT IN (SELECT id FROM community_reports)'
  ).run();

  const { results } = await env.DB.prepare(
    `SELECT * FROM safety_sessions WHERE status = 'active' AND deadline_at <= ? LIMIT 25`
  )
    .bind(now)
    .all();

  if (!results || results.length === 0) {
    return { checked: 0, alerted: 0 };
  }

  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
  let alerted = 0;

  for (const row of results) {
    const updateRes = await env.DB.prepare(
      `UPDATE safety_sessions SET status = 'overdue', alert_sent_at = ? WHERE id = ? AND status = 'active'`
    )
      .bind(now, row.id)
      .run();

    if (!updateRes.meta?.changes) continue;

    let recipient = row.telegram_chat_id;
    if (!recipient && row.contact_channel) {
      recipient = await resolveTelegramChatId(env.DB, row.contact_channel);
    }
    if (!recipient && env.TELEGRAM_FALLBACK_CHAT_ID) {
      recipient = env.TELEGRAM_FALLBACK_CHAT_ID;
    }

    let sentStatus = 'no_recipient';
    if (env.TELEGRAM_BOT_TOKEN && recipient) {
      const sent = await sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        recipient,
        buildOverdueTelegramAlert(row, appBaseUrl)
      );
      sentStatus = sent ? 'sent' : 'telegram_failed';
      if (sent) alerted++;
    }

    await env.DB.prepare(
      `INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
       VALUES (?, ?, 'telegram', ?, ?, ?)`
    )
      .bind(crypto.randomUUID(), row.id, recipient || row.contact_channel || 'none', sentStatus, now)
      .run();

    const contactEmail = String(row.contact_channel ?? '').trim();
    if (env.RESEND_API_KEY && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      const emailSent = await sendEmailAlert(
        env.RESEND_API_KEY,
        env.RESEND_FROM_EMAIL || 'AlaToo Guard <onboarding@resend.dev>',
        contactEmail,
        row,
        appBaseUrl
      );
      if (emailSent) alerted++;
      await env.DB.prepare(
        `INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
         VALUES (?, ?, 'email', ?, ?, ?)`
      )
        .bind(crypto.randomUUID(), row.id, contactEmail, emailSent ? 'sent' : 'email_failed', now)
        .run();
    }
  }

  return { checked: results.length, alerted };
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (request.method === 'GET' && path === '/api/config') {
        return await handleGetConfig(request, env);
      }

      if (request.method === 'POST' && path === '/api/sessions') {
        return await handleCreateSession(request, env, ctx);
      }

      if (request.method === 'PATCH' && path.startsWith('/api/sessions/')) {
        const sessionId = decodeURIComponent(path.slice('/api/sessions/'.length));
        return await handlePatchSession(request, env, ctx, sessionId);
      }

      if (request.method === 'GET' && path.startsWith('/api/rescue/')) {
        const token = decodeURIComponent(path.slice('/api/rescue/'.length));
        return await handleGetRescue(request, env, token);
      }

      if (request.method === 'GET' && path === '/api/reports') {
        return await handleGetReports(request, env, url);
      }

      if (request.method === 'POST' && path === '/api/reports') {
        return await handleCreateReport(request, env, ctx);
      }

      if (request.method === 'POST' && path === '/api/reports/status') {
        return await handleGetReportStatuses(request, env);
      }

      const confirmMatch = path.match(/^\/api\/reports\/([^/]+)\/confirm$/);
      if (request.method === 'POST' && confirmMatch) {
        return await handleConfirmReport(request, env, decodeURIComponent(confirmMatch[1]));
      }

      if (path === '/api/telegram/register-webhook') {
        if (request.method !== 'POST') {
          return jsonResponse(request, { ok: false, error: 'Method not allowed' }, 405);
        }
        return await handleRegisterTelegramWebhook(request, env);
      }

      if (request.method === 'POST' && path === '/api/telegram/webhook') {
        return await handleTelegramWebhook(request, env, ctx);
      }

      return jsonResponse(request, { ok: false, error: 'Not found' }, 404);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      console.error(JSON.stringify({ message: 'worker_error', error: message, path }));
      return jsonResponse(request, { ok: false, error: 'Internal server error' }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runOverdueCheck(env));
  }
};
