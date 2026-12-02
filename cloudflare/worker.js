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
  'jalalabad-arslanbob': 'Арсланбоб — Водопады и ореховый лес'
};

function getAllowedOrigin(origin) {
  if (!origin) return 'https://alatoo-guard.pages.dev';
  if (
    origin === 'https://alatoo-guard.pages.dev' ||
    /^https:\/\/[a-z0-9-]+\.alatoo-guard\.pages\.dev$/i.test(origin) ||
    /^http:\/\/localhost(:\d+)?$/i.test(origin) ||
    /^http:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin)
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
    'Access-Control-Allow-Headers': 'Content-Type, X-Edit-Secret',
    Vary: 'Origin'
  };
}

function jsonResponse(request, data, status = 200) {
  return Response.json(data, {
    status,
    headers: corsHeaders(request)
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

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendTelegramMessage(botToken, chatId, htmlText) {
  if (!botToken || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: false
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
  if (!env.TELEGRAM_BOT_TOKEN) {
    return jsonResponse(
      request,
      { ok: false, error: 'TELEGRAM_BOT_TOKEN secret not set yet' },
      400
    );
  }

  const secretToken = (await hmacSha256Hex(env.TELEGRAM_BOT_TOKEN, 'alatoo-tg-webhook-v1')).slice(0, 48);
  const webhookUrl = `${new URL(request.url).origin}/api/telegram/webhook`;

  const setRes = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message']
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

async function runOverdueCheck(env) {
  const now = Date.now();
  await env.DB.prepare('DELETE FROM safety_sessions WHERE expires_at < ?').bind(now).run();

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

      if ((request.method === 'GET' || request.method === 'POST') && path === '/api/telegram/register-webhook') {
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
