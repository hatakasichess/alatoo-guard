import type { MountainRoute, RegionCode, RouteCategory } from '../data/routes';
import { buildRouteShareUrl, type Language } from './geo';

/**
 * Ready-to-paste Instagram/Telegram caption for a route story: what the route is, the key
 * numbers, a safety line, the link and hashtags. No emojis, to match the project's voice.
 */

const BASE_TAGS: Record<Language, string[]> = {
  ky: ['#кыргызстан', '#тоолор', '#саякат', '#kyrgyzstan', '#alatooguard'],
  ru: ['#кыргызстан', '#горыкыргызстана', '#хайкинг', '#треккинг', '#kyrgyzstan', '#alatooguard'],
  en: ['#kyrgyzstan', '#hiking', '#trekking', '#centralasia', '#tianshan', '#alatooguard']
};

const REGION_TAGS: Partial<Record<RegionCode, Record<Language, string>>> = {
  chuy: { ky: '#чүй', ru: '#чуйскаяобласть', en: '#chuy' },
  issykkul: { ky: '#ысыккөл', ru: '#иссыккуль', en: '#issykkul' },
  naryn: { ky: '#нарын', ru: '#нарын', en: '#naryn' },
  jalalabad: { ky: '#жалалабад', ru: '#джалалабад', en: '#jalalabad' },
  osh: { ky: '#ош', ru: '#ош', en: '#osh' },
  talas: { ky: '#талас', ru: '#талас', en: '#talas' },
  batken: { ky: '#баткен', ru: '#баткен', en: '#batken' }
};

const CATEGORY_TAGS: Partial<Record<RouteCategory, Record<Language, string>>> = {
  lake: { ky: '#көл', ru: '#горноеозеро', en: '#mountainlake' },
  waterfall: { ky: '#шаркыратма', ru: '#водопад', en: '#waterfall' },
  summit_pass: { ky: '#ашуу', ru: '#перевал', en: '#mountainpass' },
  canyon_gorge: { ky: '#капчыгай', ru: '#ущелье', en: '#canyon' },
  hot_spring: { ky: '#ысыкбулак', ru: '#горячиеисточники', en: '#hotsprings' },
  multi_day: { ky: '#чатыр', ru: '#походснолевкой', en: '#backpacking' }
};

const LABELS: Record<
  Language,
  { distance: string; elevation: string; time: string; days: string; km: string; m: string; h: string; safety: string; more: string }
> = {
  ky: {
    distance: 'Аралык',
    elevation: 'Бийиктик',
    time: 'Убакыт',
    days: 'күн',
    km: 'км',
    m: 'м',
    h: 'саат',
    safety: 'Чыгар алдында бийиктиктеги аба ырайын караңыз, картаны оффлайн жүктөңүз жана жакыныңызга маршрутуңузду айтыңыз.',
    more: 'Карта, бийиктик профили жана коопсуздук таймери:'
  },
  ru: {
    distance: 'Дистанция',
    elevation: 'Высота',
    time: 'Время',
    days: 'дн.',
    km: 'км',
    m: 'м',
    h: 'ч',
    safety: 'Перед выходом проверьте погоду на высоте, скачайте карту оффлайн и скажите близким, куда идёте.',
    more: 'Карта, профиль высоты и таймер безопасности:'
  },
  en: {
    distance: 'Distance',
    elevation: 'Elevation',
    time: 'Time',
    days: 'days',
    km: 'km',
    m: 'm',
    h: 'h',
    safety: 'Before you go: check the weather at altitude, download the map offline and tell someone your plan.',
    more: 'Map, elevation profile and safety timer:'
  }
};

export function buildStoryCaption(
  route: MountainRoute,
  lang: Language,
  difficultyLabel: string,
  origin = 'https://alatoo-guard.pages.dev'
): string {
  const L = LABELS[lang];
  const hours = route.estimatedHours;
  const time = hours >= 20 ? `${Math.max(2, Math.round(hours / 8))} ${L.days}` : `~${Math.round(hours * 10) / 10} ${L.h}`;
  const stats = [
    `${L.distance}: ${route.distanceKm} ${L.km}`,
    `${L.elevation}: ${route.minElevationM}–${route.maxElevationM} ${L.m}`,
    `${L.time}: ${time}`,
    difficultyLabel
  ].join(' · ');

  const tags = [...BASE_TAGS[lang]];
  const region = REGION_TAGS[route.regionCode];
  if (region) tags.splice(1, 0, region[lang]);
  for (const cat of route.activityTypes ?? []) {
    const tag = CATEGORY_TAGS[cat]?.[lang];
    if (tag && !tags.includes(tag)) tags.push(tag);
  }

  return [
    route.name[lang],
    route.region[lang],
    '',
    stats,
    '',
    L.safety,
    '',
    `${L.more} ${buildRouteShareUrl(origin, route.id, lang, !route.isCustom)}`,
    '',
    tags.join(' ')
  ].join('\n');
}
