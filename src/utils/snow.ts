import type { Language } from './geo';

/**
 * Fresh snow and wind on the ridges for one day, from the weather model: how much fell in the three
 * days before, how much falls on the day, and the strongest ridge-level wind (the day and the day
 * before, when fresh snow is blown into slabs). A warning, not an avalanche bulletin: Kyrgyzstan has
 * no public one for hikers, and old weak layers are invisible to a weather model. The UI says so.
 *
 * cloudflare/snow.js does the same for the bot; snow.test.ts checks that both agree.
 */
export interface SnowOutlook {
  before3Cm: number;
  dayCm: number;
  ridgeWindKmh: number | null;
}

export type SnowRisk = 'danger' | 'deep' | null;

/** Days of past weather needed before the first day shown. */
export const SNOW_PAST_DAYS = 3;

/**
 * Critical new snow over 1-3 days as taught in avalanche courses: 10-20 cm in bad conditions (wind
 * about 50 km/h, cold, weak old snow), 30-50 cm in good ones (SAGB/Ortovox guide; the Bavarian
 * avalanche service also says 10 cm with wind and cold).
 */
export const DEEP_SNOW_CM = 10;
export const CRITICAL_SNOW_CM = 30;
export const SLAB_WIND_KMH = 50;

/**
 * Wind in the free air near the route's high point. The model's 10 m wind is for a smoothed valley
 * and reads 10-15 km/h while the ridges get 60. 800 hPa is about 1950 m, 700 — 3050 m, 600 — 4250 m.
 */
export function ridgeWindVariable(elevationM: number): string {
  if (elevationM < 2500) return 'wind_speed_800hPa';
  if (elevationM < 3650) return 'wind_speed_700hPa';
  if (elevationM < 4950) return 'wind_speed_600hPa';
  return 'wind_speed_500hPa';
}

type Daily = { time?: string[]; snowfall_sum?: (number | null)[] } | undefined;
type Hourly = object | undefined;

/** Null unless the forecast has snowfall for the day and all three days before it: never guessed. */
export function snowOutlook(daily: Daily, hourly: Hourly, date: string): SnowOutlook | null {
  const i = daily?.time?.indexOf(date) ?? -1;
  if (i < SNOW_PAST_DAYS) return null;
  const snow = daily?.snowfall_sum?.slice(i - SNOW_PAST_DAYS, i + 1) ?? [];
  if (snow.length !== SNOW_PAST_DAYS + 1 || !snow.every((v): v is number => typeof v === 'number')) return null;
  const before = snow[0] + snow[1] + snow[2];

  const series = (hourly ?? {}) as Record<string, unknown[] | undefined>;
  const times = (series.time ?? []) as string[];
  const windKey = Object.keys(series).find((k) => /^wind_speed_\d+hPa$/.test(k));
  const dayBefore = daily!.time![i - 1];
  let wind: number | null = null;
  times.forEach((t, h) => {
    const v = windKey ? series[windKey]?.[h] : null;
    if (typeof v === 'number' && (t.startsWith(date) || t.startsWith(dayBefore))) wind = Math.max(wind ?? 0, v);
  });
  return {
    before3Cm: Math.round(before),
    dayCm: Math.round(snow[3]),
    ridgeWindKmh: wind === null ? null : Math.round(wind)
  };
}

export function snowRisk(snow: SnowOutlook | null | undefined): SnowRisk {
  if (!snow) return null;
  const fresh = snow.before3Cm + snow.dayCm;
  if (fresh >= CRITICAL_SNOW_CM) return 'danger';
  if (fresh >= DEEP_SNOW_CM) return (snow.ridgeWindKmh ?? 0) >= SLAB_WIND_KMH ? 'danger' : 'deep';
  return null;
}

export const SNOW_TEXT: Record<
  Language,
  {
    amount: (before: number, day: number) => string;
    danger: (cm: number, windKmh: number | null) => string;
    deep: (cm: number) => string;
    note: string;
  }
> = {
  ky: {
    amount: (b, d) => `Кар: мурунку 3 күндө ${b} см, ушул күнү ${d} см`,
    danger: (cm, w) =>
      `Көчкү коркунучу жогорулады: ${cm} см жаңы кар${w ? `, кырларда шамал ${w} км/саатка чейин` : ''}. 30°тан тик капталдарга чыкпаңыз жана алардын астынан өтпөңүз.`,
    deep: (cm) => `Жаңы кар көп: ${cm} см. Жол көрүнбөй калышы мүмкүн, жүрүш узагыраак болот.`,
    note: 'Аба ырайынын модели боюнча эсеп, көчкү божомолу эмес: жаңы кар жок кезде да көчкү жүрүшү мүмкүн.'
  },
  ru: {
    amount: (b, d) => `Снег: ${b} см за 3 предыдущих дня, ${d} см за этот день`,
    danger: (cm, w) =>
      `Повышен риск лавин: ${cm} см свежего снега${w ? `, на гребнях ветер до ${w} км/ч` : ''}. Не выходите на склоны круче 30° и не идите под ними.`,
    deep: (cm) => `Много свежего снега: ${cm} см. Тропу может быть не видно, идти придётся дольше.`,
    note: 'Расчёт по модели погоды, а не лавинный прогноз: лавина может сойти и без свежего снега.'
  },
  en: {
    amount: (b, d) => `Snow: ${b} cm over the 3 days before, ${d} cm on the day`,
    danger: (cm, w) =>
      `Higher avalanche risk: ${cm} cm of fresh snow${w ? `, wind on the ridges up to ${w} km/h` : ''}. Stay off slopes steeper than 30° and do not walk below them.`,
    deep: (cm) => `A lot of fresh snow: ${cm} cm. The trail may be hidden and the hike will take longer.`,
    note: 'Worked out from a weather model, not an avalanche forecast: avalanches also happen without fresh snow.'
  }
};

/** The warning for a day, or null when there is little fresh snow. */
export function snowWarning(snow: SnowOutlook | null | undefined, lang: Language): string | null {
  const risk = snowRisk(snow);
  if (!snow || !risk) return null;
  const cm = snow.before3Cm + snow.dayCm;
  if (risk === 'deep') return SNOW_TEXT[lang].deep(cm);
  const windy = (snow.ridgeWindKmh ?? 0) >= SLAB_WIND_KMH;
  return SNOW_TEXT[lang].danger(cm, windy ? snow.ridgeWindKmh : null);
}
