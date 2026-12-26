// AlaToo Guard API Worker — Cloudflare Workers + D1 + Cron Triggers
// Powers cross-device Dead Man's Switch sessions, RescueView lookups, community moderation,
// and trilingual (KY / RU / EN) interactive Telegram Bot alerts.

import {
  FORECAST_I18N,
  buildForecastMessage,
  buildRemindersList,
  cancelMarkup,
  deleteReminder,
  listPendingReminders,
  fetchForecastDay,
  formatDateLabel,
  parseForecastPayload,
  saveReminder,
  sendDueReminders
} from './weatherReminder.js';
import { readHealth, recordHeartbeat } from './health.js';
import { buildStatsNow, bumpCount, maybeSendFloodAlert, maybeSendWeeklySummary } from './stats.js';
import {
  cleanupRouteChecks,
  handleCreateRouteCheck,
  handleGetRouteChecks,
  handleRouteCheckDecision
} from './routeChecks.js';
import { cleanupRouteProposals, handleCreateRouteProposal, handleGetGuideTracks, handleRouteProposalDecision, handleSubmissionStatus } from './routeProposals.js';
import {
  HIKER_I18N,
  addWatcher,
  ensureGroupSize,
  watcherLimit,
  CONSENT_I18N,
  ensurePeopleTables,
  extendedDeadline,
  findHikerByCode,
  getHiker,
  hikerKeyboard,
  hikerLinkCode,
  linkHiker,
  listWatchers,
  listWatcherEntries,
  firstName,
  parseHikerStart,
  sendHikerReminders,
  watchedSessionsWhere
} from './timerPeople.js';
import { retryEndNotices, sendOrQueueEndNotice } from './endNotices.js';
import {
  FOLLOWUP_I18N,
  acknowledgeAlarm,
  ackButton,
  ensureFollowupTable,
  followupLang,
  sendAlarmRepeats,
  startFollowup
} from './alarmFollowup.js';
import {
  DIGEST_I18N,
  buildRegionPickerView,
  buildSubscribedView,
  buildSubscriptionStatusView,
  buildUnsubscribedView,
  fetchWeekendForecast,
  getDigestSubscription,
  sendWeekendDigests,
  subscribeDigest,
  unsubscribeDigest
} from './weekendDigest.js';

const DAY_MS = 24 * 3600 * 1000;
// Clothing photos kept with timers, a day. A week of timers is kept, so at most 100 × 7 photos of
// up to 350 KB (about 250 MB) even under a flood; a real photo from the app is about 70 KB.
const PHOTOS_PER_IP_PER_DAY = 10;
const PHOTOS_PER_DAY = 100;

const ROUTE_NAMES = {
  'ala-archa-aksai': 'Ала-Арча — Водопад Ак-Сай',
  'ala-archa-ratsek': 'Ала-Арча — Хижина Рацека (3386 м)',
  'ala-archa-uchitel': 'Ала-Арча — Пик Учитель (4527 м)',
  'alamedin-waterfall': 'Аламединское ущелье — Вдоль реки',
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

export const SUPPORTED_LANGS = ['ky', 'ru', 'en'];

export function normalizeLang(rawCode, fallback = 'ru') {
  const code = String(rawCode ?? '').trim().toLowerCase().split(/[-_]/)[0];
  if (!code) return SUPPORTED_LANGS.includes(fallback) ? fallback : 'ru';
  if (code === 'ky' || code === 'kg') return 'ky';
  if (code === 'ru' || code === 'kk' || code === 'be' || code === 'uk' || code === 'uz') {
    return 'ru';
  }
  return 'en';
}

export function resolveRouteLabel(routeId, routeName) {
  const explicit = String(routeName ?? '').trim();
  if (explicit) return explicit;
  return ROUTE_NAMES[routeId] ?? String(routeId ?? 'Route');
}

/**
 * Parses numeric Telegram Chat IDs, @usernames, bare usernames, or t.me/ links.
 * Ignores email addresses (e.g., user@example.com) cleanly.
 */
export function parseTelegramHandleInput(contactChannel) {
  const trimmed = String(contactChannel ?? '').trim();
  if (!trimmed) return { kind: 'none' };
  if (/^-?\d+$/.test(trimmed)) {
    return { kind: 'chat_id', chatId: trimmed };
  }
  // Email addresses have characters before '@' — never treat as Telegram handle
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return { kind: 'email', email: trimmed };
  }
  let cleaned = trimmed;
  cleaned = cleaned.replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '');
  cleaned = cleaned.replace(/^(t\.me|telegram\.me)\//i, '');
  cleaned = cleaned.split(/[/?#]/)[0].trim();
  cleaned = cleaned.replace(/^@+/, '');

  if (/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(cleaned)) {
    return { kind: 'username', usernameLower: cleaned.toLowerCase() };
  }
  return { kind: 'none' };
}

export function parseWatchPayload(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed.startsWith('/start watch_')) return null;
  const rawArg = trimmed.slice('/start watch_'.length).trim();
  if (!rawArg) return null;

  const langMatch = rawArg.match(/^([a-zA-Z0-9-]+)_(ky|ru|en)$/i);
  if (langMatch) {
    return {
      token: langMatch[1],
      lang: normalizeLang(langMatch[2])
    };
  }
  return {
    token: rawArg.split(/\s+/)[0],
    lang: null
  };
}

export function formatDMS(lat, lon) {
  const fmt = (val, pos, neg) => {
    const abs = Math.abs(val);
    const deg = Math.floor(abs);
    const minFloat = (abs - deg) * 60;
    const min = Math.floor(minFloat);
    const sec = ((minFloat - min) * 60).toFixed(1);
    return `${deg}°${String(min).padStart(2, '0')}'${sec.padStart(4, '0')}"${val >= 0 ? pos : neg}`;
  };
  return `${fmt(lat, 'N', 'S')} ${fmt(lon, 'E', 'W')}`;
}

export function formatDurationShort(ms, lang) {
  const abs = Math.abs(ms);
  const totalMin = Math.round(abs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (lang === 'en') {
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  if (lang === 'ky') {
    return h > 0 ? `${h} саат ${m} мүн` : `${m} мүн`;
  }
  return h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
}

export function formatDeadlineBishkek(ms) {
  try {
    return (
      new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Asia/Bishkek',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ms)) + ' (KG)'
    );
  } catch {
    return new Date(ms).toISOString();
  }
}

export function formatTimeBishkekWithSeconds(ms) {
  try {
    return (
      new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Asia/Bishkek',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }).format(new Date(ms)) + ' (KG)'
    );
  } catch {
    return new Date(ms).toISOString().slice(11, 19) + ' UTC';
  }
}

export const BOT_PROFILE_SPECS = {
  shortDescriptions: {
    '': "🏔 AlaToo Guard — KG mountain safety bot: Dead Man's Switch alerts, 112 GPS & offline map: alatoo-guard.pages.dev",
    ru: '🏔 AlaToo Guard — безопасность в горах КР: авто-тревога близким, 112 и GPS координат: alatoo-guard.pages.dev',
    ky: '🏔 AlaToo Guard — тоодогу коопсуздук: авто-тревога, 112 жана GPS жардам: alatoo-guard.pages.dev',
    en: '🏔 AlaToo Guard — Kyrgyzstan mountain safety bot: auto-alerts, 112 rescue card & GPS: alatoo-guard.pages.dev'
  },
  descriptions: {
    '': [
      '🏔 AlaToo Guard — Kyrgyzstan Mountain Safety Bot (КЫР / РУС / ENG)',
      '',
      '🇬🇧 EN: Tap Start for automatic overdue alerts & GPS coordinates, or 112 SOS help.',
      '🇷🇺 RU: Нажмите «Start» для авто-тревоги близких при невозврате с гор и помощи 112.',
      '🇰🇬 KY: «Start» басыңыз — тоодон кайтпаса авто-тревога, маршрут жана GPS келет.',
      '',
      '🌐 Offline trails & SOS: https://alatoo-guard.pages.dev'
    ].join('\n'),
    ru: [
      '🏔 AlaToo Guard — помощник безопасности в горах Кыргызстана',
      '',
      '• Для близких: нажмите «Start», чтобы автоматически получить тревогу, маршрут и последний GPS, если турист не вернётся вовремя.',
      '• Для туристов: отправьте геометку 📎 в чат, чтобы мгновенно получить координаты (DMS) и шаблон SMS для 112, или откройте офлайн-карту 170+ троп.',
      '',
      '🌐 Приложение: https://alatoo-guard.pages.dev'
    ].join('\n'),
    ky: [
      '🏔 AlaToo Guard — Кыргызстандын тоолорундагы коопсуздук боту',
      '',
      '• Жакындар үчүн: «Start» басыңыз — турист өз убагында кайтпаса, бот авто-тревога, маршрут жана акыркы GPS координаттарын жөнөтөт.',
      '• Туристтер үчүн: чатка геолокация 📎 жөнөтүп, 112 үчүн так координаттарды (DMS) жана SMS текстин заматта алыңыз.',
      '',
      '🌐 170+ оффлайн маршрут: https://alatoo-guard.pages.dev'
    ].join('\n'),
    en: [
      '🏔 AlaToo Guard — Kyrgyzstan Mountain Safety Companion',
      '',
      '• For family & contacts: tap Start to receive automatic overdue alerts, clothing notes, and last GPS location even if the hiker’s phone dies.',
      '• For hikers: drop a Location pin 📎 here to get decimal & DMS coordinates + a 112 EMERCOM SMS template, or launch offline maps of 170+ trails.',
      '',
      '🌐 App: https://alatoo-guard.pages.dev'
    ].join('\n')
  },
  commands: {
    '': [
      { command: 'start', description: 'Main menu & connect alerts / Главное меню' },
      { command: 'status', description: 'Monitored hikes & status / Активные маршруты' },
      { command: 'reminders', description: 'Weather reminders / Напоминания о погоде' },
      { command: 'weekend', description: 'Friday weekend digest / Прогноз на выходные' },
      { command: 'sos', description: '112 EMERCOM & GPS help / Помощь 112 и GPS' },
      { command: 'lang', description: 'Language: КЫР / РУС / ENG' },
      { command: 'help', description: 'How AlaToo Guard works / Справка' }
    ],
    ru: [
      { command: 'start', description: 'Главное меню и подключение авто-тревоги' },
      { command: 'status', description: 'Активные походы и статус таймера' },
      { command: 'reminders', description: 'Напоминания о погоде перед походом' },
      { command: 'weekend', description: 'Прогноз на выходные по пятницам' },
      { command: 'sos', description: 'Экстренная помощь МЧС 112 и GPS' },
      { command: 'lang', description: 'Сменить язык (КЫР / РУС / ENG)' },
      { command: 'help', description: 'Как работает AlaToo Guard' }
    ],
    ky: [
      { command: 'start', description: 'Башкы меню жана авто-тревоганы кошуу' },
      { command: 'status', description: 'Активдүү маршруттар жана таймер абалы' },
      { command: 'reminders', description: 'Жолго чыгар алдындагы аба ырайы эскертмелери' },
      { command: 'weekend', description: 'Жума сайын дем алыш аба ырайы' },
      { command: 'sos', description: 'Шашылыш жардам ӨКМ 112 жана GPS' },
      { command: 'lang', description: 'Тилди өзгөртүү (КЫР / РУС / ENG)' },
      { command: 'help', description: 'AlaToo Guard кантип иштейт' }
    ],
    en: [
      { command: 'start', description: 'Main menu & connect rescue alerts' },
      { command: 'status', description: 'Monitored hikes & timer status' },
      { command: 'reminders', description: 'Weather reminders before a hike' },
      { command: 'weekend', description: 'Friday mountain forecast for the weekend' },
      { command: 'sos', description: '112 EMERCOM emergency & GPS guide' },
      { command: 'lang', description: 'Switch language (KY / RU / EN)' },
      { command: 'help', description: 'How AlaToo Guard works' }
    ]
  }
};

export const BOT_I18N = {
  ru: {
    langName: 'Русский',
    langChangedToast: 'Язык переключён на Русский 🇷🇺',
    langAlreadySetToast: 'Уже выбран Русский 🇷🇺',
    statusRefreshedToast: 'Статус обновлён ✓',
    updatedAtLabel: '🕒 Обновлено:',
    btnStatus: '📊 Мои маршруты',
    btnSos: '🆘 Помощь 112 / GPS',
    btnHelp: '❓ Как это работает',
    btnApp: '🌐 Открыть AlaToo Guard',
    btnChannel: '📢 Канал @alatooguard',
    btnRescueCard: '🗺 Карточка спасения',
    btnRefresh: '🔄 Обновить статус',
    btnMaps: '📍 Google Maps',
    btnBackMenu: '⬅️ В меню',
    chooseLangPrompt: '🌐 <b>Выберите язык бота / Тилди тандаңыз / Choose language:</b>',
    statusLabels: {
      active: '🟢 Активен',
      overdue: '🚨 ПРОСРОЧЕН',
      checked_in: '✅ Вернулся(ась)',
      cancelled: '⚪ Отменён'
    },
    welcomeTitle: '🏔 <b>AlaToo Guard Bot</b>',
    welcomeConnected: (handleStr) => `Вы подключены (${escapeHtml(handleStr)}).`,
    welcomeChatId: (chatId) => `Ваш Telegram Chat ID: <code>${escapeHtml(chatId)}</code>`,
    welcomeWithUsername: (username, chatId) =>
      `Теперь турист может указать ваш ник в Telegram <code>@${escapeHtml(username)}</code> (или Chat ID <code>${escapeHtml(chatId)}</code>) в таймере «Я вернулся» — при просрочке вы получите автоматическую тревогу и координаты.\n\nТакже турист может просто отправить вам персональную ссылку-приглашение прямо из приложения.`,
    welcomeNoUsername: (chatId) =>
      `У вас в Telegram не задан публичный <code>@username</code>, поэтому укажите в таймере «Я вернулся» ваш числовой Chat ID <code>${escapeHtml(chatId)}</code> — либо попросите туриста прислать вам ссылку-приглашение из приложения (достаточно нажать её один раз).`,
    welcomeFooter:
      '💡 Отправьте боту свою геолокацию (📎 → Геопозиция), чтобы сразу получить точные координаты и готовое SMS для 112.',
    watchConnectedTitle: '✅ <b>Авто-тревога подключена!</b>',
    watchNotFound:
      '⚠️ Ссылка отслеживания не найдена или срок её хранения (7 дней) истёк.\nПопросите туриста создать новый таймер в приложении и прислать свежую ссылку.',
    groupLabel: 'Человек в группе',
    hikerLabel: '👤 <b>Турист:</b>',
    routeLabel: '🏔 <b>Маршрут:</b>',
    deadlineLabel: '⏰ <b>Контрольное время:</b>',
    remainingLabel: '⏳ <b>Осталось:</b>',
    overdueByLabel: '🚨 <b>Просрочка:</b>',
    clothingLabel: '🎒 <b>Одежда / приметы:</b>',
    gpsLabel: '📍 <b>Последний GPS:</b>',
    noCoords: 'нет: телефон не передал GPS. Начало маршрута — на странице тревоги',
    watchConnectedDesc:
      'Если турист не отметится до этого времени, бот автоматически пришлёт вам тревогу, фото и последние координаты (даже если телефон в горах сядет).',
    organizerLabel: '👥 <b>Организатор группы:</b>',
    groupWatchConnectedDesc:
      'Если группа не вернётся к этому времени, бот пришлёт вам тревогу с последними координатами и страницей для спасателей. До тревоги подробности похода видят только организатор и его близкие.',
    statusEmpty:
      '📭 У вас пока нет активных или недавних маршрутов для отслеживания.\n\nЧтобы отслеживать выход: попросите туриста нажать «Подключить авто-тревогу» в приложении и прислать ссылку вам.',
    statusHeader: '📊 <b>Отслеживаемые маршруты</b>',
    sosCard: [
      '🆘 <b>ЭКСТРЕННАЯ ПОМОЩЬ В ГОРАХ КР (112)</b>',
      '',
      '☎️ <b>Единый номер спасателей МЧС:</b> <code>112</code>',
      '<i>Работает даже без денег на счёте и через любую доступную сеть (включая роуминг).</i>',
      '',
      '<b>Что сообщить оператору:</b>',
      '1. Точные координаты (широта/долгота) и высоту.',
      '2. Название ущелья, тропы и ориентир.',
      '3. Сколько человек, состояние и цвет одежды/палатки.',
      '4. Заряд телефона (берегите батарею: выключите мобильные данные, оставьте GPS).',
      '',
      '📍 <b>Совет:</b> отправьте в этот чат геолокацию (📎 → Геопозиция) — бот сразу выдаст координаты для диктовки и текст SOS-SMS.'
    ].join('\n'),
    helpCard: (appBaseUrl) =>
      [
        '❓ <b>Как работает AlaToo Guard</b>',
        '',
        '<b>1. Для близких (Dead Man’s Switch):</b>',
        'Турист перед выходом запускает таймер и делится ссылкой на бота. Если он не нажмёт «Я спустился» вовремя — сервер Cloudflare разбудит бота и пришлёт тревогу с маршрутом, одеждой, фото и последним GPS.',
        '',
        '<b>2. Для туристов и гидов:</b>',
        '• Оффлайн-карта с 170+ маршрутами по 7 областям КР',
        '• Предупреждение о сходе с тропы и компас до связи/укрытий',
        '• Режим SOS: звуковой свисток 3 кГц, стробоскоп и короткий SMS &lt;160 симв.',
        '',
        '<b>Команды:</b> /status — активные походы • /reminders — напоминания о погоде • /weekend — прогноз на выходные • /sos — 112 и GPS • /lang — сменить язык',
        `🌐 Приложение: ${escapeHtml(appBaseUrl)}`
      ].join('\n'),
    locationResult: (lat, lon, dms, smsBody, mapsUrl) =>
      [
        '📍 <b>Ваши координаты определены</b>',
        '',
        `Десятичные: <code>${lat.toFixed(5)}, ${lon.toFixed(5)}</code>`,
        `DMS для МЧС: <code>${escapeHtml(dms)}</code>`,
        `Google Maps: ${escapeHtml(mapsUrl)}`,
        '',
        '💬 <b>Готовое SMS для отправки на 112 / близким:</b>',
        `<code>${escapeHtml(smsBody)}</code>`
      ].join('\n'),
    unknownHint:
      'Я автоматический бот безопасности <b>AlaToo Guard</b>. Выберите действие кнопками ниже или отправьте /status, /sos, /lang.',
    sessionStartedTitle: '🟢 <b>AlaToo Guard — Таймер безопасности запущен</b>',
    sessionStartedDesc: 'Если отметка не поступит вовремя, вы получите тревогу автоматически.',
    sessionExtendedTitle: '⏳ <b>AlaToo Guard — Время возврата продлено</b>',
    sessionExtendedDesc: 'Турист продлил таймер безопасности на маршруте.',
    sessionCheckedInTitle: '✅ <b>AlaToo Guard — Всё в порядке!</b>',
    sessionCheckedInBody: (name) =>
      `👤 <b>${escapeHtml(name)}</b> подтвердил(а) безопасный спуск с маршрута.\nТаймер безопасности закрыт.`,
    sessionCancelledTitle: '⚪ <b>AlaToo Guard — Таймер отменён</b>',
    sessionCancelledBody: (name) => `👤 <b>${escapeHtml(name)}</b> отменил(а) таймер выхода.`,
    planOwnHikeInvite: (url) => `🏔 Спланируйте свой поход: ${escapeHtml(url)}`,
    overdueTitle: '🚨 <b>ALATOO GUARD — ТРЕВОГА!</b>',
    overdueSubtitle: 'Человек не отметился в контрольное время (Dead Man’s Switch).',
    overduePhotoCaption: (name) => `📸 Фото одежды / снаряжения: <b>${escapeHtml(name)}</b>`,
    overdueFooter: '☎️ Попробуйте позвонить/SMS. Если нет ответа — срочно звоните <b>112 (МЧС КР)</b>!'
  },

  ky: {
    langName: 'Кыргызча',
    langChangedToast: 'Тил кыргызчага которулду 🇰🇬',
    langAlreadySetToast: 'Кыргыз тили тандалган 🇰🇬',
    statusRefreshedToast: 'Абал жаңыртылды ✓',
    updatedAtLabel: '🕒 Жаңыртылды:',
    btnStatus: '📊 Менин маршруттарым',
    btnSos: '🆘 Жардам 112 / GPS',
    btnHelp: '❓ Кантип иштейт',
    btnApp: '🌐 AlaToo Guard ачуу',
    btnChannel: '📢 Канал @alatooguard',
    btnRescueCard: '🗺 Куткаруу баракчасы',
    btnRefresh: '🔄 Абалды жаңылоо',
    btnMaps: '📍 Google Maps',
    btnBackMenu: '⬅️ Менюга',
    chooseLangPrompt: '🌐 <b>Тилди тандаңыз / Выберите язык / Choose language:</b>',
    statusLabels: {
      active: '🟢 Активдүү',
      overdue: '🚨 МӨӨНӨТ ӨТТҮ',
      checked_in: '✅ Аман-эсен түштү',
      cancelled: '⚪ Токтотулду'
    },
    welcomeTitle: '🏔 <b>AlaToo Guard Bot</b>',
    welcomeConnected: (handleStr) => `Сиз туташтырылдыңыз (${escapeHtml(handleStr)}).`,
    welcomeChatId: (chatId) => `Сиздин Telegram Chat ID: <code>${escapeHtml(chatId)}</code>`,
    welcomeWithUsername: (username, chatId) =>
      `Эми турист «Мен кайттым» таймерине сиздин Telegram нигиңизди <code>@${escapeHtml(username)}</code> (же Chat ID <code>${escapeHtml(chatId)}</code>) жазса болот — мөөнөт өтүп кетсе, бот сизге авто-тревога жана координаттарды жөнөтөт.\n\nЖе турист колдонмодон чакыруу шилтемесин түз жөнөтө алат.`,
    welcomeNoUsername: (chatId) =>
      `Сиздин Telegram аккаунтуңузда <code>@username</code> орнотулган эмес, ошондуктан «Мен кайттым» таймерине сиздин Chat ID <code>${escapeHtml(chatId)}</code> номерин жазыңыз — же турист колдонмодон чакыруу шилтемесин жөнөтсүн (аны бир жолу басуу жетиштүү).`,
    welcomeFooter:
      '💡 112 үчүн так координаттарды жана даяр SMS алуу үчүн чатка геолокация (📎 → Геопозиция) жөнөтүңүз.',
    watchConnectedTitle: '✅ <b>Авто-тревога кошулду!</b>',
    watchNotFound:
      '⚠️ Байкоо шилтемеси табылган жок же сактоо мөөнөтү (7 күн) бүттү.\nТуристтен колдонмодо жаңы таймер түзүп, жаңы шилтеме жөнөтүүсүн сураныңыз.',
    groupLabel: 'Топтогу адамдардын саны',
    hikerLabel: '👤 <b>Турист:</b>',
    routeLabel: '🏔 <b>Маршрут:</b>',
    deadlineLabel: '⏰ <b>Кайтуу мөөнөтү:</b>',
    remainingLabel: '⏳ <b>Калган убакыт:</b>',
    overdueByLabel: '🚨 <b>Кечиккен убакыт:</b>',
    clothingLabel: '🎒 <b>Кийим / белгилер:</b>',
    gpsLabel: '📍 <b>Акыркы GPS:</b>',
    noCoords: 'жок: телефон GPS жөнөткөн жок. Маршруттун башталышы — тревога баракчасында',
    watchConnectedDesc:
      'Эгер турист белгиленген убакытка чейин белги бербесе, бот сизге авто-тревога, сүрөт жана акыркы координаттарды жөнөтөт (телефону өчүп калса да).',
    organizerLabel: '👥 <b>Топтун уюштуруучусу:</b>',
    groupWatchConnectedDesc:
      'Топ ушул убакытка чейин кайтпаса, бот сизге акыркы координаттар жана куткаруучулар үчүн баракча менен тревога жөнөтөт. Тревогага чейин жүрүштүн толук маалыматын уюштуруучу жана анын жакындары гана көрөт.',
    statusEmpty:
      '📭 Азырынча сиз байкап жаткан активдүү же жакынкы маршруттар жок.\n\nКөзөмөлдү кошуу үчүн турист колдонмодогу Telegram шилтемесин сизге жөнөтсүн.',
    statusHeader: '📊 <b>Байкалып жаткан маршруттар</b>',
    sosCard: [
      '🆘 <b>ТООДОГУ ШАШЫЛЫШ ЖАРДАМ (ӨКМ 112)</b>',
      '',
      '☎️ <b>Куткаруучулардын бирдиктүү номери:</b> <code>112</code>',
      '<i>Баланста акча жок болсо да жана каалаган жеткиликтүү тармак аркылуу иштейт.</i>',
      '',
      '<b>Операторго эмнени айтуу керек:</b>',
      '1. Так координаттар (кеңдик/узундук) жана бийиктик.',
      '2. Капчыгайдын, чыйырдын аты жана жакынкы багыт.',
      '3. Канча адам, абалы жана кийиминин/чатырынын өңү.',
      '4. Батареяны үнөмдөө: интернетти өчүрүп, GPSти гана калтырыңыз.',
      '',
      '📍 <b>Кеңеш:</b> чатка геолокация (📎 → Геопозиция) жөнөтсөңүз, бот так координаттарды жана 112ге даяр SMS берет.'
    ].join('\n'),
    helpCard: (appBaseUrl) =>
      [
        '❓ <b>AlaToo Guard кантип иштейт</b>',
        '',
        '<b>1. Жакындар үчүн (Dead Man’s Switch):</b>',
        'Турист тоого чыгарда таймерди күйгүзүп, бот шилтемесин жөнөтөт. Өз убагында «Мен түштүм» басылбаса — сервер бот аркылуу авто-тревога, кийим сүрөтүн жана акыркы GPS жөнөтөт.',
        '',
        '<b>2. Туристтер жана гиддер үчүн:</b>',
        '• КРнын 7 облусу боюнча 170+ маршруттун оффлайн картасы',
        '• Чыйырдан четтөө эскертүүсү жана байланыш/баш калка компасы',
        '• SOS режими: 3 кГц ышкырык, экран жаркылдагы жана кыска SMS (&lt;160 белги)',
        '',
        '<b>Буйруктар:</b> /status — маршруттар • /reminders — аба ырайы эскертмелери • /weekend — дем алыш аба ырайы • /sos — 112 жана GPS • /lang — тилди өзгөртүү',
        `🌐 Колдонмо: ${escapeHtml(appBaseUrl)}`
      ].join('\n'),
    locationResult: (lat, lon, dms, smsBody, mapsUrl) =>
      [
        '📍 <b>Координаттарыңыз аныкталды</b>',
        '',
        `Ондук: <code>${lat.toFixed(5)}, ${lon.toFixed(5)}</code>`,
        `ӨКМ үчүн DMS: <code>${escapeHtml(dms)}</code>`,
        `Google Maps: ${escapeHtml(mapsUrl)}`,
        '',
        '💬 <b>112ге / жакындарга жөнөтүүгө даяр SMS:</b>',
        `<code>${escapeHtml(smsBody)}</code>`
      ].join('\n'),
    unknownHint:
      'Мен <b>AlaToo Guard</b> коопсуздук ботумун. Төмөнкү баскычтарды колдонуңуз же /status, /sos, /lang буйруктарын басыңыз.',
    sessionStartedTitle: '🟢 <b>AlaToo Guard — Коопсуздук таймери күйгүзүлдү</b>',
    sessionStartedDesc: 'Өз убагында белги келбесе, сизге автоматтык түрдө тревога жөнөтүлөт.',
    sessionExtendedTitle: '⏳ <b>AlaToo Guard — Кайтуу мөөнөтү узартылды</b>',
    sessionExtendedDesc: 'Турист маршрут боюнча кайтуу убактысын узартты.',
    sessionCheckedInTitle: '✅ <b>AlaToo Guard — Баары жакшы!</b>',
    sessionCheckedInBody: (name) =>
      `👤 <b>${escapeHtml(name)}</b> тоодон аман-эсен түшкөнүн тастыктады.\nКоопсуздук таймери жабылды.`,
    sessionCancelledTitle: '⚪ <b>AlaToo Guard — Таймер жокко чыгарылды</b>',
    sessionCancelledBody: (name) => `👤 <b>${escapeHtml(name)}</b> чыгуу таймерин токтотту.`,
    planOwnHikeInvite: (url) => `🏔 Өз жүрүшүңүздү пландаңыз: ${escapeHtml(url)}`,
    overdueTitle: '🚨 <b>ALATOO GUARD — ТРЕВОГА!</b>',
    overdueSubtitle: 'Турист белгиленген убакта кайтканын билдирген жок (Dead Man’s Switch).',
    overduePhotoCaption: (name) => `📸 Кийим / жабдуу сүрөтү: <b>${escapeHtml(name)}</b>`,
    overdueFooter: '☎️ Адегенде чалып/SMS жазып көрүңүз. Жооп жок болсо — тез <b>112 (ӨКМ КР)</b> номерине чалыңыз!'
  },

  en: {
    langName: 'English',
    langChangedToast: 'Language set to English 🇬🇧',
    langAlreadySetToast: 'Already set to English 🇬🇧',
    statusRefreshedToast: 'Status refreshed ✓',
    updatedAtLabel: '🕒 Updated:',
    btnStatus: '📊 Monitored Hikes',
    btnSos: '🆘 112 / GPS Help',
    btnHelp: '❓ How It Works',
    btnApp: '🌐 Open AlaToo Guard',
    btnChannel: '📢 Channel @alatooguard',
    btnRescueCard: '🗺 Rescue Card',
    btnRefresh: '🔄 Refresh Status',
    btnMaps: '📍 Google Maps',
    btnBackMenu: '⬅️ Main Menu',
    chooseLangPrompt: '🌐 <b>Choose bot language / Выберите язык / Тилди тандаңыз:</b>',
    statusLabels: {
      active: '🟢 Active',
      overdue: '🚨 OVERDUE',
      checked_in: '✅ Checked In Safely',
      cancelled: '⚪ Cancelled'
    },
    welcomeTitle: '🏔 <b>AlaToo Guard Bot</b>',
    welcomeConnected: (handleStr) => `You are connected (${escapeHtml(handleStr)}).`,
    welcomeChatId: (chatId) => `Your Telegram Chat ID: <code>${escapeHtml(chatId)}</code>`,
    welcomeWithUsername: (username, chatId) =>
      `A hiker can now enter your Telegram username <code>@${escapeHtml(username)}</code> (or Chat ID <code>${escapeHtml(chatId)}</code>) in the Safety Timer — if they miss check-in, you will automatically receive an emergency alert and GPS location.\n\nAlternatively, they can share a 1-tap invite link straight from the app.`,
    welcomeNoUsername: (chatId) =>
      `Your Telegram account does not have a public <code>@username</code>, so enter your numeric Chat ID <code>${escapeHtml(chatId)}</code> in the Safety Timer — or ask the hiker to send you the invite link from the app (just tap it once).`,
    welcomeFooter:
      '💡 Tip: Send a Location pin (📎 → Location) to this chat anytime to get DMS coordinates and a 112 SOS SMS payload.',
    watchConnectedTitle: '✅ <b>Rescue Alerts Linked!</b>',
    watchNotFound:
      '⚠️ This tracking link was not found or has expired (7-day retention).\nAsk the hiker to start a new Safety Timer in the app and send a fresh link.',
    groupLabel: 'People in the group',
    hikerLabel: '👤 <b>Hiker:</b>',
    routeLabel: '🏔 <b>Route:</b>',
    deadlineLabel: '⏰ <b>Check-in Deadline:</b>',
    remainingLabel: '⏳ <b>Remaining:</b>',
    overdueByLabel: '🚨 <b>Overdue by:</b>',
    clothingLabel: '🎒 <b>Clothing / Gear:</b>',
    gpsLabel: '📍 <b>Last Known GPS:</b>',
    noCoords: 'none: the phone sent no GPS. The start of the route is on the alarm page',
    watchConnectedDesc:
      'If the hiker does not check in before the deadline, this bot will automatically send you an overdue alert, gear notes, and last GPS location (even if their phone runs out of battery).',
    organizerLabel: '👥 <b>Group organizer:</b>',
    groupWatchConnectedDesc:
      'If the group is not back by then, the bot will send you the alarm with the last position and the page for rescuers. Until an alarm only the organizer and their own contacts see the hike details.',
    statusEmpty:
      '📭 No active or recent hikes linked to your account yet.\n\nTo monitor a hike: ask the hiker to tap “Connect Auto-Alert” in AlaToo Guard and send you the bot link.',
    statusHeader: '📊 <b>Monitored Hikes</b>',
    sosCard: [
      '🆘 <b>KYRGYZSTAN MOUNTAIN EMERGENCY (112)</b>',
      '',
      '☎️ <b>EMERCOM Emergency Number:</b> <code>112</code>',
      '<i>Works without SIM balance and roams on any available cellular tower.</i>',
      '',
      '<b>What to tell the 112 dispatcher:</b>',
      '1. Exact GPS coordinates (lat/lon) &amp; elevation.',
      '2. Gorge / trail name and nearest landmark.',
      '3. Group size, injuries/condition, and jacket/tent colors.',
      '4. Preserve battery: turn off mobile data, keep GPS &amp; low-power on.',
      '',
      '📍 <b>Tip:</b> Send your Location pin (📎 → Location) here to format DMS coordinates &amp; a &lt;160-char SMS.'
    ].join('\n'),
    helpCard: (appBaseUrl) =>
      [
        '❓ <b>How AlaToo Guard Works</b>',
        '',
        '<b>1. For Emergency Contacts (Dead Man’s Switch):</b>',
        'Before hiking, the traveler starts a safety timer and shares this bot link. If they miss their check-in deadline, Cloudflare triggers an automatic alert with route, clothing, photo, and last GPS.',
        '',
        '<b>2. For Hikers &amp; Guides:</b>',
        '• Offline maps covering 170+ trails across all 7 regions of Kyrgyzstan',
        '• Off-trail deviation alert &amp; offline compass to nearest signal/shelter',
        '• OLED SOS screen: 3 kHz rescue whistle, strobe &amp; &lt;160-char SMS generator',
        '',
        '<b>Commands:</b> /status — active hikes • /reminders — weather reminders • /weekend — weekend forecast • /sos — 112 &amp; GPS • /lang — change language',
        `🌐 App: ${escapeHtml(appBaseUrl)}`
      ].join('\n'),
    locationResult: (lat, lon, dms, smsBody, mapsUrl) =>
      [
        '📍 <b>Coordinates Ready</b>',
        '',
        `Decimal: <code>${lat.toFixed(5)}, ${lon.toFixed(5)}</code>`,
        `DMS for Rescue: <code>${escapeHtml(dms)}</code>`,
        `Google Maps: ${escapeHtml(mapsUrl)}`,
        '',
        '💬 <b>Ready-to-send 112 / Family SMS:</b>',
        `<code>${escapeHtml(smsBody)}</code>`
      ].join('\n'),
    unknownHint:
      'I am the automated <b>AlaToo Guard</b> mountain safety bot. Use the buttons below or type /status, /sos, or /lang.',
    sessionStartedTitle: '🟢 <b>AlaToo Guard — Safety Timer Active</b>',
    sessionStartedDesc: 'You will automatically receive an alert if check-in is missed.',
    sessionExtendedTitle: '⏳ <b>AlaToo Guard — Deadline Extended</b>',
    sessionExtendedDesc: 'The hiker extended their check-in deadline on the trail.',
    sessionCheckedInTitle: '✅ <b>AlaToo Guard — All Clear!</b>',
    sessionCheckedInBody: (name) =>
      `👤 <b>${escapeHtml(name)}</b> confirmed safe descent from the trail.\nSafety timer closed.`,
    sessionCancelledTitle: '⚪ <b>AlaToo Guard — Timer Cancelled</b>',
    sessionCancelledBody: (name) => `👤 <b>${escapeHtml(name)}</b> cancelled the hike timer.`,
    planOwnHikeInvite: (url) => `🏔 Plan your own hike: ${escapeHtml(url)}`,
    overdueTitle: '🚨 <b>ALATOO GUARD — EMERGENCY ALERT!</b>',
    overdueSubtitle: 'Hiker missed their scheduled check-in deadline (Dead Man’s Switch).',
    overduePhotoCaption: (name) => `📸 Clothing / gear photo: <b>${escapeHtml(name)}</b>`,
    overdueFooter: '☎️ Try calling or sending SMS first. If unreachable — call <b>112 (EMERCOM KG)</b> immediately!'
  }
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

async function timingSafeEqualStr(a, b) {
  const [hashA, hashB] = await Promise.all([sha256Buffer(a), sha256Buffer(b)]);
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(hashA, hashB);
  }
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

// Keyed with a server secret: a plain SHA-256 of an IPv4 address can be reversed by trying all
// 4 billion addresses, and vote hashes are kept as long as the point.
let ipHashKey = '';

async function getClientIpHash(request, namespace) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return ipHashKey ? await hmacSha256Hex(ipHashKey, `${namespace}:${ip}`) : await sha256Hex(`${namespace}:${ip}`);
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
    // Counted once per sender and window (count goes one past the limit), for the flood alert:
    // a sender that keeps hammering costs no further writes.
    const first = await db
      .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ? AND count = ?')
      .bind(bucketKey, maxCount)
      .run();
    if (first.meta?.changes) await bumpCount(db, 'rate_limited', now);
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

export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripHtmlForPlainFallback(html) {
  return String(html ?? '')
    .replace(/<\/?(?:b|strong|i|em|u|ins|s|strike|del|code|pre|a)(?:\s+[^>]*)?>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

async function callTelegramApi(botToken, method, body) {
  if (!botToken) return { ok: false };
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {})
    });
    const json = await res.json();
    const desc = String(json?.description ?? '');
    if (!json?.ok && !desc.toLowerCase().includes('message is not modified')) {
      console.error(
        JSON.stringify({
          message: 'telegram_api_error',
          method,
          error_code: json?.error_code ?? res.status,
          description: desc || 'Unknown error'
        })
      );
    }
    return json;
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'telegram_api_fetch_error',
        method,
        error: err instanceof Error ? err.message : 'Network error'
      })
    );
    return { ok: false };
  }
}

async function sendTelegramMessageResult(botToken, chatId, htmlText, replyMarkup = undefined, disablePreview = false) {
  if (!botToken || !chatId) return { ok: false, blocked: false };
  const payload = {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: disablePreview
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  let res = await callTelegramApi(botToken, 'sendMessage', payload);
  if (!res?.ok && String(res?.description ?? '').toLowerCase().includes("can't parse entities")) {
    const fallbackPayload = {
      chat_id: chatId,
      text: stripHtmlForPlainFallback(htmlText),
      disable_web_page_preview: disablePreview
    };
    if (replyMarkup) fallbackPayload.reply_markup = replyMarkup;
    res = await callTelegramApi(botToken, 'sendMessage', fallbackPayload);
  }
  return { ok: Boolean(res?.ok), blocked: !res?.ok && Number(res?.error_code) === 403 };
}

async function sendTelegramMessage(botToken, chatId, htmlText, replyMarkup = undefined) {
  return (await sendTelegramMessageResult(botToken, chatId, htmlText, replyMarkup, false)).ok;
}

async function sendTelegramLocation(botToken, chatId, lat, lon) {
  if (!botToken || !chatId || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) {
    return false;
  }
  const res = await callTelegramApi(botToken, 'sendLocation', {
    chat_id: chatId,
    latitude: Number(lat),
    longitude: Number(lon)
  });
  return Boolean(res?.ok);
}

export function parseImageDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  if (!base64Clean || base64Clean.length > 400000) return null;
  try {
    const binStr = atob(base64Clean);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    return { bytes, mimeType, filename: `hiker-gear.${ext}` };
  } catch {
    return null;
  }
}

async function postTelegramPhotoForm(botToken, chatId, parsed, caption, useHtml) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('photo', new Blob([parsed.bytes], { type: parsed.mimeType }), parsed.filename);
  if (caption) {
    form.append('caption', caption);
    if (useHtml) form.append('parse_mode', 'HTML');
  }
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
    method: 'POST',
    body: form
  });
  return await res.json();
}

async function sendTelegramDataUrlPhoto(botToken, chatId, photoDataUrl, htmlCaption = '') {
  if (!botToken || !chatId) return false;
  const parsed = parseImageDataUrl(photoDataUrl);
  if (!parsed) return false;
  try {
    let json = await postTelegramPhotoForm(botToken, chatId, parsed, htmlCaption, Boolean(htmlCaption));
    if (!json?.ok && String(json?.description ?? '').toLowerCase().includes("can't parse entities")) {
      json = await postTelegramPhotoForm(
        botToken,
        chatId,
        parsed,
        stripHtmlForPlainFallback(htmlCaption),
        false
      );
    }
    if (!json?.ok) {
      console.error(
        JSON.stringify({
          message: 'telegram_api_error',
          method: 'sendPhoto',
          error_code: json?.error_code ?? 400,
          description: String(json?.description ?? 'Unknown error')
        })
      );
    }
    return Boolean(json?.ok);
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'telegram_api_fetch_error',
        method: 'sendPhoto',
        error: err instanceof Error ? err.message : 'Network error'
      })
    );
    return false;
  }
}

async function answerTelegramCallback(botToken, callbackQueryId, text = '') {
  if (!botToken || !callbackQueryId) return false;
  const payload = {
    callback_query_id: callbackQueryId,
    show_alert: false
  };
  if (typeof text === 'string' && text.trim().length > 0) {
    payload.text = text.trim().slice(0, 190);
  }
  const res = await callTelegramApi(botToken, 'answerCallbackQuery', payload);
  return Boolean(res?.ok);
}

async function editTelegramMessageText(botToken, chatId, messageId, htmlText, replyMarkup = { inline_keyboard: [] }) {
  if (!botToken || !chatId || !messageId) return { ok: false, notModified: false };
  let res = await callTelegramApi(botToken, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: false,
    reply_markup: replyMarkup
  });
  if (!res?.ok && String(res?.description ?? '').toLowerCase().includes("can't parse entities")) {
    res = await callTelegramApi(botToken, 'editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text: stripHtmlForPlainFallback(htmlText),
      disable_web_page_preview: false,
      reply_markup: replyMarkup
    });
  }
  const notModified = String(res?.description ?? '')
    .toLowerCase()
    .includes('message is not modified');
  return { ok: Boolean(res?.ok), notModified };
}

async function editOrSendTelegramMessage(botToken, chatId, messageId, htmlText, replyMarkup = undefined) {
  if (messageId) {
    const editRes = await editTelegramMessageText(
      botToken,
      chatId,
      messageId,
      htmlText,
      replyMarkup ?? { inline_keyboard: [] }
    );
    if (editRes.ok || editRes.notModified) return true;
  }
  return await sendTelegramMessage(botToken, chatId, htmlText, replyMarkup);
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

/**
 * Synchronizes localized Bot Descriptions, About text, and Commands menu with Telegram Bot API.
 */
async function syncTelegramBotProfile(botToken) {
  if (!botToken) return false;
  const calls = [];
  for (const [langCode, shortDescription] of Object.entries(BOT_PROFILE_SPECS.shortDescriptions)) {
    const payload = { short_description: shortDescription };
    if (langCode) payload.language_code = langCode;
    calls.push(callTelegramApi(botToken, 'setMyShortDescription', payload));
  }
  for (const [langCode, description] of Object.entries(BOT_PROFILE_SPECS.descriptions)) {
    const payload = { description };
    if (langCode) payload.language_code = langCode;
    calls.push(callTelegramApi(botToken, 'setMyDescription', payload));
  }
  for (const [langCode, commands] of Object.entries(BOT_PROFILE_SPECS.commands)) {
    const payload = { commands };
    if (langCode) payload.language_code = langCode;
    calls.push(callTelegramApi(botToken, 'setMyCommands', payload));
  }
  const results = await Promise.all(calls);
  return results.every((r) => Boolean(r?.ok));
}

async function ensureTelegramWebhookAllowedUpdates(botToken, env) {
  if (!botToken) {
    return {
      webhookOk: false,
      allowedUpdates: [],
      pendingUpdateCount: 0,
      lastErrorMessage: null
    };
  }
  let info = await callTelegramApi(botToken, 'getWebhookInfo', {});
  const allowed = info?.result?.allowed_updates;
  const hasAll =
    Boolean(info?.result?.url) &&
    Array.isArray(allowed) &&
    allowed.includes('message') &&
    allowed.includes('callback_query');

  if (!hasAll) {
    const secretToken = (await hmacSha256Hex(botToken, 'alatoo-tg-webhook-v1')).slice(0, 48);
    const webhookOrigin = env.WEBHOOK_ORIGIN || 'https://alatoo-guard-api.hatakasichess.workers.dev';
    const webhookUrl = `${webhookOrigin}/api/telegram/webhook`;
    await callTelegramApi(botToken, 'setWebhook', {
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false
    });
    info = await callTelegramApi(botToken, 'getWebhookInfo', {});
  }

  return {
    webhookOk: Boolean(info?.result?.url),
    allowedUpdates: Array.isArray(info?.result?.allowed_updates) ? info.result.allowed_updates : [],
    pendingUpdateCount: Number(info?.result?.pending_update_count ?? 0),
    lastErrorMessage: info?.result?.last_error_message ?? null
  };
}

async function resolveTelegramChatId(db, contactChannel) {
  const parsed = parseTelegramHandleInput(contactChannel);
  if (parsed.kind === 'chat_id') return parsed.chatId;
  if (parsed.kind === 'username') {
    const row = await db
      .prepare('SELECT chat_id FROM telegram_subscribers WHERE username_lower = ?')
      .bind(parsed.usernameLower)
      .first();
    return row?.chat_id ?? null;
  }
  return null;
}

async function getSubscriberLang(db, chatId, fallback = 'ru') {
  if (!chatId) return normalizeLang(fallback);
  try {
    const row = await db
      .prepare('SELECT lang FROM telegram_subscribers WHERE chat_id = ?')
      .bind(String(chatId))
      .first();
    if (row?.lang) return normalizeLang(row.lang);
  } catch {
    // Fallback gracefully if column lookup fails
  }
  return normalizeLang(fallback);
}

export function buildLanguageSelectorRow(activeLang = 'ru', screen = 'home') {
  const l = normalizeLang(activeLang);
  const safeScreen = typeof screen === 'string' && screen.length <= 54 ? screen : 'home';
  const buttons = [
    { code: 'ky', flag: '🇰🇬 КЫР' },
    { code: 'ru', flag: '🇷🇺 РУС' },
    { code: 'en', flag: '🇬🇧 ENG' }
  ];
  return buttons.map(({ code, flag }) => ({
    text: code === l ? `• ${flag} •` : flag,
    callback_data: `lang:${code}:${safeScreen}`
  }));
}

export function buildMainMenuMarkup(lang, appBaseUrl) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const dloc = DIGEST_I18N[l];
  return {
    inline_keyboard: [
      [
        { text: loc.btnStatus, callback_data: 'menu:status' },
        { text: loc.btnSos, callback_data: 'menu:sos' }
      ],
      [
        { text: loc.btnHelp, callback_data: 'menu:help' },
        { text: loc.btnApp, url: appBaseUrl }
      ],
      [{ text: dloc.btnMenu, callback_data: 'wd:open' }],
      [{ text: loc.btnChannel, url: 'https://t.me/alatooguard' }],
      buildLanguageSelectorRow(l, 'home')
    ]
  };
}

export function buildSubScreenMarkup(lang, screen, appBaseUrl) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  return {
    inline_keyboard: [
      [
        { text: loc.btnApp, url: appBaseUrl },
        { text: loc.btnChannel, url: 'https://t.me/alatooguard' }
      ],
      [{ text: loc.btnBackMenu, callback_data: 'menu:home' }],
      buildLanguageSelectorRow(l, screen)
    ]
  };
}

/** limited: the token is the group's code, which opens no rescue page. */
export function buildWatchKeyboard(lang, token, appBaseUrl, includeMenuButton = false, limited = false) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const langScreen = token && token.length <= 50 ? `w:${token}` : 'status';
  const rows = [
    [
      ...(limited ? [] : [{ text: loc.btnRescueCard, url: `${appBaseUrl}/#/rescue/${token}` }]),
      { text: loc.btnRefresh, callback_data: `watch_chk:${token}` }
    ],
    buildLanguageSelectorRow(l, langScreen)
  ];
  if (includeMenuButton) {
    rows.push([{ text: loc.btnBackMenu, callback_data: 'menu:home' }]);
  }
  return { inline_keyboard: rows };
}

export function buildWelcomeMessage({ lang, usernameLower, chatId }) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const handleStr = usernameLower ? `@${usernameLower}` : `Chat ID ${chatId}`;
  const instr = usernameLower
    ? loc.welcomeWithUsername(usernameLower, chatId)
    : loc.welcomeNoUsername(chatId);

  return [
    loc.welcomeTitle,
    loc.welcomeConnected(handleStr),
    loc.welcomeChatId(chatId),
    '',
    instr,
    '',
    loc.welcomeFooter
  ].join('\n');
}

export function buildWatchConnectedMessage({ lang, session, token, appBaseUrl, now = Date.now(), viaGroup = false }) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const routeLabel = resolveRouteLabel(session.route_id, session.route_name);
  const remainingMs = Number(session.deadline_at) - now;
  const timeRow =
    remainingMs >= 0
      ? `${loc.remainingLabel} ${escapeHtml(formatDurationShort(remainingMs, l))}`
      : `${loc.overdueByLabel} ${escapeHtml(formatDurationShort(remainingMs, l))}`;

  if (viaGroup) {
    return [
      loc.watchConnectedTitle,
      '',
      `${loc.organizerLabel} ${escapeHtml(firstName(session.hiker_name))}`,
      `${loc.routeLabel} ${escapeHtml(routeLabel)}`,
      `${loc.deadlineLabel} ${escapeHtml(formatDeadlineBishkek(session.deadline_at))}`,
      timeRow,
      '',
      loc.groupWatchConnectedDesc
    ].join('\n');
  }

  return [
    loc.watchConnectedTitle,
    '',
    `${loc.hikerLabel} ${escapeHtml(session.hiker_name)}`,
    `${loc.routeLabel} ${escapeHtml(routeLabel)}`,
    `${loc.deadlineLabel} ${escapeHtml(formatDeadlineBishkek(session.deadline_at))}`,
    timeRow,
    `${loc.clothingLabel} ${escapeHtml(session.clothing_desc || '—')}`,
    '',
    loc.watchConnectedDesc,
    `🔗 ${appBaseUrl}/#/rescue/${token}`
  ].join('\n');
}

export function buildOverdueTelegramAlert(row, appBaseUrl, lang = 'ru') {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const routeLabel = resolveRouteLabel(row.route_id, row.route_name);
  const rescueUrl = `${appBaseUrl}/#/rescue/${row.rescue_token}`;
  const hasCoords = row.last_lat !== null && row.last_lon !== null;
  const coordsLine = hasCoords
    ? `<code>${Number(row.last_lat).toFixed(5)}, ${Number(row.last_lon).toFixed(5)}</code> (<a href="https://maps.google.com/?q=${row.last_lat},${row.last_lon}">Google Maps</a>)`
    : loc.noCoords;

  return [
    loc.overdueTitle,
    loc.overdueSubtitle,
    '',
    `${loc.hikerLabel} ${escapeHtml(row.hiker_name)}`,
    ...(row.group_size > 1 ? [`👥 <b>${loc.groupLabel}:</b> ${row.group_size}`] : []),
    `${loc.routeLabel} ${escapeHtml(routeLabel)}`,
    `${loc.deadlineLabel} ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}`,
    `${loc.clothingLabel} ${escapeHtml(row.clothing_desc || '—')}`,
    `${loc.gpsLabel} ${coordsLine}`,
    '',
    `🔗 <b>${loc.btnRescueCard}:</b>`,
    `${rescueUrl}`,
    '',
    loc.overdueFooter
  ].join('\n');
}

export function buildOverdueReplyMarkup(row, appBaseUrl, lang = 'ru') {
  const loc = BOT_I18N[normalizeLang(lang)];
  const rowButtons = [{ text: loc.btnRescueCard, url: `${appBaseUrl}/#/rescue/${row.rescue_token}` }];
  if (row.last_lat !== null && row.last_lon !== null) {
    rowButtons.push({
      text: loc.btnMaps,
      url: `https://maps.google.com/?q=${row.last_lat},${row.last_lon}`
    });
  }
  return { inline_keyboard: [rowButtons, [ackButton(normalizeLang(lang), row.rescue_token)]] };
}

export function buildLocationReplyMessage(lat, lon, lang, appBaseUrl) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const dms = formatDMS(lat, lon);
  const mapsUrl = `https://maps.google.com/?q=${lat.toFixed(5)},${lon.toFixed(5)}`;
  const smsBody = `SOS! LOC ${lat.toFixed(5)},${lon.toFixed(5)} HELP 112 ${mapsUrl}`;
  const markup = {
    inline_keyboard: [
      [
        { text: loc.btnMaps, url: mapsUrl },
        { text: loc.btnApp, url: appBaseUrl }
      ],
      [{ text: loc.btnBackMenu, callback_data: 'menu:home' }]
    ]
  };
  return {
    text: loc.locationResult(lat, lon, dms, smsBody, mapsUrl),
    markup
  };
}

export function buildStatusSummary(rows, lang, appBaseUrl, now = Date.now(), watchToken = null) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];
  const langScreen = watchToken && watchToken.length <= 50 ? `w:${watchToken}` : 'status';
  const refreshedLine = `${loc.updatedAtLabel} <code>${escapeHtml(formatTimeBishkekWithSeconds(now))}</code>`;

  if (!rows || rows.length === 0) {
    return {
      text: `${loc.statusEmpty}\n\n${refreshedLine}`,
      markup: {
        inline_keyboard: [
          [{ text: loc.btnApp, url: appBaseUrl }],
          [
            { text: loc.btnRefresh, callback_data: 'menu:status' },
            { text: loc.btnBackMenu, callback_data: 'menu:home' }
          ],
          buildLanguageSelectorRow(l, langScreen)
        ]
      }
    };
  }

  const lines = [loc.statusHeader, ''];
  const buttons = [];

  for (const row of rows) {
    const effectiveStatus =
      row.status === 'active' && now > Number(row.deadline_at) ? 'overdue' : row.status;
    const statusBadge = loc.statusLabels[effectiveStatus] ?? effectiveStatus;
    const routeLabel = resolveRouteLabel(row.route_id, row.route_name);
    const remainingMs = Number(row.deadline_at) - now;
    // Watching with the group's code: details only once the alarm is due.
    if (row.via_group && effectiveStatus !== 'overdue') {
      lines.push(
        `${statusBadge} — ${loc.organizerLabel} <b>${escapeHtml(firstName(row.hiker_name))}</b>`,
        `🏔 ${escapeHtml(routeLabel)}`,
        `⏰ ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}` +
          (effectiveStatus === 'active' ? ` (${escapeHtml(formatDurationShort(remainingMs, l))})` : ''),
        ''
      );
      continue;
    }
    const gpsText =
      row.last_lat !== null && row.last_lon !== null
        ? `<a href="https://maps.google.com/?q=${row.last_lat},${row.last_lon}">${Number(row.last_lat).toFixed(5)}, ${Number(row.last_lon).toFixed(5)}</a>`
        : loc.noCoords;

    lines.push(
      `${statusBadge} — <b>${escapeHtml(row.hiker_name)}</b>`,
      `🏔 ${escapeHtml(routeLabel)}`,
      `⏰ ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}` +
        (effectiveStatus === 'active'
          ? ` (${escapeHtml(formatDurationShort(remainingMs, l))})`
          : ''),
      `🎒 ${escapeHtml(row.clothing_desc || '—')}`,
      `📍 ${gpsText}`,
      ''
    );
  }

  lines.push(refreshedLine);

  const primary = rows[0];
  const primaryOverdue = primary.status === 'overdue' || (primary.status === 'active' && now > Number(primary.deadline_at));
  const primaryLimited = Boolean(primary.via_group) && !primaryOverdue;
  buttons.push([
    ...(primaryLimited ? [] : [{ text: loc.btnRescueCard, url: `${appBaseUrl}/#/rescue/${primary.rescue_token}` }]),
    { text: loc.btnRefresh, callback_data: watchToken ? `watch_chk:${watchToken}` : 'menu:status' }
  ]);
  buttons.push([{ text: loc.btnBackMenu, callback_data: 'menu:home' }]);
  buttons.push(buildLanguageSelectorRow(l, langScreen));

  return {
    text: lines.join('\n').trim(),
    markup: { inline_keyboard: buttons }
  };
}

async function renderBotScreen({
  screen,
  extraToken,
  lang,
  usernameLower,
  chatId,
  db,
  appBaseUrl,
  now
}) {
  const l = normalizeLang(lang);
  const loc = BOT_I18N[l];

  if (screen === 'sos') {
    return {
      text: loc.sosCard,
      markup: buildSubScreenMarkup(l, 'sos', appBaseUrl)
    };
  }

  if (screen === 'help') {
    return {
      text: loc.helpCard(appBaseUrl),
      markup: buildSubScreenMarkup(l, 'help', appBaseUrl)
    };
  }

  if (screen === 'w' && extraToken) {
    await ensureGroupSize(db);
    const session = await db
      .prepare(
        `SELECT rescue_token, route_id, route_name, hiker_name, clothing_desc, status,
                deadline_at, last_lat, last_lon
         FROM safety_sessions
         WHERE (rescue_token = ? OR group_token = ?) AND expires_at > ?`
      )
      .bind(extraToken, extraToken, now)
      .first();

    if (session) {
      const viaGroup = session.rescue_token !== extraToken;
      return buildStatusSummary([{ ...session, via_group: viaGroup ? 1 : 0 }], l, appBaseUrl, now, extraToken);
    }
    return {
      text: loc.watchNotFound,
      markup: buildMainMenuMarkup(l, appBaseUrl)
    };
  }

  if (screen === 'status') {
    const rows = await fetchLinkedSessions(db, chatId, now);
    return buildStatusSummary(rows, l, appBaseUrl, now, null);
  }

  let effectiveUsername = usernameLower || null;
  if (!effectiveUsername && chatId) {
    const subRow = await db
      .prepare('SELECT username_lower FROM telegram_subscribers WHERE chat_id = ?')
      .bind(String(chatId))
      .first();
    effectiveUsername = subRow?.username_lower || null;
  }

  return {
    text: buildWelcomeMessage({
      lang: l,
      usernameLower: effectiveUsername,
      chatId
    }),
    markup: buildMainMenuMarkup(l, appBaseUrl)
  };
}

async function handleGetConfig(request, env, url) {
  const telegramConfigured = Boolean(env.TELEGRAM_BOT_TOKEN);
  const botUsername = telegramConfigured
    ? await getTelegramBotUsername(env.TELEGRAM_BOT_TOKEN)
    : null;

  let profileSynced = false;
  let webhookDiag = null;
  if (telegramConfigured && url.searchParams.get('syncBotProfile') === '1') {
    const now = Date.now();
    const ipHash = await getClientIpHash(request, 'alatoo-sync-profile-v1');
    const rl = await consumeRateLimit(env.DB, `syncprof:${ipHash}`, 10, 3600 * 1000, now);
    if (rl.allowed) {
      profileSynced = await syncTelegramBotProfile(env.TELEGRAM_BOT_TOKEN);
      webhookDiag = await ensureTelegramWebhookAllowedUpdates(env.TELEGRAM_BOT_TOKEN, env);
    }
  }

  return jsonResponse(request, {
    ok: true,
    cloudEnabled: true,
    telegramConfigured,
    emailAlerts: Boolean(env.RESEND_API_KEY),
    botUsername,
    ...(url.searchParams.get('syncBotProfile') === '1'
      ? { profileSynced, ...(webhookDiag || {}) }
      : {})
  });
}

async function handleCreateSession(request, env, ctx) {
  const body = await request.json();
  const id = String(body.id ?? '').trim();
  const editSecret = String(body.editSecret ?? '').trim();
  const rescueToken = String(body.rescueToken ?? '').trim();
  const routeId = String(body.routeId ?? '').trim();
  // The group's invite code: opens the limited group view, never the rescue page.
  const groupToken = body.groupToken == null ? null : String(body.groupToken).trim();
  if (groupToken !== null && (!/^[A-Za-z0-9_-]{12,64}$/.test(groupToken) || groupToken === rescueToken)) {
    return jsonResponse(request, { ok: false, error: 'Invalid group token' }, 400);
  }
  const groupSize = body.groupSize ?? 1;
  if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > 30) {
    return jsonResponse(request, { ok: false, error: 'Invalid group size' }, 400);
  }
  const routeName = String(body.routeName ?? '').trim().slice(0, 160);
  const lang = normalizeLang(body.lang, 'ru');
  const hikerName = String(body.hikerName ?? '').trim().slice(0, 120);
  const contactName = String(body.contactName ?? '').trim().slice(0, 120);
  const contactChannel = String(body.contactChannel ?? '').trim().slice(0, 120);
  const clothingDesc = String(body.clothingDesc ?? '').trim().slice(0, 500);
  const deadlineAt = Number(body.deadlineAt);
  const photoDataUrl =
    typeof body.photoDataUrl === 'string' &&
    body.photoDataUrl.length <= 350000 &&
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(body.photoDataUrl)
      ? body.photoDataUrl
      : null;

  if (!id || !editSecret || !rescueToken || !routeId || !hikerName || !contactName || !Number.isFinite(deadlineAt)) {
    return jsonResponse(request, { ok: false, error: 'Missing required fields' }, 400);
  }
  // The rescue link is the only key to the page with the hiker's position and photo: no short or odd tokens.
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(rescueToken) || id.length > 64 || editSecret.length < 8 || editSecret.length > 200) {
    return jsonResponse(request, { ok: false, error: 'Invalid session ids' }, 400);
  }

  const now = Date.now();
  // A deadline in the past would raise the alarm at once; more than the session's 7 days never fires.
  if (deadlineAt < now - 10 * 60_000 || deadlineAt > now + 7 * 24 * 3600 * 1000) {
    return jsonResponse(request, { ok: false, error: 'Deadline out of range' }, 400);
  }
  const ipHash = await getClientIpHash(request, 'alatoo-rl-v1');
  const rl = await consumeRateLimit(env.DB, `session:${ipHash}`, 50, 3600 * 1000, now);
  if (!rl.allowed) {
    return jsonResponse(
      request,
      { ok: false, error: 'Too many sessions created. Try again later.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  // Photos are most of the database's size. The app sends about 70 KB; the cap keeps a flood of
  // 350 KB ones from filling the database, which would stop every new timer. Over the cap the timer
  // still starts, without the photo (the hiker's phone keeps it).
  let storedPhoto = photoDataUrl;
  if (storedPhoto) {
    const perIp = await consumeRateLimit(env.DB, `photo:${ipHash}`, PHOTOS_PER_IP_PER_DAY, DAY_MS, now);
    const overall = perIp.allowed ? await consumeRateLimit(env.DB, 'photo:all', PHOTOS_PER_DAY, DAY_MS, now) : perIp;
    if (!overall.allowed) storedPhoto = null;
  }

  const expiresAt = now + 7 * 24 * 3600 * 1000;
  const editSecretHash = await sha256Hex(editSecret);
  // A contact named by @username or chat id is only invited: they become a recipient once they
  // accept in the bot (or open the watch link the hiker sends them).
  const invitedChatId = await resolveTelegramChatId(env.DB, contactChannel);
  const telegramChatId = null;

  const lastLat = typeof body.lastLat === 'number' && Number.isFinite(body.lastLat) ? body.lastLat : null;
  const lastLon = typeof body.lastLon === 'number' && Number.isFinite(body.lastLon) ? body.lastLon : null;
  const lastAlt = typeof body.lastAlt === 'number' && Number.isFinite(body.lastAlt) ? body.lastAlt : null;

  await ensureGroupSize(env.DB);
  await env.DB.prepare(
    `INSERT INTO safety_sessions (
      id, edit_secret_hash, rescue_token, route_id, route_name, lang, hiker_name, contact_name,
      contact_channel, telegram_chat_id, clothing_desc, photo_data_url, status,
      deadline_at, last_lat, last_lon, last_alt, last_updated_at, expires_at, created_at, group_size, group_token
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      editSecretHash,
      rescueToken,
      routeId,
      routeName,
      lang,
      hikerName,
      contactName,
      contactChannel,
      telegramChatId,
      clothingDesc,
      storedPhoto,
      deadlineAt,
      lastLat,
      lastLon,
      lastAlt,
      now,
      expiresAt,
      now,
      groupSize,
      groupToken
    )
    .run();
  await bumpCount(env.DB, 'timer_started', now);

  let invited = false;
  if (env.TELEGRAM_BOT_TOKEN && invitedChatId) {
    // At most 3 invitations a day to one person, whoever sends them.
    const inviteRl = await consumeRateLimit(env.DB, `invite:${invitedChatId}`, 3, 24 * 3600 * 1000, now);
    if (inviteRl.allowed) {
      invited = true;
      const recipientLang = await getSubscriberLang(env.DB, invitedChatId, lang);
      const tx = CONSENT_I18N[recipientLang] ?? CONSENT_I18N.ru;
      const text = tx.invite(
        escapeHtml(hikerName),
        escapeHtml(resolveRouteLabel(routeId, routeName)),
        escapeHtml(formatDeadlineBishkek(deadlineAt))
      );
      ctx.waitUntil(
        sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, invitedChatId, text, {
          inline_keyboard: [[{ text: tx.btnAccept, callback_data: `watch_ok:${rescueToken}` }]]
        })
      );
    }
  }

  return jsonResponse(request, {
    ok: true,
    telegramLinked: Boolean(telegramChatId),
    invited,
    ...(photoDataUrl && !storedPhoto ? { photoStored: false } : {})
  });
}

export const TEST_ALERT_I18N = {
  ky: (hiker, route, deadline) =>
    [
      '🧪 <b>ТЕКШЕРҮҮ — баары жакшы</b>',
      `${hiker} «${route}» маршрутуна чыгар алдында байланышты текшерип жатат. Бул тревога эмес.`,
      `Эгер ${hiker} ${deadline} чейин белги бербесе, бул жерге маршрут жана акыркы координаттар менен чыныгы тревога келет.`
    ].join('\n'),
  ru: (hiker, route, deadline) =>
    [
      '🧪 <b>ПРОВЕРКА — всё в порядке</b>',
      `${hiker} проверяет связь перед походом по маршруту «${route}». Это не тревога.`,
      `Если ${hiker} не отметится до ${deadline}, сюда придёт настоящая тревога с маршрутом и последними координатами.`
    ].join('\n'),
  en: (hiker, route, deadline) =>
    [
      '🧪 <b>TEST — all is well</b>',
      `${hiker} is checking the connection before the hike on "${route}". This is not an alarm.`,
      `If ${hiker} does not check in by ${deadline}, a real alarm with the route and last position will come here.`
    ].join('\n')
};

/**
 * "Check the connection" from the running timer: sends the contact a clearly marked test message,
 * so the hiker knows before setting off that the alarm will reach someone. 3 per hour per timer.
 */
async function handleTestAlert(request, env, sessionId) {
  const providedSecret = request.headers.get('X-Edit-Secret') ?? '';
  const row = await env.DB.prepare('SELECT * FROM safety_sessions WHERE id = ?').bind(sessionId).first();
  if (!row || !providedSecret) {
    return jsonResponse(request, { ok: false, error: 'Session not found' }, 404);
  }
  if (!(await timingSafeEqualStr(await sha256Hex(providedSecret), row.edit_secret_hash))) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401);
  }
  const watchers = await listWatcherEntries(env.DB, row);
  if (watchers.length === 0 || !env.TELEGRAM_BOT_TOKEN) {
    return jsonResponse(request, { ok: false, error: 'not_linked' }, 409);
  }
  const now = Date.now();
  const rl = await consumeRateLimit(env.DB, `testalert:${sessionId}`, 3, 3600 * 1000, now);
  if (!rl.allowed) {
    return jsonResponse(request, { ok: false, error: 'rate_limited' }, 429, { 'Retry-After': String(rl.retryAfterSec) });
  }
  let reached = 0;
  for (const { chatId, viaGroup } of watchers) {
    const lang = await getSubscriberLang(env.DB, chatId, row.lang);
    const text = TEST_ALERT_I18N[lang](
      escapeHtml(viaGroup ? firstName(row.hiker_name) : row.hiker_name),
      escapeHtml(resolveRouteLabel(row.route_id, row.route_name)),
      escapeHtml(formatDeadlineBishkek(row.deadline_at))
    );
    if (await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, text)) reached++;
  }
  const delivered = reached > 0;
  return jsonResponse(request, { ok: delivered, delivered, reached, of: watchers.length }, delivered ? 200 : 502);
}

/** The hiker's own bot link code (POST /api/sessions/:id/hiker-link, edit secret required). */
async function handleHikerLink(request, env, sessionId) {
  const providedSecret = request.headers.get('X-Edit-Secret') ?? '';
  const row = await env.DB.prepare('SELECT id, edit_secret_hash FROM safety_sessions WHERE id = ?').bind(sessionId).first();
  if (!row || !providedSecret) {
    return jsonResponse(request, { ok: false, error: 'Session not found' }, 404);
  }
  if (!(await timingSafeEqualStr(await sha256Hex(providedSecret), row.edit_secret_hash))) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401);
  }
  return jsonResponse(request, { ok: true, code: await hikerLinkCode(env.DB, sessionId) });
}

/** "I am back" or "hike cancelled" to one chat; resolves to { ok, blocked }. */
async function sendEndNotice(env, row, { chatId, viaGroup, status }) {
  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
  const loc = BOT_I18N[await getSubscriberLang(env.DB, chatId, row.lang)];
  // A group member's relatives know the organizer by first name only and get no rescue page.
  const name = viaGroup ? firstName(row.hiker_name) : row.hiker_name;
  const back = status === 'checked_in';
  const msg = [
    back ? loc.sessionCheckedInTitle : loc.sessionCancelledTitle,
    back ? loc.sessionCheckedInBody(name) : loc.sessionCancelledBody(name),
    `${loc.routeLabel} ${escapeHtml(resolveRouteLabel(row.route_id, row.route_name))}`,
    '',
    loc.planOwnHikeInvite(`${appBaseUrl.replace(/\/+$/, '')}/?ref=contact`)
  ].join('\n');
  return sendTelegramMessageResult(env.TELEGRAM_BOT_TOKEN, chatId, msg);
}

/**
 * Tells everyone watching a timer that the hiker checked in, cancelled or extended the deadline.
 * Used by the app (PATCH) and by the hiker's buttons in the bot.
 */
async function notifySessionChange(env, ctx, row, nextStatus, nextDeadline) {
  if (!env.TELEGRAM_BOT_TOKEN) return;
  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
  const routeLabel = resolveRouteLabel(row.route_id, row.route_name);
  const ended = (nextStatus === 'checked_in' || nextStatus === 'cancelled') && row.status !== nextStatus;
  for (const { chatId, viaGroup } of await listWatcherEntries(env.DB, row)) {
    if (ended) {
      const notice = { sessionId: row.id, chatId, viaGroup, status: nextStatus };
      ctx.waitUntil(sendOrQueueEndNotice(env.DB, notice, Date.now(), () => sendEndNotice(env, row, notice)));
      continue;
    }
    const recipientLang = await getSubscriberLang(env.DB, chatId, row.lang);
    const loc = BOT_I18N[recipientLang];
    // A group member's relatives know the organizer by first name only and get no rescue page.
    const name = viaGroup ? firstName(row.hiker_name) : row.hiker_name;
    if (nextStatus === 'active' && nextDeadline > Number(row.deadline_at) + 60000) {
      const msg = [
        loc.sessionExtendedTitle,
        `${viaGroup ? loc.organizerLabel : loc.hikerLabel} ${escapeHtml(name)}`,
        `${loc.routeLabel} ${escapeHtml(routeLabel)}`,
        `${loc.deadlineLabel} ${escapeHtml(formatDeadlineBishkek(nextDeadline))}`,
        '',
        loc.sessionExtendedDesc
      ].join('\n');
      ctx.waitUntil(
        sendTelegramMessage(
          env.TELEGRAM_BOT_TOKEN,
          chatId,
          msg,
          viaGroup
            ? row.group_token ? buildWatchKeyboard(recipientLang, row.group_token, appBaseUrl, false, true) : undefined
            : buildWatchKeyboard(recipientLang, row.rescue_token, appBaseUrl, false)
        )
      );
    }
  }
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
  // Only what the phone sent is written: the cron or the bot may have changed the status since the row
  // was read, and a position update must not put 'active' back over 'overdue' or 'checked_in'.
  const sentStatus = allowedStatuses.has(body.status) ? body.status : null;
  const sentDeadline = Number.isFinite(body.deadlineAt) ? body.deadlineAt : null;

  await env.DB.prepare(
    `UPDATE safety_sessions
     SET status = COALESCE(?, status), deadline_at = COALESCE(?, deadline_at), last_lat = ?, last_lon = ?, last_alt = ?, last_updated_at = ?
     WHERE id = ?`
  )
    .bind(sentStatus, sentDeadline, nextLat, nextLon, nextAlt, now, sessionId)
    .run();
  if (nextStatus === 'checked_in' && row.status !== 'checked_in') await bumpCount(env.DB, 'timer_checked_in', now);

  await notifySessionChange(env, ctx, row, nextStatus, nextDeadline);

  return jsonResponse(request, { ok: true });
}

async function handleGetGroup(request, env, token) {
  const now = Date.now();
  const ip = await getClientIpHash(request, 'alatoo-rl-v1');
  const limit = await consumeRateLimit(env.DB, `group:${ip}`, 60, 60_000, now);
  if (!limit.allowed) {
    return jsonResponse(request, { ok: false }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  await ensureGroupSize(env.DB);
  // Invites sent before the group had its own code carried the rescue token.
  const row = await env.DB.prepare(
    `SELECT route_id, route_name, hiker_name, deadline_at, status FROM safety_sessions
     WHERE (group_token = ? OR (group_token IS NULL AND rescue_token = ?)) AND expires_at > ?`
  ).bind(token, token, now).first();
  if (!row) return jsonResponse(request, { ok: false }, 404);

  return jsonResponse(request, {
    ok: true,
    session: {
      routeId: row.route_id,
      routeName: row.route_name,
      organizer: firstName(row.hiker_name),
      deadlineAt: row.deadline_at,
      status: row.status === 'active' && now > row.deadline_at ? 'overdue' : row.status
    }
  }, 200, { 'Cache-Control': 'no-store' });
}

async function handleGetRescue(request, env, token) {
  const now = Date.now();
  // The page polls every 15 s; several rescuers behind one mobile operator's address still fit.
  const ip = await getClientIpHash(request, 'alatoo-rl-v1');
  const limit = await consumeRateLimit(env.DB, `rescue:${ip}`, 120, 60_000, now);
  if (!limit.allowed) {
    return jsonResponse(request, { ok: false }, 429, { 'Retry-After': String(limit.retryAfterSec) });
  }
  await ensureGroupSize(env.DB);
  const row = await env.DB.prepare(
    `SELECT id, rescue_token, group_size, route_id, route_name, hiker_name, contact_name, telegram_chat_id,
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
  const watchers = await listWatchers(env.DB, row);
  const hiker = await getHiker(env.DB, row.id);
  // Back home (or called off): the link stays valid for the week, but no longer shows where the
  // hiker was, what they wear or their photo. Nobody needs them to find a person who is safe.
  const finished = effectiveStatus === 'checked_in' || effectiveStatus === 'cancelled';

  return jsonResponse(
    request,
    {
      ok: true,
      session: {
        id: row.id,
        token: row.rescue_token,
        groupSize: row.group_size ?? 1,
        routeId: row.route_id,
        routeName: row.route_name || undefined,
        hikerName: row.hiker_name,
        contactName: finished ? '' : row.contact_name,
        clothingDesc: finished ? '' : row.clothing_desc,
        photoDataUrl: finished ? null : row.photo_data_url,
        status: effectiveStatus,
        deadlineAt: row.deadline_at,
        createdAt: row.created_at,
        lastLat: finished ? null : row.last_lat,
        lastLon: finished ? null : row.last_lon,
        lastAlt: finished ? null : row.last_alt,
        lastUpdatedAt: finished ? null : row.last_updated_at,
        telegramLinked: watchers.length > 0,
        watchers: watchers.length,
        hikerLinked: Boolean(hiker?.chat_id)
      }
    },
    200,
    { 'Cache-Control': 'no-store' }
  );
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

  const setJson = await callTelegramApi(env.TELEGRAM_BOT_TOKEN, 'setWebhook', {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query']
  });
  const profileSynced = await syncTelegramBotProfile(env.TELEGRAM_BOT_TOKEN);
  const botUsername = await getTelegramBotUsername(env.TELEGRAM_BOT_TOKEN);

  return jsonResponse(request, {
    ok: Boolean(setJson.ok),
    botUsername,
    webhookSet: Boolean(setJson.ok),
    profileSynced,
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

const CLIENT_ERROR_FIELDS = {
  kind: 20,
  message: 300,
  stack: 1500,
  version: 20,
  platform: 10,
  lang: 5,
  screen: 80,
  ua: 200
};

/**
 * Validates a client error report: known string fields only, length-capped. Returns null when
 * the body is not a report. The app already removes personal data before sending.
 */
export function parseClientErrorReport(body) {
  if (!body || typeof body !== 'object' || typeof body.message !== 'string' || !body.message.trim()) {
    return null;
  }
  const report = {};
  for (const [field, max] of Object.entries(CLIENT_ERROR_FIELDS)) {
    const value = body[field];
    report[field] = typeof value === 'string' ? value.slice(0, max) : '';
  }
  return report;
}

export function buildClientErrorAlert(report) {
  const firstFrames = report.stack.split('\n').slice(0, 4).join('\n');
  return [
    '<b>AlaToo Guard: ошибка в приложении</b>',
    `<code>${escapeHtml(report.message)}</code>`,
    firstFrames ? `<code>${escapeHtml(firstFrames)}</code>` : '',
    escapeHtml(
      `${report.platform || '?'} · версия ${report.version || '?'} · ${report.lang || '?'} · ${report.screen || '#/'}`
    ),
    `<i>${escapeHtml(report.ua)}</i>`
  ]
    .filter(Boolean)
    .join('\n');
}

/** Worker helpers handed to routeChecks.js (it cannot import them back without a cycle). */
function routeCheckDeps() {
  return {
    jsonResponse,
    getClientIpHash,
    consumeRateLimit,
    bumpCount,
    escapeHtml,
    sendTelegramMessage,
    answerTelegramCallback,
    editTelegramMessageText,
    timingSafeEqualStr
  };
}

const PING_PLATFORMS = ['web', 'android', 'ios'];
const PING_LANGS = ['ky', 'ru', 'en'];
/** Where an opening came from (?ref= on the link): the bot to a contact, the weekend digest, a route page. */
export const PING_REFS = ['contact', 'digest', 'page'];

/**
 * POST /api/ping: the app says once a day that it was opened, with its platform and language.
 * Nothing else is sent or kept: no device id, no coordinates, and the IP only as a rate-limit hash.
 * The cap per IP is generous because many phones in Kyrgyzstan share one mobile-network IP.
 */
async function handlePing(request, env) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const platform = PING_PLATFORMS.includes(body?.platform) ? body.platform : null;
  if (!platform) {
    return jsonResponse(request, { ok: false, error: 'Invalid ping' }, 400);
  }
  const lang = PING_LANGS.includes(body?.lang) ? body.lang : null;
  // Optional event instead of the daily opening, also at most once a day per device:
  // a GPS track started (a hike), a track resumed after the app was closed mid-recording, or the
  // app opened from a link with ?ref=.
  let event = null;
  if (body?.event === 'track_started' || body?.event === 'track_resumed') event = body.event;
  else if (body?.event === 'ref' && PING_REFS.includes(body?.ref)) event = `open_ref_${body.ref}`;
  else if (body?.event !== undefined) return jsonResponse(request, { ok: false, error: 'Invalid ping' }, 400);
  const now = Date.now();
  const ipHash = await getClientIpHash(request, 'alatoo-ping-v1');
  const perIp = await consumeRateLimit(env.DB, `ping-ip:${ipHash}`, 200, 24 * 3600 * 1000, now);
  if (perIp.allowed) {
    if (event) {
      await bumpCount(env.DB, event, now);
    } else {
      await bumpCount(env.DB, `open_${platform}`, now);
      if (lang) await bumpCount(env.DB, `open_lang_${lang}`, now);
    }
  }
  return jsonResponse(request, { ok: true });
}

/**
 * POST /api/client-errors: logs the report and sends each new kind of error (same message and
 * top frame) to the admin chat at most once a day, with per-IP and global caps.
 */
async function handleClientError(request, env, ctx) {
  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const report = parseClientErrorReport(body);
  if (!report) {
    return jsonResponse(request, { ok: false, error: 'Invalid report' }, 400);
  }

  console.error(JSON.stringify({ message: 'client_error', ...report }));

  const now = Date.now();
  const ipHash = await getClientIpHash(request, 'alatoo-clienterr-v1');
  const perIp = await consumeRateLimit(env.DB, `clienterr-ip:${ipHash}`, 20, 3600 * 1000, now);
  if (!perIp.allowed) {
    return jsonResponse(request, { ok: true, forwarded: false });
  }
  // After the limit: a flood of fake reports neither inflates the count nor costs a write each.
  await bumpCount(env.DB, 'app_error', now);

  const fingerprint = (await sha256Hex(`${report.message}|${report.stack.split('\n')[1] || ''}`)).slice(0, 24);
  const firstToday = await consumeRateLimit(env.DB, `clienterr:${fingerprint}`, 1, 24 * 3600 * 1000, now);
  let forwarded = false;
  if (firstToday.allowed && env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
    const global = await consumeRateLimit(env.DB, 'clienterr:all', 30, 24 * 3600 * 1000, now);
    if (global.allowed) {
      forwarded = true;
      ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, env.ADMIN_CHAT_ID, buildClientErrorAlert(report)));
    }
  }
  return jsonResponse(request, { ok: true, forwarded });
}

async function handleCreateReport(request, env, ctx) {
  const body = await request.json();
  const rawId = String(body.id ?? '').trim();
  const id = /^[a-zA-Z0-9_-]{8,64}$/.test(rawId) ? rawId : crypto.randomUUID();
  const routeId = String(body.routeId ?? '').trim().slice(0, 80);
  const routeName = String(body.routeName ?? '').trim().slice(0, 160);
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
  if (insertRes.meta?.changes > 0) await bumpCount(env.DB, 'report_submitted', now);

  if (insertRes.meta?.changes > 0 && env.TELEGRAM_BOT_TOKEN && env.ADMIN_CHAT_ID) {
    const routeLabel = resolveRouteLabel(routeId, routeName);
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

async function fetchLinkedSessions(db, chatId, now) {
  await ensurePeopleTables(db);
  const { results } = await db
    .prepare(
      `SELECT rescue_token, route_id, route_name, hiker_name, clothing_desc, status,
              deadline_at, last_lat, last_lon,
              CASE WHEN telegram_chat_id = ? THEN 0 ELSE COALESCE(
                (SELECT MIN(via_group) FROM session_watchers w WHERE w.session_id = safety_sessions.id AND w.chat_id = ?), 0
              ) END AS via_group
       FROM safety_sessions
       WHERE ${watchedSessionsWhere()} AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 5`
    )
    .bind(String(chatId), String(chatId), String(chatId), String(chatId), now)
    .all();
  return results || [];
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
  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
  const now = Date.now();

  if (update?.callback_query) {
    const cb = update.callback_query;
    const dataStr = String(cb.data ?? '');
    const cbChatId = String(cb.message?.chat?.id ?? cb.from?.id ?? '');
    const cbMsgId = cb.message?.message_id;
    const cbUsernameLower = cb.from?.username ? String(cb.from.username).toLowerCase() : null;
    const cbFirstName = String(cb.from?.first_name ?? '');

    if (dataStr.startsWith('ack:')) {
      const who = escapeHtml(cbFirstName.trim().slice(0, 40)) || null;
      const ack = await acknowledgeAlarm(env.DB, dataStr.slice(4), cbChatId, who, now);
      const myLang = followupLang(await getSubscriberLang(env.DB, cbChatId, ack.session?.lang ?? 'ru'));
      const fl = FOLLOWUP_I18N[myLang];
      if (ack.result === 'acked') {
        const hiker = escapeHtml(ack.session.hiker_name);
        for (const other of ack.others) {
          const otherFl = FOLLOWUP_I18N[followupLang(await getSubscriberLang(env.DB, other, ack.session.lang))];
          ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, other, otherFl.ackOthers(who ?? otherFl.someone, hiker)));
        }
        ctx.waitUntil(
          Promise.all([
            answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, fl.ackThanks.slice(0, 190)),
            sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, fl.ackThanks)
          ])
        );
      } else {
        const toast =
          ack.result === 'already' ? fl.ackAlready(ack.ackedName ?? fl.someone) : fl.ackNotNeeded;
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, toast.replace(/<[^>]+>/g, '').slice(0, 190)));
      }
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('hk_in:') || dataStr.startsWith('hk_ext:')) {
      const extend = dataStr.startsWith('hk_ext:');
      const hiker = await findHikerByCode(env.DB, dataStr.slice(dataStr.indexOf(':') + 1));
      const row =
        hiker && hiker.chat_id === cbChatId
          ? await env.DB.prepare('SELECT * FROM safety_sessions WHERE id = ?').bind(hiker.session_id).first()
          : null;
      const hl = HIKER_I18N[row?.lang] ?? HIKER_I18N.ru;
      const canAct = row && (extend ? row.status === 'active' : row.status === 'active' || row.status === 'overdue');
      if (!canAct) {
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, hl.notActive));
        return jsonResponse(request, { ok: true });
      }
      const nextStatus = extend ? 'active' : 'checked_in';
      const nextDeadline = extend ? extendedDeadline(row.deadline_at, now) : Number(row.deadline_at);
      await env.DB.prepare('UPDATE safety_sessions SET status = ?, deadline_at = ?, last_updated_at = ? WHERE id = ?')
        .bind(nextStatus, nextDeadline, now, row.id)
        .run();
      if (!extend) await bumpCount(env.DB, 'timer_checked_in', now);
      await notifySessionChange(env, ctx, row, nextStatus, nextDeadline);
      const done = extend ? hl.doneExtend(nextDeadline) : hl.doneBack;
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, done.replace(/<[^>]+>/g, '').slice(0, 190)),
          editTelegramMessageText(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, done)
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('wd:')) {
      const cbLang = await getSubscriberLang(env.DB, cbChatId, cb.from?.language_code);
      const dloc = DIGEST_I18N[cbLang];
      if (dataStr === 'wd:open') {
        const sub = await getDigestSubscription(env.DB, cbChatId);
        const view = sub ? buildSubscriptionStatusView(cbLang, sub.region) : buildRegionPickerView(cbLang, null);
        ctx.waitUntil(
          Promise.all([
            answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, ''),
            editOrSendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, view.text, view.markup)
          ])
        );
        return jsonResponse(request, { ok: true });
      }
      if (dataStr === 'wd:pick') {
        const sub = await getDigestSubscription(env.DB, cbChatId);
        const view = buildRegionPickerView(cbLang, sub?.region ?? null);
        ctx.waitUntil(
          Promise.all([
            answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, ''),
            editOrSendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, view.text, view.markup)
          ])
        );
        return jsonResponse(request, { ok: true });
      }
      if (dataStr.startsWith('wd:set:')) {
        const region = dataStr.slice('wd:set:'.length);
        const saved = await subscribeDigest(env.DB, cbChatId, region, cbLang, now);
        if (saved) {
          const view = buildSubscribedView(cbLang, saved.region);
          ctx.waitUntil(
            Promise.all([
              answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, dloc.subscribedToast),
              editOrSendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, view.text, view.markup)
            ])
          );
          return jsonResponse(request, { ok: true });
        }
      }
      if (dataStr === 'wd:off') {
        await unsubscribeDigest(env.DB, cbChatId);
        const view = buildUnsubscribedView(cbLang);
        ctx.waitUntil(
          Promise.all([
            answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, dloc.unsubscribedToast),
            editOrSendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, view.text, view.markup)
          ])
        );
        return jsonResponse(request, { ok: true });
      }
    }

    if (dataStr.startsWith('wxl:')) {
      await deleteReminder(env.DB, cbChatId, dataStr.slice(4));
      const cbLang = await getSubscriberLang(env.DB, cbChatId, 'ru');
      const list = buildRemindersList(cbLang, await listPendingReminders(env.DB, cbChatId), appBaseUrl);
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, FORECAST_I18N[cbLang].cancelled),
          editTelegramMessageText(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, list.text, list.markup)
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('wxc:')) {
      await deleteReminder(env.DB, cbChatId, dataStr.slice(4));
      const cbLang = await getSubscriberLang(env.DB, cbChatId, 'ru');
      const cancelledText = FORECAST_I18N[cbLang].cancelled;
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, cancelledText),
          editTelegramMessageText(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, cancelledText)
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('rc_approve:') || dataStr.startsWith('rc_reject:')) {
      await handleRouteCheckDecision(env, ctx, cb, routeCheckDeps());
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('rp_approve:') || dataStr.startsWith('rp_reject:')) {
      await handleRouteProposalDecision(env, ctx, cb, routeCheckDeps());
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('mod_approve:') || dataStr.startsWith('mod_reject:')) {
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

      const sepIdx = dataStr.indexOf(':');
      const action = dataStr.slice(0, sepIdx);
      const reportId = dataStr.slice(sepIdx + 1);
      const report = reportId
        ? await env.DB.prepare('SELECT * FROM community_reports WHERE id = ?').bind(reportId).first()
        : null;

      if (!report) {
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, 'Заявка не найдена'));
        return jsonResponse(request, { ok: true });
      }

      const nextStatus = action === 'mod_approve' ? 'verified' : 'rejected';
      await env.DB.prepare('UPDATE community_reports SET status = ? WHERE id = ?')
        .bind(nextStatus, reportId)
        .run();

      const statusHeader =
        nextStatus === 'verified' ? '✅ <b>ОПУБЛИКОВАНО НА КАРТЕ</b>' : '❌ <b>ОТКЛОНЕНО</b>';
      const routeLabel = ROUTE_NAMES[report.route_id] ?? report.route_id;
      const typeLabel = TYPE_LABELS_RU[report.type] ?? report.type;

      const updatedLines = [
        statusHeader,
        `${typeLabel}`,
        `🏔 <b>Маршрут:</b> ${escapeHtml(routeLabel)}`,
        `🏷 <b>Название:</b> ${escapeHtml(report.title)}`
      ];
      if (report.operator_info) updatedLines.push(`📡 <b>Связь / сеть:</b> ${escapeHtml(report.operator_info)}`);
      if (report.note) updatedLines.push(`📝 <b>Детали:</b> ${escapeHtml(report.note)}`);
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
      if (cb.message?.chat?.id && cbMsgId) {
        tasks.push(
          editTelegramMessageText(
            env.TELEGRAM_BOT_TOKEN,
            String(cb.message.chat.id),
            cbMsgId,
            updatedLines.join('\n')
          )
        );
      }
      ctx.waitUntil(Promise.all(tasks));
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('lang:')) {
      const parts = dataStr.split(':');
      const nextLang = normalizeLang(parts[1]);
      const screen = parts[2] || 'home';
      const extraToken = parts.slice(3).join(':') || null;
      const prevLang = await getSubscriberLang(env.DB, cbChatId, cb.from?.language_code);

      await env.DB.prepare(
        `INSERT INTO telegram_subscribers (chat_id, username_lower, first_name, lang, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(chat_id) DO UPDATE SET
           username_lower = COALESCE(excluded.username_lower, telegram_subscribers.username_lower),
           first_name = CASE WHEN excluded.first_name != '' THEN excluded.first_name ELSE telegram_subscribers.first_name END,
           lang = excluded.lang,
           updated_at = excluded.updated_at`
      )
        .bind(cbChatId, cbUsernameLower ?? null, cbFirstName || '', nextLang, now)
        .run();

      const loc = BOT_I18N[nextLang];
      const rendered = await renderBotScreen({
        screen,
        extraToken,
        lang: nextLang,
        usernameLower: cbUsernameLower,
        chatId: cbChatId,
        db: env.DB,
        appBaseUrl,
        now
      });
      const toast = prevLang === nextLang ? loc.langAlreadySetToast : loc.langChangedToast;

      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, toast),
          editOrSendTelegramMessage(
            env.TELEGRAM_BOT_TOKEN,
            cbChatId,
            cbMsgId,
            rendered.text,
            rendered.markup
          )
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    const userLang = await getSubscriberLang(env.DB, cbChatId, cb.from?.language_code);
    const loc = BOT_I18N[userLang];

    // The contact accepts an invitation (see handleCreateSession).
    if (dataStr.startsWith('watch_ok:')) {
      const token = dataStr.slice('watch_ok:'.length).trim();
      await ensureGroupSize(env.DB);
      const session = token
        ? await env.DB.prepare(
            `SELECT id, telegram_chat_id, group_size, hiker_name, route_id, route_name, clothing_desc, deadline_at
             FROM safety_sessions WHERE rescue_token = ? AND expires_at > ? AND status = 'active'`
          )
            .bind(token, now)
            .first()
        : null;
      if (!session) {
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, loc.watchNotFound.slice(0, 120)));
        return jsonResponse(request, { ok: true });
      }
      const added = await addWatcher(env.DB, session, cbChatId, now);
      if (added === 'full') {
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, HIKER_I18N[userLang].watchFull(watcherLimit(session)).slice(0, 190)));
        return jsonResponse(request, { ok: true });
      }
      const reply = buildWatchConnectedMessage({ lang: userLang, session, token, appBaseUrl, now });
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, ''),
          editOrSendTelegramMessage(env.TELEGRAM_BOT_TOKEN, cbChatId, cbMsgId, reply, buildWatchKeyboard(userLang, token, appBaseUrl, true))
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    if (dataStr === 'menu:home' || dataStr === 'menu:status' || dataStr === 'menu:sos' || dataStr === 'menu:help') {
      const screen = dataStr.slice('menu:'.length);
      const rendered = await renderBotScreen({
        screen,
        extraToken: null,
        lang: userLang,
        usernameLower: cbUsernameLower,
        chatId: cbChatId,
        db: env.DB,
        appBaseUrl,
        now
      });
      const toast = screen === 'status' ? loc.statusRefreshedToast : '';
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, toast),
          editOrSendTelegramMessage(
            env.TELEGRAM_BOT_TOKEN,
            cbChatId,
            cbMsgId,
            rendered.text,
            rendered.markup
          )
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    if (dataStr.startsWith('watch_chk:')) {
      const token = dataStr.slice('watch_chk:'.length).trim();
      const rendered = await renderBotScreen({
        screen: 'w',
        extraToken: token,
        lang: userLang,
        usernameLower: cbUsernameLower,
        chatId: cbChatId,
        db: env.DB,
        appBaseUrl,
        now
      });
      if (!token || rendered.text === loc.watchNotFound) {
        ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, loc.watchNotFound.slice(0, 120)));
        return jsonResponse(request, { ok: true });
      }
      ctx.waitUntil(
        Promise.all([
          answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, loc.statusRefreshedToast),
          editOrSendTelegramMessage(
            env.TELEGRAM_BOT_TOKEN,
            cbChatId,
            cbMsgId,
            rendered.text,
            rendered.markup
          )
        ])
      );
      return jsonResponse(request, { ok: true });
    }

    ctx.waitUntil(answerTelegramCallback(env.TELEGRAM_BOT_TOKEN, cb.id, ''));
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

  const watchParsed = parseWatchPayload(text);
  const forecastParsed = parseForecastPayload(text, now);
  const existingSub = await env.DB.prepare(
    'SELECT lang FROM telegram_subscribers WHERE chat_id = ?'
  )
    .bind(chatId)
    .first();

  const payloadLang = watchParsed?.lang ?? forecastParsed?.lang ?? null;
  const resolvedLang = payloadLang
    ? payloadLang
    : existingSub?.lang
      ? normalizeLang(existingSub.lang)
      : normalizeLang(msg.from?.language_code, 'ru');

  await env.DB.prepare(
    `INSERT INTO telegram_subscribers (chat_id, username_lower, first_name, lang, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET
       username_lower = excluded.username_lower,
       first_name = excluded.first_name,
       lang = CASE WHEN ? IS NOT NULL THEN ? ELSE COALESCE(telegram_subscribers.lang, excluded.lang) END,
       updated_at = excluded.updated_at`
  )
    .bind(
      chatId,
      usernameLower,
      firstName,
      resolvedLang,
      now,
      payloadLang,
      payloadLang
    )
    .run();

  const loc = BOT_I18N[resolvedLang];

  // Handle incoming Telegram Location pin -> instant Decimal + DMS + 112 SMS generator
  if (msg.location && Number.isFinite(Number(msg.location.latitude)) && Number.isFinite(Number(msg.location.longitude))) {
    const locMsg = buildLocationReplyMessage(
      Number(msg.location.latitude),
      Number(msg.location.longitude),
      resolvedLang,
      appBaseUrl
    );
    ctx.waitUntil(
      sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, locMsg.text, locMsg.markup)
    );
    return jsonResponse(request, { ok: true });
  }

  if (forecastParsed) {
    const saved = await saveReminder(env.DB, chatId, forecastParsed, now);
    const floc = FORECAST_I18N[resolvedLang];
    if (saved.tooMany) {
      ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, floc.tooMany));
      return jsonResponse(request, { ok: true });
    }
    const dateLabel = formatDateLabel(forecastParsed.date);
    ctx.waitUntil(
      (async () => {
        await sendTelegramMessage(
          env.TELEGRAM_BOT_TOKEN,
          chatId,
          floc.saved(dateLabel),
          saved.due ? undefined : cancelMarkup(resolvedLang, saved.id, appBaseUrl)
        );
        if (!saved.due) return;
        // Already past 18:00 the day before (or the hike is today): send the forecast right away.
        await env.DB.prepare('UPDATE weather_reminders SET sent_at = ? WHERE id = ?').bind(now, saved.id).run();
        const { lat, lon, elevationM, date } = forecastParsed;
        const day = await fetchForecastDay(lat, lon, elevationM, date);
        await sendTelegramMessage(
          env.TELEGRAM_BOT_TOKEN,
          chatId,
          buildForecastMessage(resolvedLang, date, elevationM, day, appBaseUrl)
        );
      })()
    );
    return jsonResponse(request, { ok: true });
  }

  const hikerStart = parseHikerStart(text);
  if (hikerStart) {
    const hiker = await findHikerByCode(env.DB, hikerStart.code);
    const session = hiker
      ? await env.DB.prepare(
          `SELECT route_id, route_name, deadline_at, status FROM safety_sessions WHERE id = ? AND expires_at > ?`
        )
          .bind(hiker.session_id, now)
          .first()
      : null;
    const hl = HIKER_I18N[hikerStart.lang ?? resolvedLang] ?? HIKER_I18N.ru;
    if (!session) {
      ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, hl.notFound));
      return jsonResponse(request, { ok: true });
    }
    await linkHiker(env.DB, hikerStart.code, chatId);
    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        hl.linked(escapeHtml(resolveRouteLabel(session.route_id, session.route_name)), Number(session.deadline_at)),
        hikerKeyboard(hikerStart.lang ?? resolvedLang, hikerStart.code, session.status === 'active')
      )
    );
    return jsonResponse(request, { ok: true });
  }

  if (watchParsed) {
    const { token } = watchParsed;
    await ensureGroupSize(env.DB);
    const session = await env.DB.prepare(
      `SELECT id, telegram_chat_id, group_size, hiker_name, route_id, route_name, clothing_desc, deadline_at, rescue_token
       FROM safety_sessions
       WHERE (rescue_token = ? OR group_token = ?) AND expires_at > ?`
    )
      .bind(token, token, now)
      .first();

    if (session) {
      const viaGroup = session.rescue_token !== token;
      const added = await addWatcher(env.DB, session, chatId, now, viaGroup);
      if (added === 'full') {
        ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, HIKER_I18N[resolvedLang].watchFull(watcherLimit(session))));
        return jsonResponse(request, { ok: true });
      }

      const reply = buildWatchConnectedMessage({
        lang: resolvedLang,
        session,
        token,
        appBaseUrl,
        now,
        viaGroup
      });
      ctx.waitUntil(
        sendTelegramMessage(
          env.TELEGRAM_BOT_TOKEN,
          chatId,
          reply,
          buildWatchKeyboard(resolvedLang, token, appBaseUrl, true, viaGroup)
        )
      );
      return jsonResponse(request, { ok: true });
    }

    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        loc.watchNotFound,
        buildMainMenuMarkup(resolvedLang, appBaseUrl)
      )
    );
    return jsonResponse(request, { ok: true });
  }

  const command = text.split(/\s+/)[0].split('@')[0].toLowerCase();

  if (command === '/start') {
    const welcome = buildWelcomeMessage({
      lang: resolvedLang,
      usernameLower,
      chatId
    });
    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        welcome,
        buildMainMenuMarkup(resolvedLang, appBaseUrl)
      )
    );
    return jsonResponse(request, { ok: true });
  }

  if (command === '/lang') {
    ctx.waitUntil(
      sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, loc.chooseLangPrompt, {
        inline_keyboard: [
          buildLanguageSelectorRow(resolvedLang, 'home'),
          [{ text: loc.btnBackMenu, callback_data: 'menu:home' }]
        ]
      })
    );
    return jsonResponse(request, { ok: true });
  }

  if (command === '/status') {
    const rows = await fetchLinkedSessions(env.DB, chatId, now);
    const summary = buildStatusSummary(rows, resolvedLang, appBaseUrl, now);
    ctx.waitUntil(
      sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, summary.text, summary.markup)
    );
    return jsonResponse(request, { ok: true });
  }

  if (command === '/reminders') {
    const list = buildRemindersList(resolvedLang, await listPendingReminders(env.DB, chatId), appBaseUrl);
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, list.text, list.markup));
    return jsonResponse(request, { ok: true });
  }

  if (command === '/weekend') {
    const sub = await getDigestSubscription(env.DB, chatId);
    const view = sub
      ? buildSubscriptionStatusView(resolvedLang, sub.region)
      : buildRegionPickerView(resolvedLang, null);
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, view.text, view.markup));
    return jsonResponse(request, { ok: true });
  }

  if (command === '/sos') {
    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        loc.sosCard,
        buildSubScreenMarkup(resolvedLang, 'sos', appBaseUrl)
      )
    );
    return jsonResponse(request, { ok: true });
  }

  // The owner's numbers on demand; everyone else gets the usual "unknown command" hint.
  if (
    command === '/stats' &&
    env.ADMIN_CHAT_ID &&
    (await timingSafeEqualStr(String(chatId), String(env.ADMIN_CHAT_ID)))
  ) {
    ctx.waitUntil(sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, await buildStatsNow(env.DB, Date.now())));
    return jsonResponse(request, { ok: true });
  }

  if (command === '/help') {
    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        loc.helpCard(appBaseUrl),
        buildSubScreenMarkup(resolvedLang, 'help', appBaseUrl)
      )
    );
    return jsonResponse(request, { ok: true });
  }

  if (text) {
    ctx.waitUntil(
      sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        chatId,
        loc.unknownHint,
        buildMainMenuMarkup(resolvedLang, appBaseUrl)
      )
    );
  }

  return jsonResponse(request, { ok: true });
}

async function sendEmailAlert(resendApiKey, fromEmail, toEmail, row, appBaseUrl) {
  if (!resendApiKey || !toEmail) return false;
  const loc = BOT_I18N[normalizeLang(row.lang)];
  try {
    const routeLabel = resolveRouteLabel(row.route_id, row.route_name);
    const rescueUrl = `${appBaseUrl}/#/rescue/${row.rescue_token}`;
    const hasCoords = row.last_lat !== null && row.last_lon !== null;
    const coordsText = hasCoords
      ? `${Number(row.last_lat).toFixed(5)}, ${Number(row.last_lon).toFixed(5)} (https://maps.google.com/?q=${row.last_lat},${row.last_lon})`
      : loc.noCoords;

    const html = [
      `<h2>${loc.overdueTitle}</h2>`,
      `<p>${loc.overdueSubtitle}</p>`,
      '<ul>',
      `<li>${loc.hikerLabel} ${escapeHtml(row.hiker_name)}</li>`,
      ...(row.group_size > 1 ? [`<li><strong>${loc.groupLabel}:</strong> ${row.group_size}</li>`] : []),
      `<li>${loc.routeLabel} ${escapeHtml(routeLabel)}</li>`,
      `<li>${loc.deadlineLabel} ${escapeHtml(formatDeadlineBishkek(row.deadline_at))}</li>`,
      `<li>${loc.clothingLabel} ${escapeHtml(row.clothing_desc || '—')}</li>`,
      `<li>${loc.gpsLabel} ${escapeHtml(coordsText)}</li>`,
      '</ul>',
      `<p><a href="${rescueUrl}">${loc.btnRescueCard}</a></p>`,
      `<p>${loc.overdueFooter}</p>`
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
        subject: `${loc.overdueTitle.replace(/<\/?b>/g, '')} — ${row.hiker_name}`,
        html
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The alarm, its photo and the last position to one chat. True if Telegram took the message. */
async function sendOverdueAlarmTo(env, row, recipient, appBaseUrl) {
  const recipientLang = await getSubscriberLang(env.DB, recipient, row.lang);
  const loc = BOT_I18N[recipientLang];
  const sent = await sendTelegramMessage(
    env.TELEGRAM_BOT_TOKEN,
    recipient,
    buildOverdueTelegramAlert(row, appBaseUrl, recipientLang),
    buildOverdueReplyMarkup(row, appBaseUrl, recipientLang)
  );
  if (sent && row.photo_data_url) {
    await sendTelegramDataUrlPhoto(env.TELEGRAM_BOT_TOKEN, recipient, row.photo_data_url, loc.overduePhotoCaption(row.hiker_name));
  }
  if (sent && row.last_lat !== null && row.last_lon !== null) {
    await sendTelegramLocation(env.TELEGRAM_BOT_TOKEN, recipient, row.last_lat, row.last_lon);
  }
  return sent;
}

// If Telegram was down when the alarm fired, every cron run tries again for this long.
export const ALARM_RETRY_WINDOW_MS = 6 * 3600 * 1000;

/**
 * Alarms Telegram refused or never answered: sent again to each chat that has not got one yet.
 * Without this, a short Telegram outage at the deadline meant nobody was ever told.
 * Only the current alarm counts (created_at >= alert_sent_at): a chat that got the alarm before the
 * hiker extended the deadline still has to get the next one.
 */
async function retryFailedAlarms(env, now, appBaseUrl) {
  if (!env.TELEGRAM_BOT_TOKEN) return 0;
  const { results } = await env.DB.prepare(
    `SELECT DISTINCT s.* FROM safety_sessions s
     JOIN rescue_alerts f ON f.session_id = s.id AND f.channel = 'telegram' AND f.status = 'telegram_failed'
       AND f.created_at >= s.alert_sent_at
     WHERE s.status = 'overdue' AND s.alert_sent_at > ?
       AND NOT EXISTS (
         SELECT 1 FROM rescue_alerts ok
         WHERE ok.session_id = s.id AND ok.channel = 'telegram' AND ok.status = 'sent' AND ok.recipient = f.recipient
           AND ok.created_at >= s.alert_sent_at
       )
     LIMIT 25`
  )
    .bind(now - ALARM_RETRY_WINDOW_MS)
    .all();

  let alerted = 0;
  for (const row of results ?? []) {
    const { results: failed } = await env.DB.prepare(
      `SELECT DISTINCT recipient FROM rescue_alerts
       WHERE session_id = ? AND channel = 'telegram' AND status = 'telegram_failed' AND created_at >= ?
         AND recipient NOT IN (
           SELECT recipient FROM rescue_alerts
           WHERE session_id = ? AND channel = 'telegram' AND status = 'sent' AND created_at >= ?
         )`
    )
      .bind(row.id, row.alert_sent_at, row.id, row.alert_sent_at)
      .all();
    const { results: earlier } = await env.DB.prepare(
      `SELECT 1 FROM rescue_alerts
       WHERE session_id = ? AND channel = 'telegram' AND status = 'sent' AND created_at >= ? LIMIT 1`
    )
      .bind(row.id, row.alert_sent_at)
      .all();
    const firstDelivery = !earlier?.length;

    let anySent = false;
    for (const { recipient } of failed ?? []) {
      // A failure is logged once, at the deadline; only the success is added here.
      if (!(await sendOverdueAlarmTo(env, row, String(recipient), appBaseUrl))) continue;
      anySent = true;
      await env.DB.prepare(
        `INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
         VALUES (?, ?, 'telegram', ?, 'sent', ?)`
      )
        .bind(crypto.randomUUID(), row.id, String(recipient), now)
        .run();
    }
    if (!anySent) continue;
    alerted++;
    await startFollowup(env.DB, row.id, now);
    await bumpCount(env.DB, 'alarm_sent_late', now);

    const hiker = firstDelivery ? await getHiker(env.DB, row.id) : null;
    if (hiker?.chat_id) {
      const hl = HIKER_I18N[row.lang] ?? HIKER_I18N.ru;
      await sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        hiker.chat_id,
        hl.overdueSent,
        hikerKeyboard(HIKER_I18N[row.lang] ? row.lang : 'ru', hiker.link_code, false)
      );
    }
  }
  return alerted;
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
  await cleanupRouteChecks(env.DB, now);
  await cleanupRouteProposals(env.DB, now);
  await env.DB.prepare(
    'DELETE FROM report_confirmations WHERE report_id NOT IN (SELECT id FROM community_reports)'
  ).run();
  await ensurePeopleTables(env.DB);
  await env.DB.prepare('DELETE FROM session_watchers WHERE session_id NOT IN (SELECT id FROM safety_sessions)').run();
  await env.DB.prepare('DELETE FROM session_hikers WHERE session_id NOT IN (SELECT id FROM safety_sessions)').run();
  await ensureFollowupTable(env.DB);
  await env.DB.prepare('DELETE FROM alarm_followups WHERE session_id NOT IN (SELECT id FROM safety_sessions)').run();

  const appBaseUrl = env.APP_BASE_URL || 'https://alatoo-guard.pages.dev';
  // Before new alarms, so an alarm that just failed is not retried in the same run.
  let alerted = await retryFailedAlarms(env, now, appBaseUrl);

  const { results } = await env.DB.prepare(
    `SELECT * FROM safety_sessions WHERE status = 'active' AND deadline_at <= ? LIMIT 25`
  )
    .bind(now)
    .all();

  if (!results || results.length === 0) {
    return { checked: 0, alerted };
  }

  for (const row of results) {
    const updateRes = await env.DB.prepare(
      `UPDATE safety_sessions SET status = 'overdue', alert_sent_at = ? WHERE id = ? AND status = 'active'`
    )
      .bind(now, row.id)
      .run();

    if (!updateRes.meta?.changes) continue;

    let recipients = await listWatchers(env.DB, row);
    if (recipients.length === 0 && row.contact_channel) {
      const resolved = await resolveTelegramChatId(env.DB, row.contact_channel);
      if (resolved) recipients = [String(resolved)];
    }
    if (recipients.length === 0 && env.TELEGRAM_FALLBACK_CHAT_ID) {
      recipients = [String(env.TELEGRAM_FALLBACK_CHAT_ID)];
    }

    let anySent = false;
    for (const recipient of recipients) {
      let status = 'no_recipient';
      if (env.TELEGRAM_BOT_TOKEN) {
        const sent = await sendOverdueAlarmTo(env, row, recipient, appBaseUrl);
        status = sent ? 'sent' : 'telegram_failed';
        anySent ||= sent;
      }
      await env.DB.prepare(
        `INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
         VALUES (?, ?, 'telegram', ?, ?, ?)`
      )
        .bind(crypto.randomUUID(), row.id, recipient, status, now)
        .run();
    }
    if (recipients.length === 0) {
      await env.DB.prepare(
        `INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
         VALUES (?, ?, 'telegram', ?, 'no_recipient', ?)`
      )
        .bind(crypto.randomUUID(), row.id, row.contact_channel || 'none', now)
        .run();
    }
    const sentStatus = anySent ? 'sent' : recipients.length && env.TELEGRAM_BOT_TOKEN ? 'telegram_failed' : 'no_recipient';
    if (anySent) {
      alerted++;
      await startFollowup(env.DB, row.id, now);
    }
    await bumpCount(env.DB, `alarm_${sentStatus}`, now);

    // The hiker, if connected, learns that the alarm went out (or that nobody could get it).
    const hiker = await getHiker(env.DB, row.id);
    if (hiker?.chat_id && env.TELEGRAM_BOT_TOKEN) {
      const hl = HIKER_I18N[row.lang] ?? HIKER_I18N.ru;
      await sendTelegramMessage(
        env.TELEGRAM_BOT_TOKEN,
        hiker.chat_id,
        anySent ? hl.overdueSent : hl.overdueNobody,
        hikerKeyboard(HIKER_I18N[row.lang] ? row.lang : 'ru', hiker.link_code, false)
      );
    }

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
    ipHashKey = String(env.IP_HASH_KEY || env.TELEGRAM_BOT_TOKEN || '');
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (request.method === 'GET' && path === '/api/health') {
        const health = await readHealth(env, Date.now(), () =>
          callTelegramApi(env.TELEGRAM_BOT_TOKEN, 'getWebhookInfo', {})
        );
        return jsonResponse(request, health, health.ok ? 200 : 503);
      }

      if (request.method === 'GET' && path === '/api/config') {
        return await handleGetConfig(request, env, url);
      }

      if (request.method === 'POST' && path === '/api/sessions') {
        return await handleCreateSession(request, env, ctx);
      }

      const hikerLinkMatch = path.match(/^\/api\/sessions\/([^/]+)\/hiker-link$/);
      if (request.method === 'POST' && hikerLinkMatch) {
        return await handleHikerLink(request, env, decodeURIComponent(hikerLinkMatch[1]));
      }

      const testAlertMatch = path.match(/^\/api\/sessions\/([^/]+)\/test-alert$/);
      if (request.method === 'POST' && testAlertMatch) {
        return await handleTestAlert(request, env, decodeURIComponent(testAlertMatch[1]));
      }

      if (request.method === 'PATCH' && path.startsWith('/api/sessions/')) {
        const sessionId = decodeURIComponent(path.slice('/api/sessions/'.length));
        return await handlePatchSession(request, env, ctx, sessionId);
      }

      if (request.method === 'GET' && path.startsWith('/api/group/')) {
        return await handleGetGroup(request, env, path.slice('/api/group/'.length));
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

      if (request.method === 'GET' && path === '/api/route-checks') {
        return await handleGetRouteChecks(request, env, routeCheckDeps());
      }

      if (request.method === 'POST' && path === '/api/route-checks') {
        return await handleCreateRouteCheck(request, env, ctx, routeCheckDeps());
      }

      if (request.method === 'POST' && path === '/api/route-proposals') {
        return await handleCreateRouteProposal(request, env, ctx, routeCheckDeps());
      }

      if (request.method === 'POST' && path === '/api/submission-status') {
        return await handleSubmissionStatus(request, env, routeCheckDeps());
      }

      if (request.method === 'GET' && path === '/api/guide-tracks') {
        return await handleGetGuideTracks(request, env, routeCheckDeps());
      }

      if (request.method === 'POST' && path === '/api/ping') {
        return await handlePing(request, env);
      }

      if (request.method === 'POST' && path === '/api/client-errors') {
        return await handleClientError(request, env, ctx);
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
    ctx.waitUntil(
      runOverdueCheck(env).then(
        () => recordHeartbeat(env.DB, 'cron', Date.now()),
        (error) => recordHeartbeat(env.DB, 'cron', Date.now(), error instanceof Error ? error.message : error)
      )
    );
    ctx.waitUntil(
      sendDueReminders(env, Date.now(), {
        fetchDay: (lat, lon, elev, date) => fetchForecastDay(lat, lon, elev, date),
        send: (chatId, html) => sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, html)
      }).catch(() => 0)
    );
    ctx.waitUntil(
      sendWeekendDigests(env, Date.now(), {
        fetchWeekend: (route, satDate, sunDate) => fetchWeekendForecast(route, satDate, sunDate),
        getLang: (chatId, fallback) => getSubscriberLang(env.DB, chatId, fallback),
        send: (chatId, html, markup) =>
          sendTelegramMessageResult(env.TELEGRAM_BOT_TOKEN, chatId, html, markup, true)
      }).catch(() => 0)
    );
    ctx.waitUntil(
      sendAlarmRepeats(env.DB, Date.now(), async (chatId, n, row) => {
        const lang = normalizeLang(await getSubscriberLang(env.DB, chatId, row.lang));
        return sendTelegramMessage(
          env.TELEGRAM_BOT_TOKEN,
          chatId,
          FOLLOWUP_I18N[followupLang(lang)].repeat(escapeHtml(row.hiker_name), row.deadline_at, n),
          buildOverdueReplyMarkup(row, env.APP_BASE_URL || 'https://alatoo-guard.pages.dev', lang)
        );
      }).catch(() => 0)
    );
    ctx.waitUntil(
      sendHikerReminders(env, Date.now(), (chatId, html, markup) =>
        sendTelegramMessageResult(env.TELEGRAM_BOT_TOKEN, chatId, html, markup)
      ).catch(() => 0)
    );
    if (env.TELEGRAM_BOT_TOKEN) {
      ctx.waitUntil(retryEndNotices(env.DB, Date.now(), (row, notice) => sendEndNotice(env, row, notice)).catch(() => 0));
    }
    ctx.waitUntil(
      maybeSendWeeklySummary(env, Date.now(), (chatId, html) =>
        sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, html)
      ).catch(() => false)
    );
    ctx.waitUntil(
      maybeSendFloodAlert(env, Date.now(), (chatId, html) => sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, html)).catch(
        () => false
      )
    );
  }
};
