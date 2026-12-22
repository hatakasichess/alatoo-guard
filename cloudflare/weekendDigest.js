// Friday "weekend in the mountains" digest (opt-in): subscribers pick one of Kyrgyzstan's 7 regions
// and every Friday at 18:00 Bishkek time (UTC+6) receive the Saturday/Sunday mountain forecast for
// up to 3 suitable routes in that region, plus any recently verified community hazard count.

import { bumpCount } from './stats.js';
import { ridgeWindVariable, SNOW_TEXT, snowRisk, snowWarning } from './snow.js';
import { bishkekDate, formatDateLabel, snowStartDate, summarizeForecastDay } from './weatherReminder.js';

const BISHKEK_OFFSET_MS = 6 * 3600 * 1000; // Asia/Bishkek is UTC+6 all year
const DAY_MS = 24 * 3600 * 1000;
const DEFAULT_APP_BASE_URL = 'https://alatoo-guard.pages.dev';

export const DIGEST_BATCH_LIMIT = 25;
export const RECENT_HAZARD_WINDOW_MS = 30 * DAY_MS;

// Mirrors src/utils/season.ts (seasonWarning / bishkekMonth): the Cloudflare Worker cannot import
// TypeScript/Vite modules from src/, so we keep the exact same winter rule (Nov–Apr, >= 3000 m).
export const WINTER_MAX_ELEVATION_M = 3000;

export function bishkekMonth(nowMs = Date.now()) {
  return new Date(nowMs + BISHKEK_OFFSET_MS).getUTCMonth() + 1;
}

export function isWinterMonth(month) {
  return month >= 11 || month <= 4;
}

export const DIGEST_REGIONS = ['chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

export const REGION_LABELS = {
  chuy: { ky: 'Чүй облусу', ru: 'Чуйская область', en: 'Chuy Region' },
  issykkul: { ky: 'Ысык-Көл облусу', ru: 'Иссык-Кульская область', en: 'Issyk-Kul Region' },
  naryn: { ky: 'Нарын облусу', ru: 'Нарынская область', en: 'Naryn Region' },
  jalalabad: { ky: 'Жалал-Абад облусу', ru: 'Джалал-Абадская область', en: 'Jalal-Abad Region' },
  osh: { ky: 'Ош / Алай', ru: 'Ош / Алай', en: 'Osh / Alay' },
  talas: { ky: 'Талас облусу', ru: 'Таласская область', en: 'Talas Region' },
  batken: { ky: 'Баткен облусу', ru: 'Баткенская область', en: 'Batken Region' }
};

// Curated subset of real routes from src/data/routes.ts, trailGeometries.json, atlasRoutes.json and
// atlasNameOverrides.ts (each region has >= 3 routes below 3000 m for winter plus iconic high routes
// for warmer months). Checked against src/data/routes.ts in weekendDigest.test.ts.
export const DIGEST_ROUTES = {
  chuy: [
    {
      id: 'ala-archa-aksai',
      maxElevationM: 2797,
      lat: 42.54632,
      lon: 74.51727,
      name: {
        ky: 'Ала-Арча — Ак-Сай шаркыратмасы',
        ru: 'Ала-Арча — Водопад Ак-Сай',
        en: 'Ala-Archa — Ak-Sai Waterfall'
      }
    },
    {
      id: 'ala-archa-ratsek',
      maxElevationM: 3369,
      lat: 42.53488,
      lon: 74.52884,
      name: {
        ky: 'Ала-Арча — Рацек үйү (3369 м)',
        ru: 'Ала-Арча — Хижина Рацека (3369 м)',
        en: 'Ala-Archa — Ratsek Hut (3369 m)'
      }
    },
    {
      id: 'alamedin-waterfall',
      maxElevationM: 2131,
      lat: 42.5968,
      lon: 74.6685,
      name: {
        ky: 'Аламүдүн капчыгайы — Шаркыратма',
        ru: 'Аламединское ущелье — Водопад',
        en: 'Alamedin Gorge — Waterfall'
      }
    },
    {
      id: 'issyk-ata-waterfall',
      maxElevationM: 2459,
      lat: 42.5786,
      lon: 74.9125,
      name: {
        ky: 'Ысык-Ата — Мрамор шаркыратмасы',
        ru: 'Иссык-Ата — Мраморный водопад',
        en: 'Issyk-Ata — Marble Waterfall'
      }
    },
    {
      id: 'kegeti-koltor',
      maxElevationM: 1897,
      lat: 42.56387,
      lon: 75.16168,
      name: {
        ky: 'Кегети капчыгайы — Көл-Төр багыты',
        ru: 'Ущелье Кегети — Маршрут к Кёль-Тору',
        en: 'Kegeti Gorge — Kol-Tor Approach'
      }
    }
  ],
  issykkul: [
    {
      id: 'karakol-alakul',
      maxElevationM: 3638,
      lat: 42.31938,
      lon: 78.53492,
      name: {
        ky: 'Каракол — Ала-Көл көлү (3638 м)',
        ru: 'Каракол — Озеро Ала-Куль (3638 м)',
        en: 'Karakol — Ala-Kul Lake (3638 m)'
      }
    },
    {
      id: 'jeti-oguz-kokzhaiyk',
      maxElevationM: 2243,
      lat: 42.29554,
      lon: 78.27001,
      name: {
        ky: 'Жети-Өгүз — Көк-Жайык жайлоосу',
        ru: 'Джети-Огуз — Долина Кок-Жайык',
        en: 'Jeti-Oguz — Kok-Zhaiyk Valley'
      }
    },
    {
      id: 'altyn-arashan-gorge-walk',
      maxElevationM: 2545,
      lat: 42.37641,
      lon: 78.60639,
      name: {
        ky: 'Ак-Суу — Алтын-Арашан ысык булактары',
        ru: 'Ак-Суу — Ущелье Алтын-Арашан',
        en: 'Ak-Suu → Altyn-Arashan Hot Springs Gorge'
      }
    },
    {
      id: 'barskoon-waterfalls',
      maxElevationM: 2521,
      lat: 42.003,
      lon: 77.624,
      name: {
        ky: 'Барскоон — «Илбирстин көз жашы» & «Манас» шаркыратмасы',
        ru: 'Барскоон — Водопады «Слёзы барса» и «Чаша Манаса»',
        en: 'Barskoon Waterfalls — Snow Leopard Tears'
      }
    }
  ],
  naryn: [
    {
      id: 'sonkul-kyzart',
      maxElevationM: 3244,
      lat: 41.8885,
      lon: 75.1412,
      name: {
        ky: 'Кызарт — Соң-Көл (Түндүк жээги)',
        ru: 'Кызарт — Озеро Сон-Кёль (Северный берег)',
        en: 'Kyzart — Son-Kul North Shore'
      }
    },
    {
      id: 'naryn-kelsuu',
      maxElevationM: 3575,
      lat: 40.65682,
      lon: 76.39094,
      name: {
        ky: 'Көк-Кыя — Көл-Суу көлү (3514 м)',
        ru: 'Кок-Кыя — Озеро Кёль-Суу (3514 м)',
        en: 'Kok-Kiya — Kel-Suu Lake (3514 m)'
      }
    },
    {
      id: 'kol-ukok-upper-koltor',
      maxElevationM: 2754,
      lat: 42.028,
      lon: 75.635,
      name: {
        ky: 'Көл-Үкөк — Жогорку Көл-Төр көлү (3480 м)',
        ru: 'Кёль-Укёк — Верхнее озеро Кёль-Тор',
        en: 'Kol-Ukok → Upper Kol-Tor Crater Lake'
      }
    },
    {
      id: 'ak-sai-canyons-kochkor',
      maxElevationM: 2643,
      lat: 42.168,
      lon: 75.995,
      name: {
        ky: 'Кочкор — Ак-Сай (Кызыл-Сай) каньондору',
        ru: 'Кочкор — Каньоны Ак-Сай',
        en: 'Kochkor — Ak-Sai Red Canyons'
      }
    },
    {
      id: 'naryn-ala-myshyk-ridge',
      maxElevationM: 2959,
      lat: 41.36518,
      lon: 75.93254,
      name: {
        ky: 'Нарын — Ала-Мышык тоо кыры',
        ru: 'Нарын — Хребет Ала-Мышык',
        en: 'Naryn — Ala-Myshyk Ridge Panorama'
      }
    }
  ],
  jalalabad: [
    {
      id: 'jalalabad-sarychelek',
      maxElevationM: 1908,
      lat: 41.89501,
      lon: 71.95921,
      name: {
        ky: 'Сары-Челек — Корук көлү',
        ru: 'Сары-Челек — Заповедное озеро',
        en: 'Sary-Chelek — Biosphere Lake Trail'
      }
    },
    {
      id: 'jalalabad-arslanbob',
      maxElevationM: 1723,
      lat: 41.3582,
      lon: 72.94466,
      name: {
        ky: 'Арстанбап — Шаркыратма & Жаңгак токою',
        ru: 'Арсланбоб — Водопад и ореховый лес',
        en: 'Arslanbob — Waterfall & Walnut Forest'
      }
    },
    {
      id: 'saimaluu-tash-petroglyphs',
      maxElevationM: 3323,
      lat: 41.18701,
      lon: 73.81847,
      name: {
        ky: 'Саймалуу-Таш — Петроглифтер платосу (3200 м)',
        ru: 'Саймалуу-Таш — Петроглифы (3200 м)',
        en: 'Saimaluu-Tash — Bronze Age Petroglyphs (3200 m)'
      }
    },
    {
      id: 'osm-rel-9431330',
      maxElevationM: 2779,
      lat: 41.95093,
      lon: 74.1556,
      name: {
        ky: 'Кызыл-Ой жолу',
        ru: 'Тропа Кызыл-Ой',
        en: 'Kyzyl-Oy Trail'
      }
    }
  ],
  osh: [
    {
      id: 'osh-tulpar-travellers',
      maxElevationM: 4121,
      lat: 39.4372,
      lon: 72.89935,
      name: {
        ky: 'Тулпар-Көл — Саякатчылар ашуусу (4128 м)',
        ru: 'Тулпар-Кёль — Перевал Путешественников',
        en: 'Tulpar-Kol — Travellers Pass (4128 m)'
      }
    },
    {
      id: 'abshir-ata-waterfall',
      maxElevationM: 2066,
      lat: 40.1623,
      lon: 72.36308,
      name: {
        ky: 'Абшыр-Ата — Аскадан аткан ыйык шаркыратма',
        ru: 'Абшир-Ата — Скальный водопад и озеро Кётёрма',
        en: 'Abshir-Ata Gorge — Cliff Waterfall Trail'
      }
    },
    {
      id: 'osh-sulaiman-too-trail',
      maxElevationM: 1103,
      lat: 40.52994,
      lon: 72.77393,
      name: {
        ky: 'Ош — Сулайман-Тоо кыр жолу (ЮНЕСКО)',
        ru: 'Ош — Гребень Сулайман-Тоо',
        en: 'Osh — Sulaiman-Too Sacred Ridge Trail'
      }
    },
    {
      id: 'osm-rel-19851236',
      maxElevationM: 2124,
      lat: 40.52886,
      lon: 73.82137,
      name: {
        ky: 'Буйга өрөөнү',
        ru: 'Долина Буйга',
        en: 'Buyga Valley'
      }
    }
  ],
  talas: [
    {
      id: 'talas-beshtash',
      maxElevationM: 2432,
      lat: 42.24054,
      lon: 72.39175,
      name: {
        ky: 'Беш-Таш капчыгайы — Тоо көлү',
        ru: 'Беш-Таш — Ущелье и горный маршрут',
        en: 'Besh-Tash Gorge & Alpine Approach'
      }
    },
    {
      id: 'talas-otmok-pass-ridge',
      maxElevationM: 3308,
      lat: 42.275,
      lon: 73.148,
      name: {
        ky: 'Өтмөк ашуусу — Суусамыр панорамасы (3480 м)',
        ru: 'Перевал Отмок — Панорамный гребень',
        en: 'Otmok Pass — Ridge Walk over Suusamyr'
      }
    },
    {
      id: 'talas-urmaral-kol-gorge',
      maxElevationM: 2544,
      lat: 42.195,
      lon: 71.955,
      name: {
        ky: 'Үрмарал капчыгайы — Кара-Ой өрөөнү',
        ru: 'Ущелье Урмарал — Горная долина',
        en: 'Urmaral Gorge — Western Talas Trail'
      }
    },
    {
      id: 'osm-trail-23-rando-ters-japyrtm',
      maxElevationM: 2871,
      lat: 42.09365,
      lon: 73.03187,
      name: {
        ky: 'Терс — Кичи-Жапырткак',
        ru: 'Терс — Кичи-Жапырткак',
        en: 'Ters — Kichi-Japyrtmak'
      }
    }
  ],
  batken: [
    {
      id: 'batken-aigultash',
      maxElevationM: 1494,
      lat: 39.96463,
      lon: 70.96965,
      name: {
        ky: 'Кара-Булак — Айгүл-Таш чокусу',
        ru: 'Кара-Булак — Заповедник Айгуль-Таш',
        en: 'Kara-Bulak — Aigul-Tash Reserve'
      }
    },
    {
      id: 'batken-karavshin-uzgersh',
      maxElevationM: 3927,
      lat: 39.535,
      lon: 70.485,
      name: {
        ky: 'Өзгөрүш — Каравшин («Азия Патагониясы»)',
        ru: 'Узгуруш — Ущелье Каравшин (Азиатская Патагония)',
        en: 'Uzgersh → Karavshin Gorge ("Asian Patagonia")'
      }
    },
    {
      id: 'osm-rel-19851748',
      maxElevationM: 2037,
      lat: 39.79737,
      lon: 72.09494,
      name: {
        ky: 'Исфайрам-Сай суусу боюнча (Баткен)',
        ru: 'Вдоль реки Исфайрам-Сай (Баткен)',
        en: 'Along the Isfairam-Sai River (Batken)'
      }
    },
    {
      id: 'osm-rel-19851831',
      maxElevationM: 2447,
      lat: 39.4014,
      lon: 71.70945,
      name: {
        ky: 'Кызыл-Суу суусу боюнча',
        ru: 'Вдоль реки Кызыл-Су',
        en: 'Along the Kyzyl-Suu River'
      }
    }
  ]
};

const ROUTE_REGION_BY_ID = Object.fromEntries([
  ...DIGEST_REGIONS.flatMap((reg) => DIGEST_ROUTES[reg].map((r) => [r.id, reg])),
  ['ala-archa-uchitel', 'chuy']
]);

// Coordinate envelopes of routes in each region, used as a fallback for community hazard reports
// filed on other OSM or custom routes in the same region.
const REGION_BOUNDS = {
  chuy: { minLat: 42.05, maxLat: 42.9, minLon: 73.9, maxLon: 76.7 },
  issykkul: { minLat: 41.7, maxLat: 42.85, minLon: 76.45, maxLon: 79.95 },
  naryn: { minLat: 40.6, maxLat: 42.2, minLon: 74.0, maxLon: 77.45 },
  jalalabad: { minLat: 41.0, maxLat: 42.0, minLon: 70.65, maxLon: 74.2 },
  osh: { minLat: 39.3, maxLat: 40.95, minLon: 72.05, maxLon: 73.95 },
  talas: { minLat: 42.05, maxLat: 42.7, minLon: 71.8, maxLon: 73.2 },
  batken: { minLat: 39.35, maxLat: 40.05, minLon: 69.8, maxLon: 72.15 }
};

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolveLang(lang) {
  return DIGEST_I18N[lang] ? lang : 'ru';
}

export function isValidRegion(region) {
  return DIGEST_REGIONS.includes(region);
}

/** Picks up to `limit` suitable routes for `region` at `nowMs` (winter filters out >= 3000 m). */
export function selectWeekendRoutes(region, nowMs = Date.now(), limit = 3) {
  const routes = DIGEST_ROUTES[region] ?? [];
  const winter = isWinterMonth(bishkekMonth(nowMs));
  const suitable = winter ? routes.filter((r) => r.maxElevationM < WINTER_MAX_ELEVATION_M) : routes;
  return suitable.slice(0, limit);
}

/**
 * Returns { fridayDate, satDate, sunDate } when `nowMs` is Friday 18:00–23:59 Bishkek time (UTC+6),
 * or null on any other day or earlier on Friday.
 */
export function weekendSchedule(nowMs) {
  const local = new Date(nowMs + BISHKEK_OFFSET_MS);
  if (local.getUTCDay() !== 5 || local.getUTCHours() < 18) return null;
  return {
    fridayDate: bishkekDate(nowMs),
    satDate: bishkekDate(nowMs + DAY_MS),
    sunDate: bishkekDate(nowMs + 2 * DAY_MS)
  };
}

export const DIGEST_I18N = {
  ky: {
    btnMenu: '🏔 Дем алыш аба ырайы',
    btnChangeRegion: '📍 Аймакты өзгөртүү',
    btnUnsubscribe: '🔕 Жазылууну өчүрүү',
    btnChooseRegion: '📍 Аймакты тандоо',
    btnBackMenu: '⬅️ Менюга',
    pickTitle: '🏔 <b>Дем алыш тоолордо — жума сайын аба ырайы</b>',
    pickBody: 'Ар жума күнү саат 18:00дө сиз тандаган аймактын 3 маршруту боюнча ишемби-жекшемби аба ырайын жөнөтөм.\n\nАймакты тандаңыз:',
    statusTitle: '🏔 <b>Дем алыш аба ырайы кошулган</b>',
    statusBody: (region) => `Аймагыңыз: <b>${escapeHtml(region)}</b>.\nАр жума күнү саат 18:00дө ишемби-жекшемби божомолу келет.`,
    subscribedText: (region) =>
      `✅ Жазылдыңыз: <b>${escapeHtml(region)}</b>.\nАр жума күнү саат 18:00дө (Бишкек убактысы) дем алышка ылайыктуу 3 маршруттун тоодогу аба ырайын жөнөтөм.`,
    subscribedToast: 'Жазылуу кошулду ✓',
    unsubscribedText: '🔕 Дем алыш аба ырайынан баш тарттыңыз. Каалаган убакта /weekend аркылуу кайра кошсоңуз болот.',
    unsubscribedToast: 'Жазылуу өчүрүлдү',
    digestTitle: (region, sat, sun) => `🏔 <b>Дем алыш тоолордо: ${escapeHtml(region)}</b> (${sat}–${sun})`,
    winterNote: '❄️ Кышкы тандоо: 3000 м төмөн маршруттар.',
    elevUnit: 'м',
    windUnit: 'км/с',
    satShort: 'Иш',
    sunShort: 'Жк',
    noForecast: 'божомол жок',
    hazardLine: (n) => `⚠️ Бул аймакта жакында текшерилген коркунуч билдирүүлөрү: <b>${n}</b>. Чыгар алдында картадан караңыз.`,
    footer: 'Чыгардан мурун тиркемеден аба ырайын кайра текшерип, «Мен кайттым» таймерин коюңуз.'
  },
  ru: {
    btnMenu: '🏔 Прогноз на выходные',
    btnChangeRegion: '📍 Сменить регион',
    btnUnsubscribe: '🔕 Отписаться',
    btnChooseRegion: '📍 Выбрать регион',
    btnBackMenu: '⬅️ В меню',
    pickTitle: '🏔 <b>Выходные в горах — прогноз по пятницам</b>',
    pickBody: 'Каждую пятницу в 18:00 пришлю прогноз погоды на субботу и воскресенье для 3 подходящих маршрутов вашего региона.\n\nВыберите регион:',
    statusTitle: '🏔 <b>Прогноз на выходные подключён</b>',
    statusBody: (region) => `Ваш регион: <b>${escapeHtml(region)}</b>.\nКаждую пятницу в 18:00 сюда придёт прогноз на субботу и воскресенье.`,
    subscribedText: (region) =>
      `✅ Подписка оформлена: <b>${escapeHtml(region)}</b>.\nКаждую пятницу в 18:00 (время Бишкека) пришлю прогноз в горах для 3 маршрутов.`,
    subscribedToast: 'Подписка включена ✓',
    unsubscribedText: '🔕 Вы отписались от прогноза на выходные. Включить снова можно в любой момент командой /weekend.',
    unsubscribedToast: 'Вы отписались',
    digestTitle: (region, sat, sun) => `🏔 <b>Выходные в горах: ${escapeHtml(region)}</b> (${sat}–${sun})`,
    winterNote: '❄️ Зимняя подборка: маршруты ниже 3000 м.',
    elevUnit: 'м',
    windUnit: 'км/ч',
    satShort: 'Сб',
    sunShort: 'Вс',
    noForecast: 'нет прогноза',
    hazardLine: (n) => `⚠️ Недавно подтверждено опасностей в регионе: <b>${n}</b>. Проверьте карту перед выходом.`,
    footer: 'Перед выходом проверьте прогноз в приложении и поставьте таймер «Я вернулся».'
  },
  en: {
    btnMenu: '🏔 Weekend forecast',
    btnChangeRegion: '📍 Change region',
    btnUnsubscribe: '🔕 Unsubscribe',
    btnChooseRegion: '📍 Choose region',
    btnBackMenu: '⬅️ Main Menu',
    pickTitle: '🏔 <b>Weekend in the mountains — Friday forecast</b>',
    pickBody: 'Every Friday at 18:00 I will send the Saturday and Sunday mountain forecast for up to 3 suitable routes in your region.\n\nChoose a region:',
    statusTitle: '🏔 <b>Weekend forecast is on</b>',
    statusBody: (region) => `Your region: <b>${escapeHtml(region)}</b>.\nEvery Friday at 18:00 you will get the Saturday/Sunday forecast here.`,
    subscribedText: (region) =>
      `✅ Subscribed to <b>${escapeHtml(region)}</b>.\nEvery Friday at 18:00 (Bishkek time) I will send the weekend mountain forecast for up to 3 routes.`,
    subscribedToast: 'Subscribed ✓',
    unsubscribedText: '🔕 You unsubscribed from the weekend forecast. Turn it back on anytime with /weekend.',
    unsubscribedToast: 'Unsubscribed',
    digestTitle: (region, sat, sun) => `🏔 <b>Weekend in the mountains: ${escapeHtml(region)}</b> (${sat}–${sun})`,
    winterNote: '❄️ Winter picks: routes below 3000 m.',
    elevUnit: 'm',
    windUnit: 'km/h',
    satShort: 'Sat',
    sunShort: 'Sun',
    noForecast: 'no forecast',
    hazardLine: (n) => `⚠️ Recently verified hazard reports in this region: <b>${n}</b>. Check the map before you set off.`,
    footer: 'Check the forecast again in the app before you leave and start the "I am back" timer.'
  }
};

function regionName(region, lang) {
  const l = resolveLang(lang);
  return REGION_LABELS[region]?.[l] ?? REGION_LABELS[region]?.ru ?? String(region);
}

export function buildRegionPickerView(lang, currentRegion = null) {
  const l = resolveLang(lang);
  const loc = DIGEST_I18N[l];
  const rows = [];
  for (let i = 0; i < DIGEST_REGIONS.length; i += 2) {
    const pair = DIGEST_REGIONS.slice(i, i + 2).map((code) => {
      const label = regionName(code, l);
      return {
        text: code === currentRegion ? `✓ ${label}` : label,
        callback_data: `wd:set:${code}`
      };
    });
    rows.push(pair);
  }
  if (currentRegion) {
    rows.push([{ text: loc.btnUnsubscribe, callback_data: 'wd:off' }]);
  }
  rows.push([{ text: loc.btnBackMenu, callback_data: 'menu:home' }]);
  return {
    text: `${loc.pickTitle}\n\n${loc.pickBody}`,
    markup: { inline_keyboard: rows }
  };
}

export function buildSubscriptionStatusView(lang, region) {
  const l = resolveLang(lang);
  const loc = DIGEST_I18N[l];
  return {
    text: `${loc.statusTitle}\n\n${loc.statusBody(regionName(region, l))}`,
    markup: {
      inline_keyboard: [
        [
          { text: loc.btnChangeRegion, callback_data: 'wd:pick' },
          { text: loc.btnUnsubscribe, callback_data: 'wd:off' }
        ],
        [{ text: loc.btnBackMenu, callback_data: 'menu:home' }]
      ]
    }
  };
}

export function buildSubscribedView(lang, region) {
  const l = resolveLang(lang);
  const loc = DIGEST_I18N[l];
  return {
    text: loc.subscribedText(regionName(region, l)),
    markup: {
      inline_keyboard: [
        [
          { text: loc.btnChangeRegion, callback_data: 'wd:pick' },
          { text: loc.btnUnsubscribe, callback_data: 'wd:off' }
        ],
        [{ text: loc.btnBackMenu, callback_data: 'menu:home' }]
      ]
    }
  };
}

export function buildUnsubscribedView(lang) {
  const l = resolveLang(lang);
  const loc = DIGEST_I18N[l];
  return {
    text: loc.unsubscribedText,
    markup: {
      inline_keyboard: [
        [{ text: loc.btnChooseRegion, callback_data: 'wd:pick' }],
        [{ text: loc.btnBackMenu, callback_data: 'menu:home' }]
      ]
    }
  };
}

function formatCompactDay(day, loc) {
  if (!day) return loc.noForecast;
  const maxStr = day.maxC > 0 ? `+${day.maxC}°` : `${day.maxC}°`;
  const minStr = day.minC > 0 ? `+${day.minC}°` : `${day.minC}°`;
  const parts = [`${maxStr} / ${minStr}C`];
  if (day.windMaxKmh !== null) parts.push(`💨 ${day.windMaxKmh} ${loc.windUnit}`);
  if (day.precipProbMax !== null && day.precipProbMax >= 20) parts.push(`🌧 ${Math.round(day.precipProbMax)}%`);
  if (day.storm) parts.push('⚡');
  return parts.join(', ');
}

export function digestRouteUrl(appBaseUrl, routeId) {
  const base = String(appBaseUrl || DEFAULT_APP_BASE_URL).replace(/\/+$/, '');
  return `${base}/?ref=digest#/route/${encodeURIComponent(routeId)}`;
}

export function buildDigestMessage({
  lang,
  region,
  satDate,
  sunDate,
  items,
  hazardCount = 0,
  isWinter = false,
  appBaseUrl = DEFAULT_APP_BASE_URL
}) {
  const l = resolveLang(lang);
  const loc = DIGEST_I18N[l];
  const lines = [loc.digestTitle(regionName(region, l), formatDateLabel(satDate), formatDateLabel(sunDate))];
  if (isWinter) lines.push(loc.winterNote);
  lines.push('');

  let snowShown = false;
  for (const { route, sat, sun } of items) {
    const title = route.name[l] ?? route.name.ru;
    const url = digestRouteUrl(appBaseUrl, route.id);
    lines.push(
      `• <a href="${url}">${escapeHtml(title)}</a> (${route.maxElevationM} ${loc.elevUnit})`,
      `  ${loc.satShort}: ${formatCompactDay(sat, loc)}`,
      `  ${loc.sunShort}: ${formatCompactDay(sun, loc)}`
    );
    // The worse of the two days, once per route
    const risky = [sat, sun].filter((d) => snowRisk(d?.snow));
    const worst = risky.find((d) => snowRisk(d.snow) === 'danger') ?? risky[0];
    if (worst) {
      snowShown = true;
      lines.push(`  ❄️ ${snowWarning(worst.snow, l)}`);
    }
    lines.push('');
  }

  if (snowShown) lines.push(SNOW_TEXT[l].note, '');
  if (hazardCount > 0) {
    lines.push(loc.hazardLine(hazardCount), '');
  }
  lines.push(loc.footer);

  return {
    text: lines.join('\n').trim(),
    markup: {
      inline_keyboard: [
        [
          { text: loc.btnChangeRegion, callback_data: 'wd:pick' },
          { text: loc.btnUnsubscribe, callback_data: 'wd:off' }
        ]
      ]
    }
  };
}

/** Fetches Saturday + Sunday mountain forecast for a route's high point in one Open-Meteo request. */
export async function fetchWeekendForecast(route, satDate, sunDate, fetchImpl = fetch) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', route.lat.toFixed(4));
  url.searchParams.set('longitude', route.lon.toFixed(4));
  url.searchParams.set('elevation', String(route.maxElevationM));
  url.searchParams.set(
    'daily',
    'temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max,snowfall_sum'
  );
  url.searchParams.set('hourly', `weather_code,cape,precipitation_probability,${ridgeWindVariable(route.maxElevationM)}`);
  url.searchParams.set('timezone', 'Asia/Bishkek');
  url.searchParams.set('start_date', snowStartDate(satDate));
  url.searchParams.set('end_date', sunDate);
  try {
    const res = await fetchImpl(url.toString(), { headers: { 'User-Agent': 'AlaTooGuard/1.0' } });
    if (!res.ok) return { sat: null, sun: null };
    const data = await res.json();
    return {
      sat: summarizeForecastDay(data, satDate),
      sun: summarizeForecastDay(data, sunDate)
    };
  } catch {
    return { sat: null, sun: null };
  }
}

export async function ensureDigestTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS weekend_digest_subs (
        chat_id TEXT PRIMARY KEY,
        region TEXT NOT NULL,
        lang TEXT NOT NULL DEFAULT 'ru',
        last_sent_friday TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    )
    .run();
}

export async function getDigestSubscription(db, chatId) {
  await ensureDigestTable(db);
  return db
    .prepare('SELECT chat_id, region, lang, last_sent_friday FROM weekend_digest_subs WHERE chat_id = ?')
    .bind(String(chatId))
    .first();
}

export async function subscribeDigest(db, chatId, region, lang, nowMs = Date.now()) {
  if (!isValidRegion(region)) return null;
  await ensureDigestTable(db);
  const existing = await getDigestSubscription(db, chatId);
  const l = resolveLang(lang);
  await db
    .prepare(
      `INSERT INTO weekend_digest_subs (chat_id, region, lang, last_sent_friday, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET
         region = excluded.region,
         lang = excluded.lang,
         updated_at = excluded.updated_at`
    )
    .bind(String(chatId), region, l, nowMs, nowMs)
    .run();
  if (!existing) await bumpCount(db, 'digest_subscribed', nowMs);
  return { isNew: !existing, region };
}

export async function unsubscribeDigest(db, chatId) {
  await ensureDigestTable(db);
  await db.prepare('DELETE FROM weekend_digest_subs WHERE chat_id = ?').bind(String(chatId)).run();
}

function regionForHazardRow(row) {
  const byId = ROUTE_REGION_BY_ID[row.route_id];
  if (byId) return byId;
  const lat = Number(row.lat);
  const lon = Number(row.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  for (const reg of DIGEST_REGIONS) {
    const b = REGION_BOUNDS[reg];
    if (lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon) {
      return reg;
    }
  }
  return null;
}

/** Counts recently verified, non-expired community hazard reports per region. */
export async function countRecentRegionHazards(db, nowMs) {
  const counts = new Map();
  try {
    const { results } = await db
      .prepare(
        `SELECT route_id, lat, lon FROM community_reports
         WHERE status = 'verified' AND type = 'hazard'
           AND (expires_at IS NULL OR expires_at > ?)
           AND created_at >= ?`
      )
      .bind(nowMs, nowMs - RECENT_HAZARD_WINDOW_MS)
      .all();
    for (const row of results ?? []) {
      const reg = regionForHazardRow(row);
      if (reg) counts.set(reg, (counts.get(reg) ?? 0) + 1);
    }
  } catch {
    // community_reports table may not exist in minimal test databases
  }
  return counts;
}

/**
 * Cron: every Friday from 18:00 Bishkek time, sends the weekend digest to up to 25 due subscribers
 * per run. Idempotent per subscriber per Friday, caches forecasts per route per run, and deletes
 * subscribers whose Telegram chat responds with 403 (bot blocked).
 */
export async function sendWeekendDigests(env, nowMs, deps) {
  if (!env.TELEGRAM_BOT_TOKEN) return 0;
  const sched = weekendSchedule(nowMs);
  if (!sched) return 0;

  await ensureDigestTable(env.DB);
  const { results } = await env.DB.prepare(
    `SELECT chat_id, region, lang, last_sent_friday FROM weekend_digest_subs
     WHERE last_sent_friday IS NULL OR last_sent_friday < ?
     ORDER BY created_at ASC
     LIMIT ?`
  )
    .bind(sched.fridayDate, DIGEST_BATCH_LIMIT)
    .all();

  if (!results || results.length === 0) return 0;

  const appBaseUrl = env.APP_BASE_URL || DEFAULT_APP_BASE_URL;
  const winter = isWinterMonth(bishkekMonth(nowMs));
  const hazardCounts = await countRecentRegionHazards(env.DB, nowMs);
  const forecastCache = new Map();

  const getForecast = async (route) => {
    if (!forecastCache.has(route.id)) {
      forecastCache.set(route.id, await deps.fetchWeekend(route, sched.satDate, sched.sunDate));
    }
    return forecastCache.get(route.id);
  };

  let sent = 0;
  for (const row of results) {
    const claimed = await env.DB.prepare(
      `UPDATE weekend_digest_subs SET last_sent_friday = ?
       WHERE chat_id = ? AND (last_sent_friday IS NULL OR last_sent_friday < ?)`
    )
      .bind(sched.fridayDate, row.chat_id, sched.fridayDate)
      .run();
    if (!claimed.meta?.changes) continue;

    const routes = selectWeekendRoutes(row.region, nowMs, 3);
    if (routes.length === 0) continue;

    const items = [];
    for (const route of routes) {
      const wx = await getForecast(route);
      items.push({ route, sat: wx?.sat ?? null, sun: wx?.sun ?? null });
    }

    const lang = deps.getLang ? await deps.getLang(row.chat_id, row.lang) : row.lang;
    const msg = buildDigestMessage({
      lang,
      region: row.region,
      satDate: sched.satDate,
      sunDate: sched.sunDate,
      items,
      hazardCount: hazardCounts.get(row.region) ?? 0,
      isWinter: winter,
      appBaseUrl
    });

    const rawRes = await deps.send(row.chat_id, msg.text, msg.markup);
    const res = typeof rawRes === 'boolean' ? { ok: rawRes, blocked: false } : rawRes ?? { ok: false, blocked: false };

    if (res.blocked) {
      await env.DB.prepare('DELETE FROM weekend_digest_subs WHERE chat_id = ?').bind(row.chat_id).run();
    } else if (res.ok) {
      sent++;
      await bumpCount(env.DB, 'digest_sent', nowMs);
    } else {
      // Transient Telegram error: allow a later cron run on the same Friday to retry.
      await env.DB.prepare('UPDATE weekend_digest_subs SET last_sent_friday = ? WHERE chat_id = ?')
        .bind(row.last_sent_friday ?? null, row.chat_id)
        .run();
    }
  }
  return sent;
}
