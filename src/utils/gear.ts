import type { Language } from './geo';

export interface GearRouteInput {
  maxElevationM: number;
  estimatedHours: number;
  difficulty: 'easy' | 'moderate' | 'hard';
  activityTypes?: string[];
}

export interface GearContext {
  /** 0-11, month of the planned hike (defaults to now). */
  month?: number;
  /** Forecast night minimum at the top of the route, if known. */
  nightTempC?: number | null;
}

export interface GearItem {
  id: string;
  text: Record<Language, string>;
}

const item = (id: string, ky: string, ru: string, en: string): GearItem => ({ id, text: { ky, ru, en } });

/**
 * Rule-based packing list for a route: a short core list for everyone, plus items driven by
 * altitude, duration, season, difficulty and the night forecast.
 */
export function buildGearList(route: GearRouteInput, ctx: GearContext = {}): GearItem[] {
  const month = ctx.month ?? new Date().getMonth();
  const winterSeason = month <= 3 || month >= 10; // Nov-Apr: ice and snow on most trails
  const high = route.maxElevationM >= 3000;
  const veryHigh = route.maxElevationM >= 3500;
  const multiDay = route.activityTypes?.includes('multi_day') || route.estimatedHours > 8;
  const waterLitres = Math.min(3, Math.max(1, Math.round(route.estimatedHours * 0.4 * 2) / 2));
  const nightTemp = ctx.nightTempC ?? null;

  const list: GearItem[] = [
    item(
      'water',
      `Суу: ${waterLitres} л же андан көп`,
      `Вода: от ${waterLitres} л`,
      `Water: at least ${waterLitres} L`
    ),
    item(
      'layers',
      'Жылуу катмар жана жамгырдан куртка',
      'Тёплый слой и куртка от дождя и ветра',
      'Warm layer and a wind/rain jacket'
    ),
    item(
      'sun',
      'Күнгө каршы көз айнек, баш кийим, SPF крем',
      'Солнцезащитные очки, головной убор, крем SPF',
      'Sunglasses, hat and SPF sunscreen'
    ),
    item(
      'light',
      'Баш фонарь жана заряддалган повербанк',
      'Налобный фонарь и заряженный повербанк',
      'Headlamp and a charged power bank'
    ),
    item('firstaid', 'Алгачкы жардам кутусу', 'Аптечка', 'First aid kit'),
    item(
      'food',
      'Тамак-аш жана калория запасы',
      'Перекус и запас еды на непредвиденную задержку',
      'Snacks plus spare food in case of delay'
    )
  ];

  if (high || (nightTemp !== null && nightTemp <= 0)) {
    list.push(
      item(
        'cold',
        'Жылуу шапка, колкап, пуховик',
        'Шапка, перчатки и пуховка',
        'Warm hat, gloves and an insulated jacket'
      )
    );
  }

  if (winterSeason || veryHigh) {
    list.push(
      item(
        'traction',
        'Ледоходдор (муз тиштер) — муз жана кар болушу мүмкүн',
        'Ледоходы (микрошипы) — возможны лёд и снег',
        'Microspikes — ice and snow are likely'
      )
    );
  }

  if (route.difficulty === 'hard' || high || multiDay) {
    list.push(item('poles', 'Треккинг таяктары', 'Треккинговые палки', 'Trekking poles'));
  }

  if (multiDay) {
    const bagRating =
      nightTemp !== null ? Math.min(0, Math.floor(nightTemp / 5) * 5 - 5) : high ? -10 : -5;
    list.push(
      item(
        'camp',
        `Чатыр, килемче жана уктоочу кап (${bagRating}°C чейин)`,
        `Палатка, коврик и спальник (комфорт до ${bagRating}°C)`,
        `Tent, sleeping mat and sleeping bag (comfort ${bagRating}°C)`
      ),
      item(
        'stove',
        'Горелка, газ жана сууну тазалоочу фильтр',
        'Горелка, газ и фильтр для воды',
        'Stove, gas and a water filter'
      )
    );
  }

  if (veryHigh) {
    list.push(
      item(
        'altitude',
        'Акырын көтөрүлүңүз: башыңыз ооруса — ылдый түшүңүз',
        'Набирайте высоту медленно: при головной боли — спускайтесь',
        'Climb slowly: if your head aches, go down'
      )
    );
  }

  list.push(
    item(
      'offline',
      'Маршруттун картасы офлайн жүктөлгөн, таймер иштетилген',
      'Карта маршрута скачана оффлайн, таймер «Я вернулся» включён',
      'Route map downloaded offline, return timer started'
    )
  );

  return list;
}
