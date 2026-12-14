import type { Language } from '../utils/geo';

/** The subset of a route needed to describe it; kept structural to avoid an import cycle. */
export interface DescribableRoute {
  distanceKm: number;
  estimatedHours: number;
  minElevationM: number;
  maxElevationM: number;
  activityTypes?: string[];
  polyline: [number, number][];
  trackPointCount?: number;
  trackEnds?: [[number, number], [number, number]];
}

type Kind = 'hot_spring' | 'waterfall' | 'lake' | 'summit_pass' | 'canyon_gorge' | 'loop' | 'hike';

const KIND_LABEL: Record<Kind, Record<Language, string>> = {
  hot_spring: { ky: 'Ысык булакка жол', ru: 'Тропа к горячим источникам', en: 'Trail to hot springs' },
  waterfall: { ky: 'Шаркыратмага жол', ru: 'Тропа к водопаду', en: 'Trail to a waterfall' },
  lake: { ky: 'Көлгө жол', ru: 'Тропа к озеру', en: 'Trail to a lake' },
  summit_pass: { ky: 'Ашуу аркылуу маршрут', ru: 'Маршрут через перевал', en: 'Mountain pass route' },
  canyon_gorge: { ky: 'Капчыгай боюнча маршрут', ru: 'Маршрут по ущелью', en: 'Gorge route' },
  loop: { ky: 'Айланма маршрут', ru: 'Кольцевой маршрут', en: 'Loop route' },
  hike: { ky: 'Жөө маршрут', ru: 'Пеший маршрут', en: 'Hiking route' }
};

function approxMeters(a: [number, number], b: [number, number]): number {
  const dLat = (b[1] - a[1]) * 111_320;
  const dLon = (b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

function pickKind(route: DescribableRoute): Kind {
  const acts = new Set(route.activityTypes ?? []);
  for (const kind of ['hot_spring', 'waterfall', 'lake', 'summit_pass', 'canyon_gorge'] as const) {
    if (acts.has(kind)) return kind;
  }
  const line = route.polyline;
  const count = line.length > 0 ? line.length : (route.trackPointCount ?? 0);
  const ends = line.length > 0 ? [line[0], line[line.length - 1]] : route.trackEnds;
  if (count > 3 && ends && route.distanceKm >= 2 && approxMeters(ends[0], ends[1]) < 300) {
    return 'loop';
  }
  return 'hike';
}

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/**
 * Builds a factual description of an OSM atlas route from its own track data (length, climb,
 * duration, altitude, type). It states only what the data shows and says where it came from.
 */
export function describeAtlasRoute(route: DescribableRoute): Record<Language, string> {
  const kind = pickKind(route);
  const km = route.distanceKm >= 10 ? Math.round(route.distanceKm) : route.distanceKm;
  const minM = roundTo(route.minElevationM, 10);
  const maxM = roundTo(route.maxElevationM, 10);
  const gain = maxM - minM;
  const hours = Math.max(1, Math.round(route.estimatedHours));
  const multiDay = route.activityTypes?.includes('multi_day') || route.estimatedHours > 8;
  const days = Math.max(2, Math.ceil(route.estimatedHours / 7));

  const climb: Record<Language, string> =
    gain < 150
      ? { ky: 'бийиктик дээрлик өзгөрбөйт', ru: 'почти без набора высоты', en: 'almost no climbing' }
      : {
          ky: `${minM} мден ${maxM} мге чейин (+${gain} м)`,
          ru: `от ${minM} до ${maxM} м (+${gain} м)`,
          en: `${minM} to ${maxM} m (+${gain} m)`
        };

  const duration: Record<Language, string> = multiDay
    ? {
        ky: `болжол менен ${hours} саат жүрүш — ${days} күн түнөп барууну пландаңыз`,
        ru: `около ${hours} ч ходу — рассчитывайте на ${days} дн. с ночёвками`,
        en: `about ${hours} h of walking — plan ${days} days with overnight stays`
      }
    : {
        ky: `болжол менен ${hours} саат, бир күндө`,
        ru: `около ${hours} ч, за один день`,
        en: `about ${hours} h, doable in a day`
      };

  const altitude: Record<Language, string> =
    route.maxElevationM >= 3000
      ? {
          ky: ' 3000 мден жогору: тоо оорусу коркунучу, жайында да кар болушу мүмкүн.',
          ru: ' Выше 3000 м: риск горной болезни, снег возможен и летом.',
          en: ' Above 3000 m: altitude sickness risk, snow possible even in summer.'
        }
      : route.maxElevationM >= 2500
        ? {
            ky: ' 2500 мден жогору аба ырайы тез өзгөрөт — жылуу кийим алыңыз.',
            ru: ' Выше 2500 м погода меняется быстро — возьмите тёплую одежду.',
            en: ' Above 2500 m the weather turns fast — bring warm layers.'
          }
        : { ky: '', ru: '', en: '' };

  const source: Record<Language, string> = {
    ky: ' Сүрөттөмө OSM трегинен түзүлгөн — жолдун абалын чыкканга чейин тактаңыз.',
    ru: ' Описание составлено по треку OSM — состояние тропы уточняйте перед выходом.',
    en: ' Generated from the OSM track — check current trail conditions before you go.'
  };

  const out = {} as Record<Language, string>;
  for (const lang of ['ky', 'ru', 'en'] as const) {
    const unit = lang === 'en' ? 'km' : 'км';
    out[lang] =
      `${KIND_LABEL[kind][lang]}, ${km} ${unit}: ${climb[lang]}, ${duration[lang]}.` +
      altitude[lang] +
      source[lang];
  }
  return out;
}

/** True for the placeholder summaries the atlas script writes for OSM tracks. */
export function isPlaceholderSummary(summary: { ru?: string } | undefined): boolean {
  return !summary?.ru || /OpenStreetMap/.test(summary.ru);
}
