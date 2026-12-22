// Weather reminders: a hiker taps "Remind me in Telegram" in a route's day plan, the bot stores the
// route's high point and the hike date, and at 18:00 Bishkek time the day before it sends that
// day's mountain forecast (storms, wind, frost, daylight). Reminders are deleted after the hike date.

import { ridgeWindVariable, SNOW_PAST_DAYS, SNOW_TEXT, snowOutlook, snowRisk, snowWarning } from './snow.js';
import { bumpCount } from './stats.js';

const BISHKEK_OFFSET_MS = 6 * 3600 * 1000; // Asia/Bishkek is UTC+6 all year
const DAY_MS = 24 * 3600 * 1000;
const MAX_DAYS_AHEAD = 14;
const MAX_PENDING_PER_CHAT = 10;
const THUNDER_CODES = new Set([95, 96, 99]);
const CAPE_STORM_J_KG = 800;
const CAPE_RAIN_PROB = 30;
const STRONG_WIND_KMH = 50;
const WET_PROB = 60;
const DEFAULT_APP_BASE_URL = 'https://alatoo-guard.pages.dev';

const contactAppUrl = (appBaseUrl = DEFAULT_APP_BASE_URL) =>
  `${String(appBaseUrl || DEFAULT_APP_BASE_URL).replace(/\/+$/, '')}/?ref=contact`;

/** "YYYY-MM-DD" of the Bishkek calendar day containing `nowMs`. */
export function bishkekDate(nowMs) {
  return new Date(nowMs + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);
}

/** First day to ask the forecast for: the snow of the three days before `date` counts too. */
export function snowStartDate(date) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - SNOW_PAST_DAYS * DAY_MS).toISOString().slice(0, 10);
}

/** 18:00 Bishkek on the day before `date` ("YYYY-MM-DD"), in ms since epoch. */
export function reminderDueAt(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d - 1, 18) - BISHKEK_OFFSET_MS;
}

/**
 * `/start wx_<lat×1e4>_<lon×1e4>_<elevation m>_<YYYYMMDD>_<lang>`, built by the app's day plan.
 * Returns null for anything else, coordinates outside Central Asia, or a date not in the next two weeks.
 */
export function parseForecastPayload(text, nowMs = Date.now()) {
  const m = String(text ?? '')
    .trim()
    .match(/^\/start wx_(-?\d{5,7})_(-?\d{5,7})_(\d{1,4})_(\d{8})_(ky|ru|en)$/i);
  if (!m) return null;
  const lat = Number(m[1]) / 1e4;
  const lon = Number(m[2]) / 1e4;
  const elevationM = Number(m[3]);
  const date = `${m[4].slice(0, 4)}-${m[4].slice(4, 6)}-${m[4].slice(6, 8)}`;
  if (lat < 35 || lat > 46 || lon < 65 || lon > 82 || elevationM > 7500) return null;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return null;
  const today = bishkekDate(nowMs);
  const last = bishkekDate(nowMs + MAX_DAYS_AHEAD * DAY_MS);
  if (date < today || date > last) return null;
  return { lat, lon, elevationM, date, lang: m[5].toLowerCase() };
}

/** Summary of one day from an Open-Meteo response (which may start a few days earlier, for the snow); null when numbers are missing. */
export function summarizeForecastDay(data, date) {
  const daily = data?.daily;
  const i = daily?.time?.indexOf(date) ?? -1;
  if (i < 0) return null;
  const num = (arr) => (typeof arr?.[i] === 'number' && Number.isFinite(arr[i]) ? arr[i] : null);
  const minC = num(daily.temperature_2m_min);
  const maxC = num(daily.temperature_2m_max);
  if (minC === null || maxC === null) return null;

  let storm = null;
  const hourly = data?.hourly;
  const times = hourly?.time ?? [];
  for (let h = 0; h < times.length; h++) {
    const t = times[h];
    if (!t.startsWith(date)) continue;
    const hour = Number(t.slice(11, 13));
    if (hour < 8 || hour > 21) continue;
    const code = hourly.weather_code?.[h];
    if (typeof code === 'number' && THUNDER_CODES.has(code)) {
      storm = { level: 'likely', fromHM: t.slice(11, 16) };
      break;
    }
    const cape = hourly.cape?.[h];
    const rain = hourly.precipitation_probability?.[h];
    if (!storm && typeof cape === 'number' && cape >= CAPE_STORM_J_KG && typeof rain === 'number' && rain >= CAPE_RAIN_PROB) {
      storm = { level: 'possible', fromHM: t.slice(11, 16) };
    }
  }

  return {
    minC: Math.round(minC),
    maxC: Math.round(maxC),
    windMaxKmh: num(daily.wind_speed_10m_max) === null ? null : Math.round(num(daily.wind_speed_10m_max)),
    precipProbMax: num(daily.precipitation_probability_max),
    sunriseHM: typeof daily.sunrise?.[i] === 'string' ? daily.sunrise[i].slice(11, 16) : null,
    sunsetHM: typeof daily.sunset?.[i] === 'string' ? daily.sunset[i].slice(11, 16) : null,
    storm,
    snow: snowOutlook(daily, hourly, date)
  };
}

export const FORECAST_I18N = {
  ky: {
    title: (date, elev) => `⛰ <b>${date} аба ырайы</b> — маршруттун эң бийик чекити (${elev} м)`,
    temp: (max, min) => `🌡 Күндүз ${max}°, түнкүсүн ${min}°C`,
    wind: (w) => `💨 Шамал ${w} км/саатка чейин`,
    rain: (p) => `🌧 Жаан ыктымалдыгы ${p}%`,
    daylight: (rise, set) => `🌅 Күн чыгышы ${rise}, батышы ${set}`,
    stormLikely: (hm) => `⚡ <b>Чагылган болушу мүмкүн ${hm} тартып.</b> Эрте чыгыңыз жана ушул убакытка чейин ачык кырлардан түшүңүз.`,
    stormPossible: (hm) => `⚡ ${hm} тартып чагылган болушу ыктымал. Эрте чыгыңыз, асманды байкаңыз.`,
    windy: 'Катуу шамал: кырларда жана ашууларда кооптуу. Пландын жөнөкөй вариантын караңыз.',
    frost: 'Суук: жылуу кийим, кол кап жана баш кийим алыңыз. Таңкы муз тайгак болот.',
    wet: 'Жаан болушу ыктымал: суу өткөрбөгөн куртка алыңыз, тайгак жолдо этият болуңуз.',
    ok: 'Аба ырайы ылайыктуу көрүнөт. Эртең менен чыгаар алдында кайра текшериңиз.',
    unavailable: (date) => `${date} үчүн аба ырайын азыр ала алган жокпуз. Эртең менен тиркемеден текшериңиз.`,
    footer: 'Чыгардан мурун тиркемеде «Мен кайттым» таймерин коюуну унутпаңыз.',
    planOwnHike: (url) => `🏔 Өз жүрүшүңүздү пландаңыз: ${url}`,
    saved: (date) => `✅ Макул! ${date} күнү жөнөйсүз. Бир күн мурун саат 18:00дө ушул жерге тоодогу аба ырайын жөнөтөм.`,
    tooMany: 'Эскертмелер өтө көп. Мурункуларынын бирин жокко чыгарыңыз.',
    btnCancel: 'Эскертмени жокко чыгаруу',
    btnApp: 'Тиркемени ачуу',
    cancelled: 'Эскертме жокко чыгарылды.',
    listTitle: '🔔 <b>Аба ырайы боюнча эскертмелериңиз</b>',
    listItem: (date, elev) => `• ${date} — маршруттун эң бийик чекити, ${elev} м`,
    listHint: 'Жокко чыгаруу үчүн төмөнкү баскычты басыңыз.',
    listEmpty:
      'Аба ырайы боюнча эскертме жок. Тиркемеден маршрутту ачып, «Эртеңкиге план» бөлүмүндө эскертүү баскычын басыңыз.',
    btnCancelItem: (date, elev) => `✖ ${date} · ${elev} м`
  },
  ru: {
    title: (date, elev) => `⛰ <b>Прогноз на ${date}</b> — высшая точка маршрута (${elev} м)`,
    temp: (max, min) => `🌡 Днём ${max}°, ночью ${min}°C`,
    wind: (w) => `💨 Ветер до ${w} км/ч`,
    rain: (p) => `🌧 Вероятность осадков ${p}%`,
    daylight: (rise, set) => `🌅 Восход ${rise}, закат ${set}`,
    stormLikely: (hm) => `⚡ <b>Вероятна гроза с ${hm}.</b> Выходите рано и спуститесь с открытых гребней до этого времени.`,
    stormPossible: (hm) => `⚡ Возможна гроза с ${hm}. Выходите рано и следите за небом.`,
    windy: 'Сильный ветер: на гребнях и перевалах опасно. Подумайте о более простом варианте маршрута.',
    frost: 'Мороз: возьмите тёплую одежду, перчатки и шапку. Утренний лёд скользкий.',
    wet: 'Вероятны осадки: возьмите непромокаемую куртку, осторожно на мокрой тропе.',
    ok: 'Погода выглядит подходящей. Утром перед выходом проверьте прогноз ещё раз.',
    unavailable: (date) => `Не удалось получить прогноз на ${date}. Проверьте его утром в приложении.`,
    footer: 'Перед выходом не забудьте поставить в приложении таймер «Я вернулся».',
    planOwnHike: (url) => `🏔 Спланируйте свой поход: ${url}`,
    saved: (date) => `✅ Готово! Поход ${date}. Накануне в 18:00 пришлю сюда прогноз погоды в горах.`,
    tooMany: 'Слишком много напоминаний. Отмените одно из прежних.',
    btnCancel: 'Отменить напоминание',
    btnApp: 'Открыть приложение',
    cancelled: 'Напоминание отменено.',
    listTitle: '🔔 <b>Ваши напоминания о погоде</b>',
    listItem: (date, elev) => `• ${date} — высшая точка маршрута, ${elev} м`,
    listHint: 'Чтобы отменить, нажмите кнопку ниже.',
    listEmpty:
      'Напоминаний о погоде нет. Откройте маршрут в приложении и нажмите кнопку напоминания в «Плане на завтра».',
    btnCancelItem: (date, elev) => `✖ ${date} · ${elev} м`
  },
  en: {
    title: (date, elev) => `⛰ <b>Forecast for ${date}</b> — the route's high point (${elev} m)`,
    temp: (max, min) => `🌡 Day ${max}°, night ${min}°C`,
    wind: (w) => `💨 Wind up to ${w} km/h`,
    rain: (p) => `🌧 Chance of rain ${p}%`,
    daylight: (rise, set) => `🌅 Sunrise ${rise}, sunset ${set}`,
    stormLikely: (hm) => `⚡ <b>Thunderstorm likely from ${hm}.</b> Start early and be off exposed ridges by then.`,
    stormPossible: (hm) => `⚡ Thunderstorm possible from ${hm}. Start early and watch the sky.`,
    windy: 'Strong wind: ridges and passes are dangerous. Consider an easier variant.',
    frost: 'Freezing: bring warm layers, gloves and a hat. Morning ice is slippery.',
    wet: 'Rain likely: bring a waterproof jacket and take care on wet trail.',
    ok: 'The weather looks suitable. Check the forecast again in the morning before you set off.',
    unavailable: (date) => `Could not get the forecast for ${date}. Check it in the app in the morning.`,
    footer: 'Before you set off, remember to start the Dead Man’s Switch timer in the app.',
    planOwnHike: (url) => `🏔 Plan your own hike: ${url}`,
    saved: (date) => `✅ Done! Hike on ${date}. At 18:00 the day before I will send the mountain forecast here.`,
    tooMany: 'Too many reminders. Cancel one of the earlier ones.',
    btnCancel: 'Cancel reminder',
    btnApp: 'Open the app',
    cancelled: 'Reminder cancelled.',
    listTitle: '🔔 <b>Your weather reminders</b>',
    listItem: (date, elev) => `• ${date}: the route's high point, ${elev} m`,
    listHint: 'Tap a button below to cancel one.',
    listEmpty: 'No weather reminders. Open a route in the app and tap the reminder button in "Plan for tomorrow".',
    btnCancelItem: (date, elev) => `✖ ${date} · ${elev} m`
  }
};

export function formatDateLabel(date) {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

/** Telegram HTML message for one day's summary (or a short "unavailable" note when `day` is null). */
export function buildForecastMessage(lang, date, elevationM, day, appBaseUrl = DEFAULT_APP_BASE_URL) {
  const loc = FORECAST_I18N[lang] ?? FORECAST_I18N.ru;
  const label = formatDateLabel(date);
  const inviteLine = loc.planOwnHike(contactAppUrl(appBaseUrl));
  if (!day) return [loc.unavailable(label), '', inviteLine].join('\n');
  const lines = [loc.title(label, elevationM), '', loc.temp(day.maxC, day.minC)];
  if (day.windMaxKmh !== null) lines.push(loc.wind(day.windMaxKmh));
  if (day.precipProbMax !== null) lines.push(loc.rain(day.precipProbMax));
  if (day.snow && day.snow.before3Cm + day.snow.dayCm >= 1) {
    lines.push(`❄️ ${(SNOW_TEXT[lang] ?? SNOW_TEXT.ru).amount(day.snow.before3Cm, day.snow.dayCm)}`);
  }
  if (day.sunriseHM && day.sunsetHM) lines.push(loc.daylight(day.sunriseHM, day.sunsetHM));
  lines.push('');
  const snowText = SNOW_TEXT[lang] ?? SNOW_TEXT.ru;
  const snowRiskLevel = snowRisk(day.snow);
  const advice = [];
  if (snowRiskLevel) {
    const warning = snowWarning(day.snow, SNOW_TEXT[lang] ? lang : 'ru');
    advice.push(snowRiskLevel === 'danger' ? `❄️ <b>${warning}</b>` : `❄️ ${warning}`, snowText.note);
  }
  if (day.storm) advice.push(day.storm.level === 'likely' ? loc.stormLikely(day.storm.fromHM) : loc.stormPossible(day.storm.fromHM));
  if (day.windMaxKmh !== null && day.windMaxKmh >= STRONG_WIND_KMH) advice.push(loc.windy);
  if (day.minC <= 0) advice.push(loc.frost);
  if (!day.storm && day.precipProbMax !== null && day.precipProbMax >= WET_PROB) advice.push(loc.wet);
  if (advice.length === 0) advice.push(loc.ok);
  lines.push(...advice, '', loc.footer, '', inviteLine);
  return lines.join('\n');
}

export async function fetchForecastDay(lat, lon, elevationM, date, fetchImpl = fetch) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat.toFixed(4));
  url.searchParams.set('longitude', lon.toFixed(4));
  url.searchParams.set('elevation', String(elevationM));
  url.searchParams.set(
    'daily',
    'temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max,snowfall_sum'
  );
  url.searchParams.set('hourly', `weather_code,cape,precipitation_probability,${ridgeWindVariable(elevationM)}`);
  url.searchParams.set('timezone', 'Asia/Bishkek');
  url.searchParams.set('start_date', snowStartDate(date));
  url.searchParams.set('end_date', date);
  try {
    const res = await fetchImpl(url.toString(), { headers: { 'User-Agent': 'AlaTooGuard/1.0' } });
    if (!res.ok) return null;
    return summarizeForecastDay(await res.json(), date);
  } catch {
    return null;
  }
}

export async function ensureReminderTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS weather_reminders (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL,
        lat REAL NOT NULL,
        lon REAL NOT NULL,
        elevation_m INTEGER NOT NULL,
        hike_date TEXT NOT NULL,
        lang TEXT NOT NULL,
        due_at INTEGER NOT NULL,
        sent_at INTEGER,
        created_at INTEGER NOT NULL,
        UNIQUE (chat_id, lat, lon, hike_date)
      )`
    )
    .run();
}

export function cancelMarkup(lang, id, appBaseUrl) {
  const loc = FORECAST_I18N[lang] ?? FORECAST_I18N.ru;
  return {
    inline_keyboard: [
      [{ text: loc.btnCancel, callback_data: `wxc:${id}` }],
      [{ text: loc.btnApp, url: appBaseUrl }]
    ]
  };
}

/**
 * Saves a reminder for `chatId`. Returns { id, due } where `due` says the forecast should go out
 * now (the hike is today, or it is already past 18:00 the day before); { tooMany: true } at the limit.
 */
export async function saveReminder(db, chatId, p, nowMs) {
  await ensureReminderTable(db);
  const pending = await db
    .prepare('SELECT COUNT(*) AS n FROM weather_reminders WHERE chat_id = ? AND sent_at IS NULL')
    .bind(chatId)
    .first();
  const existing = await db
    .prepare('SELECT id FROM weather_reminders WHERE chat_id = ? AND lat = ? AND lon = ? AND hike_date = ?')
    .bind(chatId, p.lat, p.lon, p.date)
    .first();
  if (!existing && Number(pending?.n ?? 0) >= MAX_PENDING_PER_CHAT) return { tooMany: true };
  const id = existing?.id ?? crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const dueAt = reminderDueAt(p.date);
  await db
    .prepare(
      `INSERT INTO weather_reminders (id, chat_id, lat, lon, elevation_m, hike_date, lang, due_at, sent_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(chat_id, lat, lon, hike_date) DO UPDATE SET lang = excluded.lang, sent_at = NULL`
    )
    .bind(id, chatId, p.lat, p.lon, p.elevationM, p.date, p.lang, dueAt, nowMs)
    .run();
  if (!existing) await bumpCount(db, 'weather_reminder_set', nowMs);
  return { id, due: dueAt <= nowMs };
}

/** Cron: sends reminders whose time has come (a few per run) and forgets past hikes. */
export async function sendDueReminders(env, nowMs, deps) {
  if (!env.TELEGRAM_BOT_TOKEN) return 0;
  await ensureReminderTable(env.DB);
  await env.DB.prepare('DELETE FROM weather_reminders WHERE hike_date < ?').bind(bishkekDate(nowMs - DAY_MS)).run();
  const { results } = await env.DB.prepare(
    'SELECT * FROM weather_reminders WHERE sent_at IS NULL AND due_at <= ? ORDER BY due_at LIMIT 10'
  )
    .bind(nowMs)
    .all();
  const appBaseUrl = env.APP_BASE_URL || DEFAULT_APP_BASE_URL;
  let sent = 0;
  for (const row of results ?? []) {
    const claimed = await env.DB.prepare('UPDATE weather_reminders SET sent_at = ? WHERE id = ? AND sent_at IS NULL')
      .bind(nowMs, row.id)
      .run();
    if (!claimed.meta?.changes) continue;
    if (row.hike_date < bishkekDate(nowMs)) continue;
    const day = await deps.fetchDay(row.lat, row.lon, row.elevation_m, row.hike_date);
    const ok = await deps.send(row.chat_id, buildForecastMessage(row.lang, row.hike_date, row.elevation_m, day, appBaseUrl));
    if (ok) {
      sent++;
      await bumpCount(env.DB, 'weather_forecast_sent', nowMs);
    }
  }
  return sent;
}

/** Reminders still to be sent for this chat, soonest first. */
export async function listPendingReminders(db, chatId) {
  await ensureReminderTable(db);
  const { results } = await db
    .prepare(
      'SELECT id, hike_date, elevation_m FROM weather_reminders WHERE chat_id = ? AND sent_at IS NULL ORDER BY hike_date, created_at'
    )
    .bind(chatId)
    .all();
  return results ?? [];
}

export async function deleteReminder(db, chatId, id) {
  await ensureReminderTable(db);
  await db.prepare('DELETE FROM weather_reminders WHERE id = ? AND chat_id = ?').bind(id, chatId).run();
}

/** /reminders: the list with one cancel button per reminder (callback `wxl:<id>` re-renders it). */
export function buildRemindersList(lang, rows, appBaseUrl) {
  const loc = FORECAST_I18N[lang] ?? FORECAST_I18N.ru;
  if (rows.length === 0) {
    return { text: loc.listEmpty, markup: { inline_keyboard: [[{ text: loc.btnApp, url: appBaseUrl }]] } };
  }
  const lines = [loc.listTitle, '', ...rows.map((r) => loc.listItem(formatDateLabel(r.hike_date), r.elevation_m)), '', loc.listHint];
  return {
    text: lines.join('\n'),
    markup: {
      inline_keyboard: rows.map((r) => [
        { text: loc.btnCancelItem(formatDateLabel(r.hike_date), r.elevation_m), callback_data: `wxl:${r.id}` }
      ])
    }
  };
}
