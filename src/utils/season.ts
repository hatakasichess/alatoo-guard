import type { MountainRoute } from '../data/routes';
import type { Language } from './geo';

/**
 * Season warning for a route from its highest point and the month (Bishkek time).
 * A rough rule of thumb for the Tien Shan, not an avalanche forecast: the UI says so.
 */

export type SeasonWarningKind = 'winter_high' | 'winter_ice' | 'early_season' | 'late_season';

export interface SeasonWarning {
  kind: SeasonWarningKind;
  level: 'high' | 'moderate';
}

export function seasonWarning(route: Pick<MountainRoute, 'maxElevationM'>, month: number): SeasonWarning | null {
  const high = route.maxElevationM;
  const winter = month >= 11 || month <= 4;
  if (winter && high >= 3000) return { kind: 'winter_high', level: 'high' };
  if (winter && high >= 2000) return { kind: 'winter_ice', level: 'moderate' };
  if ((month === 5 || month === 6) && high >= 3500) return { kind: 'early_season', level: 'moderate' };
  if ((month === 9 || month === 10) && high >= 3500) return { kind: 'late_season', level: 'moderate' };
  return null;
}

/** No high season risk this month (winter above 3000 m): the "good now" filter keeps it. */
export function isInSeason(route: Pick<MountainRoute, 'maxElevationM'>, month: number): boolean {
  return seasonWarning(route, month)?.level !== 'high';
}

export const IN_SEASON_FILTER: Record<Language, string> = {
  ky: 'Азыр ылайыктуу',
  ru: 'Подходят сейчас',
  en: 'Good this season'
};

export const bishkekMonth = (nowMs: number = Date.now()) => new Date(nowMs + 6 * 3600 * 1000).getUTCMonth() + 1;

export const SEASON_TEXT: Record<SeasonWarningKind, Record<Language, string>> = {
  winter_high: {
    ky: 'Кыш: 3000 м жогору калың кар жана көчкү коркунучу. Тажрыйбасыз жана көчкү жабдуусуз (датчик, күрөк, зонд) барбаңыз.',
    ru: 'Зима: выше 3000 м глубокий снег и риск лавин. Без опыта и лавинного снаряжения (датчик, лопата, щуп) не ходите.',
    en: 'Winter: deep snow and avalanche risk above 3000 m. Do not go without experience and avalanche gear (beacon, shovel, probe).'
  },
  winter_ice: {
    ky: 'Кыш: жолдо муз жана кар, күн кыска. Муз басуучу (ледоход) кийиңиз жана эрте чыгыңыз.',
    ru: 'Зима: на тропе лёд и снег, короткий день. Возьмите ледоходы и выходите рано.',
    en: 'Winter: ice and snow on the trail, short days. Bring microspikes and start early.'
  },
  early_season: {
    ky: 'Сезондун башы: ашууларда дагы кар жатат, көчкү болушу мүмкүн; түштөн кийин дарыялар толуп, кечүүлөр коркунучтуу.',
    ru: 'Начало сезона: на перевалах ещё лежит снег, возможны лавины; после обеда реки полноводны и броды опасны.',
    en: 'Early season: snow still on the passes, avalanches possible; rivers run high in the afternoon and fords are dangerous.'
  },
  late_season: {
    ky: 'Сезондун аягы: бийиктикте кар жаашы мүмкүн, түн суук, күн эрте батат.',
    ru: 'Конец сезона: наверху возможны снегопады, холодные ночи и ранние сумерки.',
    en: 'Late season: snowfall possible up high, cold nights and early dusk.'
  }
};

export const SEASON_NOTE: Record<Language, string> = {
  ky: 'Бийиктик жана ай боюнча баа — расмий көчкү божомолу эмес.',
  ru: 'Оценка по высоте и месяцу — не официальный лавинный прогноз.',
  en: 'Estimate from altitude and month — not an official avalanche forecast.'
};
