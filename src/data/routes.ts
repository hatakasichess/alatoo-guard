import type { Language } from '../utils/geo';
import atlasRoutesRaw from './atlasRoutes.json';
import { ATLAS_NAME_OVERRIDES } from './atlasNameOverrides';
import { describeAtlasRoute, isPlaceholderSummary } from './atlasDescriptions';
import trailGeometriesRaw from './trailGeometries.json';
import { HIDDEN_ROUTE_REASONS } from './hiddenRoutes';
import guideTracksRaw from './guideTracks.json';
import guideRoutesRaw from './guideRoutes.json';
import type { GuideTrackEntry } from '../utils/guideTrackImport';

export type RescuePointType = 'signal' | 'shelter' | 'water' | 'hazard';
export type RegionCode =
  | 'chuy'
  | 'issykkul'
  | 'naryn'
  | 'jalalabad'
  | 'osh'
  | 'talas'
  | 'batken'
  | 'custom';

export type RouteCategory =
  | 'day_hike'
  | 'multi_day'
  | 'lake'
  | 'waterfall'
  | 'summit_pass'
  | 'canyon_gorge'
  | 'hot_spring'
  | 'horse_mtb';

export interface RescuePoint {
  id: string;
  type: RescuePointType;
  lat: number;
  lon: number;
  elevationM: number;
  name: Record<Language, string>;
  note: Record<Language, string>;
}

export interface MountainRoute {
  id: string;
  smsCode: string;
  regionCode: RegionCode;
  isCustom?: boolean;
  corridorId?: string;
  variantLabel?: Record<Language, string>;
  activityTypes?: RouteCategory[];
  sourceTag?: 'curated' | 'osm' | 'gpx';
  borderPermitRequired?: boolean;
  region: Record<Language, string>;
  name: Record<Language, string>;
  summary: Record<Language, string>;
  difficulty: 'easy' | 'moderate' | 'hard';
  distanceKm: number;
  estimatedHours: number;
  minElevationM: number;
  maxElevationM: number;
  trailhead: { lat: number; lon: number };
  summit: { lat: number; lon: number };
  /** [minLon, minLat, maxLon, maxLat] */
  bbox: [number, number, number, number];
  /** [lon, lat] GeoJSON LineString order. Empty for atlas routes until loadRouteTracks() finishes. */
  polyline: Array<[number, number]>;
  /** Stretches without a trail in OpenStreetMap, as [from, to] indexes of polyline points (src/utils/noTrail.ts). */
  noTrail?: Array<[number, number]>;
  /** Set by the production build while the track itself is still loading. */
  trackPointCount?: number;
  trackEnds?: [[number, number], [number, number]];
  elevationProfile?: number[];
  rescuePoints: RescuePoint[];
  /** Set when the line is a guide's GPS track (src/data/guideTracks.json), not the approximate one. */
  /** checkId: the guide check the track came from, so the guide's app can tell it went live. */
  guideTrack?: { guideName: string; guideOrg?: string; walkedOn: string; checkId?: string };
}

interface TrailGeometryEntry {
  distanceKm: number;
  minElevationM: number;
  maxElevationM: number;
  trailhead: { lat: number; lon: number };
  summit: { lat: number; lon: number };
  bbox: [number, number, number, number];
  elevationProfile: number[];
  polyline: Array<[number, number]>;
  noTrail?: Array<[number, number]>;
}

const GEO = trailGeometriesRaw as unknown as Record<string, TrailGeometryEntry>;

function midPointOf(id: string, ratio = 0.5): { lat: number; lon: number } {
  const pts = GEO[id].polyline;
  const idx = Math.min(pts.length - 1, Math.max(0, Math.round((pts.length - 1) * ratio)));
  return { lat: pts[idx][1], lon: pts[idx][0] };
}

/**
 * Community baseline mountain routes in Kyrgyzstan hydrated with real OpenStreetMap
 * trail geometries and Open-Meteo DEM elevation profiles.
 */
const FLAGSHIP_ROUTES: MountainRoute[] = [
  {
    id: 'ala-archa-aksai',
    smsCode: 'ALA-AKSAI',
    regionCode: 'chuy',
    corridorId: 'ala-archa-aksai',
    variantLabel: { ky: 'Классика', ru: 'Классика', en: 'Classic Trail' },
    activityTypes: ['day_hike', 'waterfall', 'canyon_gorge'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Ала-Арча улуттук паркы',
      ru: 'Чуйская обл. • Нацпарк Ала-Арча',
      en: 'Chuy Region • Ala-Archa National Park'
    },
    name: {
      ky: 'Ала-Арча — Ак-Сай шаркыратмасы',
      ru: 'Ала-Арча — Водопад Ак-Сай',
      en: 'Ala-Archa — Ak-Sai Waterfall'
    },
    summary: {
      ky: 'Эң популярдуу 1 күндүк маршрут. Кышында муз болот — кошка/муз тишсиз кооптуу.',
      ru: 'Самый популярный однодневный маршрут. Зимой и весной ледяные участки — нужны ледоходы.',
      en: 'Most popular day hike near Bishkek. Icy sections in winter/spring require microspikes.'
    },
    difficulty: 'moderate',
    estimatedHours: 4.5,
    ...GEO['ala-archa-aksai'],
    rescuePoints: [
      {
        id: 'aksai-camp-signal',
        type: 'signal',
        ...GEO['ala-archa-aksai'].trailhead,
        elevationM: GEO['ala-archa-aksai'].minElevationM,
        name: {
          ky: 'Альплагерь (Туруктуу байланыш)',
          ru: 'Альплагерь Ала-Арча (Связь 4G)',
          en: 'Ala-Archa Alplager (4G Signal)'
        },
        note: {
          ky: 'O!, Beeline, Mega бардык операторлор тартат. Куткаруу бекети жакын.',
          ru: 'Ловят O!, Beeline, Mega. База и пост спасения рядом.',
          en: 'O!, Beeline, Mega coverage. Base camp & park ranger post.'
        }
      },
      {
        id: 'aksai-ridge-signal',
        type: 'signal',
        ...midPointOf('ala-archa-aksai', 0.65),
        elevationM: 2510,
        name: {
          ky: 'Ачык кыр (Айрым байланыш)',
          ru: 'Открытый гребень (Ловит 2G/SMS)',
          en: 'Open Ridge (Weak 2G/SMS Spot)'
        },
        note: {
          ky: 'О! жана Beeline SMS жөнөтүүгө жетиштүү сигнал берет.',
          ru: 'Точка на открытом склоне, где обычно проходит SMS.',
          en: 'Exposed ridge where SMS messages frequently go through.'
        }
      },
      {
        id: 'aksai-broken-heart',
        type: 'shelter',
        ...midPointOf('ala-archa-aksai', 0.38),
        elevationM: 2320,
        name: {
          ky: '«Жарылган жүрөк» аянтчасы (Багыт)',
          ru: 'Поляна «Разбитое сердце» (Ориентир)',
          en: 'Broken Heart Rock (Landmark)'
        },
        note: {
          ky: 'Негизги багыт чекити, бул жерден адамдар көп өтөт.',
          ru: 'Главный ориентир на тропе, высокая проходимость людей.',
          en: 'Major trail landmark with frequent hikers passing by.'
        }
      },
      {
        id: 'aksai-water',
        type: 'water',
        ...midPointOf('ala-archa-aksai', 0.85),
        elevationM: 2640,
        name: {
          ky: 'Ак-Сай булагы',
          ru: 'Родник перед водопадом',
          en: 'Ak-Sai Trail Spring'
        },
        note: {
          ky: 'Таза тоо суусу (апрель–октябрь).',
          ru: 'Питьевая горная вода (апрель–октябрь).',
          en: 'Mountain spring water (April–October).'
        }
      },
      {
        id: 'aksai-hazard',
        type: 'hazard',
        ...GEO['ala-archa-aksai'].summit,
        elevationM: GEO['ala-archa-aksai'].maxElevationM,
        name: {
          ky: 'Тайгак таштар жана муз',
          ru: 'Мокрые скалы и наледь у водопада',
          en: 'Wet Rocks & Ice Zone'
        },
        note: {
          ky: 'Туман же караңгыда ылдый түшүү кооптуу.',
          ru: 'Опасность падения на мокрых камнях и льду.',
          en: 'High slip hazard near waterfall spray and dusk ice.'
        }
      }
    ]
  },
  {
    id: 'ala-archa-ratsek',
    smsCode: 'ALA-RATSEK',
    regionCode: 'chuy',
    corridorId: 'ala-archa-ratsek',
    variantLabel: { ky: 'Классика (Шаркыратма аркылуу)', ru: 'Классика через водопад', en: 'Classic via Waterfall' },
    activityTypes: ['day_hike', 'summit_pass', 'canyon_gorge'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Ала-Арча',
      ru: 'Чуйская обл. • Ала-Арча',
      en: 'Chuy Region • Ala-Archa'
    },
    name: {
      ky: 'Ала-Арча — Рацек үйү (3369 м)',
      ru: 'Ала-Арча — Хижина Рацека (3369 м)',
      en: 'Ala-Archa — Ratsek Hut (3369 m)'
    },
    summary: {
      ky: 'Бийик тоолуу альпинисттик маршрут. Бийиктик оорусу жана суук шамал коркунучу жогору.',
      ru: 'Высокогорный маршрут. Высокий риск горной болезни, сильного ветра и резкого похолодания.',
      en: 'High-altitude alpine climb. Significant risk of altitude sickness and sudden freeze.'
    },
    difficulty: 'hard',
    estimatedHours: 7.5,
    ...GEO['ala-archa-ratsek'],
    rescuePoints: [
      {
        id: 'ratsek-hut',
        type: 'shelter',
        ...GEO['ala-archa-ratsek'].summit,
        elevationM: GEO['ala-archa-ratsek'].maxElevationM,
        name: {
          ky: 'Рацек баш калка үйү',
          ru: 'Хижина Рацека (База альпинистов)',
          en: 'Ratsek Alpine Hut'
        },
        note: {
          ky: 'Таш үйлөр, чатыр аянтчасы, жайкысын дежурный гиддер болот.',
          ru: 'Каменные домики, летом дежурят альпинисты и гиды.',
          en: 'Stone shelters and camp platform; staffed in summer.'
        }
      },
      {
        id: 'ratsek-signal',
        type: 'signal',
        ...midPointOf('ala-archa-ratsek', 0.94),
        elevationM: 3320,
        name: {
          ky: 'Рацек таш кыры (Байланыш)',
          ru: 'Камень связи у Хижины Рацека',
          en: 'Ratsek Signal Rock'
        },
        note: {
          ky: 'Дөңсөөдө мезгил-мезгили менен SMS/O! тартат.',
          ru: 'На выступе над лагерем периодически ловит связь.',
          en: 'Rocky outcrop above camp where SMS/voice occasionally connects.'
        }
      },
      {
        id: 'ratsek-water',
        type: 'water',
        ...midPointOf('ala-archa-ratsek', 0.97),
        elevationM: 3350,
        name: {
          ky: 'Мөңгү булагы',
          ru: 'Ледниковый ручей у хижины',
          en: 'Glacial Stream at Hut'
        },
        note: {
          ky: 'Сууну кайнатып же чыпкалап ичиңиз.',
          ru: 'Воду рекомендуется кипятить или фильтровать.',
          en: 'Filter or boil glacial water before drinking.'
        }
      },
      {
        id: 'ratsek-moraine-hazard',
        type: 'hazard',
        ...midPointOf('ala-archa-ratsek', 0.78),
        elevationM: 3040,
        name: {
          ky: 'Тик морена жана шагыл (Сыпуха)',
          ru: 'Крутая морена и сыпучий склон',
          en: 'Steep Moraine & Scree'
        },
        note: {
          ky: 'Кечинде туман басканда чыйырдан адашуу өтө оңой.',
          ru: 'В тумане легко сбиться с тропы на камнях.',
          en: 'Easy to lose cairns in fog; follow GPS carefully.'
        }
      }
    ]
  },
  {
    id: 'ala-archa-uchitel',
    smsCode: 'ALA-UCHITEL',
    regionCode: 'chuy',
    corridorId: 'ala-archa-uchitel',
    variantLabel: { ky: 'Альплагерь → Учитель', ru: 'Альплагерь → Пик Учитель', en: 'Full Ascent from Alplager' },
    activityTypes: ['multi_day', 'summit_pass'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Ала-Арча',
      ru: 'Чуйская обл. • Ала-Арча',
      en: 'Chuy Region • Ala-Archa'
    },
    name: {
      ky: 'Ала-Арча — Учитель чокусу (4504 м)',
      ru: 'Ала-Арча — Пик Учитель (4504 м)',
      en: 'Ala-Archa — Peak Uchitel (4504 m)'
    },
    summary: {
      ky: 'Рацектен өйдө 4500 м бийиктикке чыгуу. Бийиктик оорусу, суук жана тик таштар кооптуу.',
      ru: 'Восхождение выше хижины Рацека до 4500 м. Требует акклиматизации, тёплой одежды и раннего выхода.',
      en: 'High-altitude 4500m summit push above Ratsek Hut. Requires acclimatization and early alpine start.'
    },
    difficulty: 'hard',
    estimatedHours: 11.0,
    ...GEO['ala-archa-uchitel'],
    rescuePoints: [
      {
        id: 'uchitel-ratsek-shelter',
        type: 'shelter',
        ...midPointOf('ala-archa-uchitel', 0.65),
        elevationM: 3369,
        name: {
          ky: 'Рацек үйү (Аралык база)',
          ru: 'Хижина Рацека (База ночёвки)',
          en: 'Ratsek Hut (Base Camp)'
        },
        note: {
          ky: 'Бийиктик оорусу башталса — ушул жерге ылдый түшүңүз.',
          ru: 'При первых признаках горняшки срочно спускайтесь сюда.',
          en: 'Descend here immediately if severe AMS symptoms appear.'
        }
      },
      {
        id: 'uchitel-summit-signal',
        type: 'signal',
        ...GEO['ala-archa-uchitel'].summit,
        elevationM: GEO['ala-archa-uchitel'].maxElevationM,
        name: {
          ky: 'Учитель чокусу (Ачык байланыш)',
          ru: 'Вершина Пика Учитель (Связь)',
          en: 'Peak Uchitel Summit (Signal)'
        },
        note: {
          ky: 'Бийиктик ачык болгондуктан Бишкек тараптан сигнал тартат.',
          ru: 'Прямая видимость на Бишкек, часто ловит 3G/4G и SMS.',
          en: 'Line-of-sight to Bishkek often yields cellular coverage.'
        }
      },
      {
        id: 'uchitel-ridge-hazard',
        type: 'hazard',
        ...midPointOf('ala-archa-uchitel', 0.88),
        elevationM: 4120,
        name: {
          ky: 'Кар-муз жана шагыл кыр',
          ru: 'Фирновый склон и крупная осыпь',
          en: 'Snow Slope & Loose Scree'
        },
        note: {
          ky: 'Таш кулоо коркунучу жана түшкү булут/туман.',
          ru: 'Риск камнепада и быстрой потери видимости после полудня.',
          en: 'Rockfall hazard and afternoon whiteouts.'
        }
      }
    ]
  },
  {
    id: 'alamedin-waterfall',
    smsCode: 'ALAMEDIN',
    regionCode: 'chuy',
    corridorId: 'alamedin-gorge',
    variantLabel: { ky: 'Дарыя бойлоп', ru: 'Вдоль реки', en: 'Along the River' },
    activityTypes: ['day_hike', 'canyon_gorge', 'hot_spring'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Аламүдүн капчыгайы',
      ru: 'Чуйская обл. • Аламединское ущелье',
      en: 'Chuy Region • Alamedin Gorge'
    },
    name: {
      ky: 'Аламүдүн капчыгайы — Дарыя бойлоп',
      ru: 'Аламединское ущелье — Вдоль реки',
      en: 'Alamedin Gorge — Riverside Trail'
    },
    summary: {
      ky: 'Карагай токойлуу жеңил-орточо маршрут. Көпүрөлөр жазында сууга толушу мүмкүн.',
      ru: 'Маршрут вдоль реки и арчового леса. В паводок переправы могут быть опасны.',
      en: 'Scenic pine gorge trail along the river. Watch river crossings during spring melt.'
    },
    difficulty: 'easy',
    estimatedHours: 3.0,
    ...GEO['alamedin-waterfall'],
    rescuePoints: [
      {
        id: 'alamedin-sanatorium-signal',
        type: 'signal',
        ...GEO['alamedin-waterfall'].trailhead,
        elevationM: GEO['alamedin-waterfall'].minElevationM,
        name: {
          ky: '«Жылуу суу» курорту (Байланыш)',
          ru: 'Санаторий «Тёплые ключи» (Связь)',
          en: 'Warm Springs Resort (Signal)'
        },
        note: {
          ky: 'Туруктуу байланыш, унаа жолу жана кароолчу.',
          ru: 'Стабильная связь, подъезд авто, охрана.',
          en: 'Reliable cell coverage, road access, staff on site.'
        }
      },
      {
        id: 'alamedin-shepherd-shelter',
        type: 'shelter',
        ...midPointOf('alamedin-waterfall', 0.425),
        elevationM: 1739,
        name: {
          ky: 'Койчу кошу / Чатыр жай',
          ru: 'Кошара чабана (летнее укрытие)',
          en: 'Shepherd Camp (Seasonal Shelter)'
        },
        note: {
          ky: 'Жайкысын чабандар жашайт, шамалдан калкалайт.',
          ru: 'Летом есть чабаны, можно укрыться от дождя.',
          en: 'Occupied in summer; wind/rain cover.'
        }
      },
      {
        id: 'alamedin-bridge-hazard',
        type: 'hazard',
        ...midPointOf('alamedin-waterfall', 0.725),
        elevationM: 1793,
        name: {
          ky: 'Дарыя кечүү (Суу ташкыны)',
          ru: 'Брод/мост через Аламедин',
          en: 'River Crossing Hazard'
        },
        note: {
          ky: 'Түштөн кийин суу көбөйөт. Жалгыз кечпеңиз.',
          ru: 'Во второй половине дня уровень воды поднимается.',
          en: 'Snowmelt raises water levels in the afternoon.'
        }
      }
    ]
  },
  {
    id: 'issyk-ata-waterfall',
    smsCode: 'ISSYK-ATA',
    regionCode: 'chuy',
    corridorId: 'issyk-ata-gorge',
    variantLabel: { ky: 'Мрамор шаркыратмасы', ru: 'До Мраморного водопада', en: 'To Marble Waterfall' },
    activityTypes: ['day_hike', 'waterfall', 'hot_spring'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Ысык-Ата капчыгайы',
      ru: 'Чуйская обл. • Ущелье Иссык-Ата',
      en: 'Chuy Region • Issyk-Ata Gorge'
    },
    name: {
      ky: 'Ысык-Ата — Мрамор шаркыратмасы',
      ru: 'Иссык-Ата — Мраморный водопад',
      en: 'Issyk-Ata — Marble Waterfall'
    },
    summary: {
      ky: 'Үй-бүлөлүк жеңил маршрут. Курорттон башталат, жазында беттер тайгак болот.',
      ru: 'Доступный маршрут от курорта Иссык-Ата к водопаду. Осторожнее на мокрых травяных склонах.',
      en: 'Accessible day hike from Issyk-Ata hot springs resort. Watch slippery grass slopes when wet.'
    },
    difficulty: 'easy',
    estimatedHours: 2.5,
    ...GEO['issyk-ata-waterfall'],
    rescuePoints: [
      {
        id: 'issykata-resort-signal',
        type: 'signal',
        ...GEO['issyk-ata-waterfall'].trailhead,
        elevationM: GEO['issyk-ata-waterfall'].minElevationM,
        name: {
          ky: 'Ысык-Ата курорту (Туруктуу байланыш)',
          ru: 'Курорт Иссык-Ата (Связь и медпункт)',
          en: 'Issyk-Ata Resort (Signal & First Aid)'
        },
        note: {
          ky: 'Туруктуу байланыш, дарыгерлер жана автожол.',
          ru: 'Уверенный приём сети, медпункт курорта, асфальт.',
          en: 'Full signal, resort clinic, paved road access.'
        }
      },
      {
        id: 'issykata-water',
        type: 'water',
        ...GEO['issyk-ata-waterfall'].summit,
        elevationM: GEO['issyk-ata-waterfall'].maxElevationM,
        name: {
          ky: 'Мрамор шаркыратмасы (Суу)',
          ru: 'Мраморный водопад (Вода)',
          en: 'Marble Waterfall Stream'
        },
        note: {
          ky: 'Тоо суусу. Жардын четине өтө жакын барбаңыз.',
          ru: 'Горный поток; не подходите к мокрому краю скал.',
          en: 'Mountain stream; stay back from wet cliff ledges.'
        }
      }
    ]
  },
  {
    id: 'kegeti-koltor',
    smsCode: 'KEGETI-KT',
    regionCode: 'chuy',
    corridorId: 'kegeti-koltor',
    variantLabel: { ky: 'Кегети → Көл-Төр', ru: 'Классика к озеру', en: 'Classic Lake Trail' },
    activityTypes: ['day_hike', 'lake', 'canyon_gorge'],
    sourceTag: 'curated',
    region: {
      ky: 'Чүй облусу • Кегети капчыгайы',
      ru: 'Чуйская обл. • Ущелье Кегети',
      en: 'Chuy Region • Kegeti Gorge'
    },
    name: {
      ky: 'Кегети капчыгайы — Көл-Төр багыты',
      ru: 'Ущелье Кегети — Маршрут к Кёль-Тору',
      en: 'Kegeti Gorge — Kol-Tor Approach'
    },
    summary: {
      ky: 'Карагай токойлуу тоо маршруту. Капчыгай ичинде байланыш тез жоголот.',
      ru: 'Горный подъём по ущелью Кегети. Связь пропадает сразу за въездом в лес.',
      en: 'Forested gorge climb in Kegeti valley. Mobile coverage disappears quickly beyond the entrance.'
    },
    difficulty: 'moderate',
    estimatedHours: 5.0,
    ...GEO['kegeti-koltor'],
    rescuePoints: [
      {
        id: 'kegeti-base-signal',
        type: 'signal',
        ...GEO['kegeti-koltor'].trailhead,
        elevationM: GEO['kegeti-koltor'].minElevationM,
        name: {
          ky: 'Кегети кире бериши (Байланыш)',
          ru: 'Вход в ущелье Кегети (Связь)',
          en: 'Kegeti Entrance (Signal)'
        },
        note: {
          ky: 'Токойго кирер алдындагы акыркы туруктуу байланыш чекити.',
          ru: 'Последняя уверенная точка связи перед ущельем.',
          en: 'Last reliable cell reception before entering the gorge.'
        }
      },
      {
        id: 'kegeti-forest-shelter',
        type: 'shelter',
        ...midPointOf('kegeti-koltor', 0.52),
        elevationM: 1690,
        name: {
          ky: 'Карагайлуу конуш (Капчыгай)',
          ru: 'Лесная поляна (Ориентир)',
          en: 'Forest Clearing Landmark'
        },
        note: {
          ky: 'Жамгырдан коргонууга ыңгайлуу жай.',
          ru: 'Укрытие от дождя и ветра на середине пути.',
          en: 'Mid-route rain cover.'
        }
      },
      {
        id: 'kegeti-water',
        type: 'water',
        ...midPointOf('kegeti-koltor', 0.8),
        elevationM: 1810,
        name: {
          ky: 'Кегети суусу',
          ru: 'Горная река Кегети',
          en: 'Kegeti River Stream'
        },
        note: {
          ky: 'Агымы катуу — жээкте этият болуңуз.',
          ru: 'Быстрое течение — соблюдайте осторожность у берега.',
          en: 'Fast current — use caution near banks.'
        }
      }
    ]
  },
  {
    id: 'karakol-alakul',
    smsCode: 'ALAKUL',
    regionCode: 'issykkul',
    corridorId: 'alakul-lake',
    variantLabel: { ky: 'Каракол → Ала-Көл', ru: 'Каракол → Озеро (классика)', en: 'Karakol → Lake Classic' },
    activityTypes: ['multi_day', 'lake', 'summit_pass'],
    sourceTag: 'curated',
    region: {
      ky: 'Ысык-Көл облусу • Каракол',
      ru: 'Иссык-Кульская обл. • Каракол',
      en: 'Issyk-Kul Region • Karakol'
    },
    name: {
      ky: 'Каракол — Ала-Көл көлү (3532 м)',
      ru: 'Каракол — Озеро Ала-Куль (3532 м)',
      en: 'Karakol — Ala-Kul Lake (3532 m)'
    },
    summary: {
      ky: 'Көп күндүк бийик тоо маршруту. Байланыш жок. Суук, туман жана шагыл тик эңиш кооптуу.',
      ru: 'Популярный многодневный трек без связи. Высота >3500 м, резкие штормы и крутая сыпуха.',
      en: 'Multi-day high-altitude trek with zero coverage. Above 3500 m with steep scree and sudden storms.'
    },
    difficulty: 'hard',
    estimatedHours: 13.0,
    ...GEO['karakol-alakul'],
    rescuePoints: [
      {
        id: 'alakul-sirota-shelter',
        type: 'shelter',
        ...midPointOf('karakol-alakul', 0.716),
        elevationM: 2965,
        name: {
          ky: '«Сирота» лагери / Жыгач үй',
          ru: 'Лагерь «Сирота» (Сруб и палатки)',
          en: 'Sirota Camp (Log Shelter)'
        },
        note: {
          ky: 'Суу бар, жайкысын боз үй лагерлери иштейт.',
          ru: 'Есть вода и укрытие; летом работает юрточный лагерь.',
          en: 'Water source & shelter; seasonal yurt camps nearby.'
        }
      },
      {
        id: 'alakul-pass-signal',
        type: 'signal',
        ...GEO['karakol-alakul'].summit,
        elevationM: 3532,
        name: {
          ky: 'Ала-Көл жээги / Кыр (Сейрек байланыш)',
          ru: 'Гребень над Ала-Кулем (Иногда 2G)',
          en: 'Ala-Kul Ridge (Occasional 2G)'
        },
        note: {
          ky: 'Бийик кырдын үстүндө кээде SMS өтөт.',
          ru: 'На высокой точке перевала/гребня иногда пробивается SMS.',
          en: 'High ridge occasionally catches faint 2G for SMS.'
        }
      },
      {
        id: 'alakul-pass-hazard',
        type: 'hazard',
        ...midPointOf('karakol-alakul', 0.946),
        elevationM: 3614,
        name: {
          ky: 'Тик шагыл жана кар (Сыпуха)',
          ru: 'Крутая сыпуха перед озером',
          en: 'Steep Scree Ascent/Descent'
        },
        note: {
          ky: 'Треккинг таякчасысыз басуу кооптуу.',
          ru: 'Крутой осыпной склон, часты травмы голеностопа.',
          en: 'Steep loose gravel; high ankle injury risk.'
        }
      }
    ]
  },
  {
    id: 'jeti-oguz-kokzhaiyk',
    smsCode: 'JETI-OGUZ',
    regionCode: 'issykkul',
    corridorId: 'jeti-oguz-kokzhaiyk',
    variantLabel: { ky: 'Курорт → Көк-Жайык', ru: 'Курорт → Кок-Жайык', en: 'Resort → Kok-Zhaiyk' },
    activityTypes: ['day_hike', 'waterfall', 'canyon_gorge'],
    sourceTag: 'curated',
    region: {
      ky: 'Ысык-Көл облусу • Жети-Өгүз',
      ru: 'Иссык-Кульская обл. • Джети-Огуз',
      en: 'Issyk-Kul Region • Jeti-Oguz'
    },
    name: {
      ky: 'Жети-Өгүз — Көк-Жайык жайлоосу',
      ru: 'Джети-Огуз — Долина Кок-Жайык',
      en: 'Jeti-Oguz — Kok-Zhaiyk Valley'
    },
    summary: {
      ky: 'Кызыл аскалардан Көк-Жайык жайлоосуна баруучу кооз жол. Шаркыратмага бет тик.',
      ru: 'Живописная долина от курорта Джети-Огуз к пастбищу Кок-Жайык и водопаду «Девичьи косы».',
      en: 'Scenic valley trek from red cliffs of Jeti-Oguz to Kok-Zhaiyk pasture and waterfall.'
    },
    difficulty: 'easy',
    estimatedHours: 3.5,
    ...GEO['jeti-oguz-kokzhaiyk'],
    rescuePoints: [
      {
        id: 'jetioguz-resort-signal',
        type: 'signal',
        ...GEO['jeti-oguz-kokzhaiyk'].trailhead,
        elevationM: GEO['jeti-oguz-kokzhaiyk'].minElevationM,
        name: {
          ky: 'Жети-Өгүз курорту (Байланыш)',
          ru: 'Курорт Джети-Огуз (Связь 4G)',
          en: 'Jeti-Oguz Resort (4G Signal)'
        },
        note: {
          ky: 'Бардык операторлор тартат, унаа жолу бар.',
          ru: 'Стабильная связь всех операторов и подъезд авто.',
          en: 'Full cell coverage and vehicle access.'
        }
      },
      {
        id: 'kokzhaiyk-yurts',
        type: 'shelter',
        ...GEO['jeti-oguz-kokzhaiyk'].summit,
        elevationM: GEO['jeti-oguz-kokzhaiyk'].maxElevationM,
        name: {
          ky: 'Көк-Жайык боз үй лагери',
          ru: 'Юрточный лагерь Кок-Жайык',
          en: 'Kok-Zhaiyk Yurt Camp'
        },
        note: {
          ky: 'Май–сентябрь айларында боз үйлөр иштейт.',
          ru: 'С мая по сентябрь стоят юрты, есть горячий чай и укрытие.',
          en: 'Seasonal yurts May–September with shelter and local hosts.'
        }
      }
    ]
  },
  {
    id: 'sonkul-kyzart',
    smsCode: 'SONKUL-KYZ',
    regionCode: 'naryn',
    corridorId: 'sonkul-approaches',
    variantLabel: { ky: 'Кызарт → Түндүк жээк', ru: 'Через Кызарт (Классика)', en: 'Via Kyzart Classic' },
    activityTypes: ['multi_day', 'lake', 'horse_mtb', 'summit_pass'],
    sourceTag: 'curated',
    region: {
      ky: 'Нарын облусу • Соң-Көл',
      ru: 'Нарынская обл. • Сон-Кёль',
      en: 'Naryn Region • Son-Kul'
    },
    name: {
      ky: 'Кызарт — Соң-Көл (Түндүк жээги)',
      ru: 'Кызарт — Озеро Сон-Кёль (Северный берег)',
      en: 'Kyzart — Son-Kul North Shore'
    },
    summary: {
      ky: '3000 м бийиктиктеги ачык жайлоо. Суук шамал, жамгыр жана байланыш жок.',
      ru: 'Высокогорное плато >3000 м. Сильные ветры, резкое падение температуры ночью, нет связи.',
      en: 'Open 3000m+ alpine plateau. Strong winds, freezing nights even in summer, no coverage.'
    },
    difficulty: 'hard',
    estimatedHours: 8.0,
    ...GEO['sonkul-kyzart'],
    rescuePoints: [
      {
        id: 'kyzart-signal',
        type: 'signal',
        ...GEO['sonkul-kyzart'].trailhead,
        elevationM: GEO['sonkul-kyzart'].minElevationM,
        name: {
          ky: 'Кызарт айылы (Акыркы байланыш)',
          ru: 'Село Кызарт (Последняя связь)',
          en: 'Kyzart Village (Last Signal)'
        },
        note: {
          ky: 'Жолго чыгарда таймерди ушул жерден күйгүзүңүз.',
          ru: 'Включите таймер безопасности перед выходом из села.',
          en: 'Arm safety timer here before leaving cell coverage.'
        }
      },
      {
        id: 'sonkul-chaban-shelter',
        type: 'shelter',
        ...midPointOf('sonkul-kyzart', 0.559),
        elevationM: 3036,
        name: {
          ky: 'Жайлоодогу боз үйлөр (Конуш)',
          ru: 'Стойбище чабанов на перевале',
          en: 'Shepherd Yurts En Route'
        },
        note: {
          ky: 'Жайкысын атчандар жана чабандар болот.',
          ru: 'Летом здесь стоят чабаны и конные гиды.',
          en: 'Summer shepherd & horse-trekking camps.'
        }
      },
      {
        id: 'sonkul-shore-shelter',
        type: 'shelter',
        ...GEO['sonkul-kyzart'].summit,
        elevationM: 3016,
        name: {
          ky: 'Соң-Көл боз үй лагерлери',
          ru: 'Юрточные лагеря Соң-Кёль',
          en: 'Son-Kul Yurt Camps'
        },
        note: {
          ky: 'Айрым лагерлерде спутник/жогорку кырда алсыз байланыш бар.',
          ru: 'Кемпинги у озера (май–сентябрь); холод до -5°C ночью.',
          en: 'Lakeside yurt camps (May–Sep); night frosts common.'
        }
      }
    ]
  },
  {
    id: 'naryn-kelsuu',
    smsCode: 'KEL-SUU',
    regionCode: 'naryn',
    corridorId: 'kel-suu-canyon',
    variantLabel: { ky: 'Көк-Кыя → Көл-Суу', ru: 'Классика к озеру', en: 'Kok-Kiya Valley Classic' },
    activityTypes: ['day_hike', 'lake', 'canyon_gorge'],
    sourceTag: 'curated',
    borderPermitRequired: true,
    region: {
      ky: 'Нарын облусу • Көк-Кыя өрөөнү',
      ru: 'Нарынская обл. • Долина Кок-Кыя',
      en: 'Naryn Region • Kok-Kiya Valley'
    },
    name: {
      ky: 'Көк-Кыя — Көл-Суу көлү (3514 м)',
      ru: 'Кок-Кыя — Озеро Кёль-Суу (3514 м)',
      en: 'Kok-Kiya — Kel-Suu Lake (3514 m)'
    },
    summary: {
      ky: 'Чек ара зонасы (уруксат керек)! Саздуу өрөөн, 4x4 унаа гана өтөт, байланыш такыр жок.',
      ru: 'НУЖЕН ПОГРАНПРОПУСК! Заболоченная долина (только 4x4/пешком), связи нет, ночной мороз.',
      en: 'BORDER PERMIT REQUIRED! Boggy valley (4x4 or foot only), zero coverage, sub-zero nights.'
    },
    difficulty: 'hard',
    estimatedHours: 6.5,
    ...GEO['naryn-kelsuu'],
    rescuePoints: [
      {
        id: 'kelsuu-camp-shelter',
        type: 'shelter',
        ...GEO['naryn-kelsuu'].trailhead,
        elevationM: GEO['naryn-kelsuu'].minElevationM,
        name: {
          ky: 'Көк-Кыя боз үй лагерлери',
          ru: 'Юрточный лагерь в Кок-Кыя',
          en: 'Kok-Kiya Yurt Camp'
        },
        note: {
          ky: 'Чек ара постунан кийинки негизги түнөө жайы.',
          ru: 'Базовый лагерь после погранпоста; радиосвязь у егерей.',
          en: 'Base camp beyond border checkpoint; locals have 4x4 access.'
        }
      },
      {
        id: 'kelsuu-bog-hazard',
        type: 'hazard',
        ...midPointOf('naryn-kelsuu', 0.5),
        elevationM: 3440,
        name: {
          ky: 'Саздуу өрөөн жана дарыя кечүү',
          ru: 'Заболоченный брод (риск застрять)',
          en: 'Boggy Valley & River Crossing'
        },
        note: {
          ky: 'Жеңил унаа батып калат. Түштөн кийин суу көбөйөт.',
          ru: 'Обычные авто застревают в болоте; брод глубже к вечеру.',
          en: 'Sedans get stuck in mud; afternoon snowmelt swells crossings.'
        }
      }
    ]
  },
  {
    id: 'jalalabad-sarychelek',
    smsCode: 'SARY-CHELEK',
    regionCode: 'jalalabad',
    corridorId: 'sary-chelek-reserve',
    variantLabel: { ky: 'Негизги жээк жолу', ru: 'Классика (основное озеро)', en: 'Main Lake Trail' },
    activityTypes: ['day_hike', 'lake'],
    sourceTag: 'curated',
    region: {
      ky: 'Жалал-Абад облусу • Сары-Челек коругу',
      ru: 'Джалал-Абадская обл. • Сары-Челек',
      en: 'Jalal-Abad Region • Sary-Chelek Reserve'
    },
    name: {
      ky: 'Сары-Челек — Корук көлү',
      ru: 'Сары-Челек — Заповедное озеро',
      en: 'Sary-Chelek — Biosphere Lake Trail'
    },
    summary: {
      ky: 'Корук ичиндеги токой жолу. Корук кызматкерлеринен каттоодон өтүңүз.',
      ru: 'Живописная тропа по заповеднику. На КПП Аркит оформите вход и отметьтесь у егерей.',
      en: 'Protected biosphere reserve trail. Register at Arkyt checkpoint with park rangers.'
    },
    difficulty: 'easy',
    estimatedHours: 4.0,
    ...GEO['jalalabad-sarychelek'],
    rescuePoints: [
      {
        id: 'sarychelek-gate-signal',
        type: 'signal',
        ...GEO['jalalabad-sarychelek'].trailhead,
        elevationM: GEO['jalalabad-sarychelek'].minElevationM,
        name: {
          ky: 'Аркыт КПП (Корук бекети)',
          ru: 'КПП заповедника (Егери и связь)',
          en: 'Reserve Gate (Rangers & Signal)'
        },
        note: {
          ky: 'Куткаруу жана кирүү посту.',
          ru: 'Пост охраны заповедника, слабый мобильный сигнал.',
          en: 'Park ranger station with intermittent mobile coverage.'
        }
      },
      {
        id: 'sarychelek-water',
        type: 'water',
        ...GEO['jalalabad-sarychelek'].summit,
        elevationM: GEO['jalalabad-sarychelek'].maxElevationM,
        name: {
          ky: 'Сары-Челек жээги',
          ru: 'Берег озера Сары-Челек',
          en: 'Sary-Chelek Lakeside'
        },
        note: {
          ky: 'Сууга түшүүгө тыюу салынат (корук эрежеси).',
          ru: 'Купание запрещено правилами биосферного заповедника.',
          en: 'Swimming prohibited inside the biosphere reserve.'
        }
      }
    ]
  },
  {
    id: 'jalalabad-arslanbob',
    smsCode: 'ARSLANBOB',
    regionCode: 'jalalabad',
    corridorId: 'arslanbob-trails',
    variantLabel: { ky: 'Шаркыратма & Токой', ru: 'Водопад и ореховый лес', en: 'Waterfall & Forest' },
    activityTypes: ['day_hike', 'waterfall'],
    sourceTag: 'curated',
    region: {
      ky: 'Жалал-Абад облусу • Арстанбап',
      ru: 'Джалал-Абадская обл. • Арсланбоб',
      en: 'Jalal-Abad Region • Arslanbob'
    },
    name: {
      ky: 'Арстанбап — Шаркыратма & Жаңгак токою',
      ru: 'Арсланбоб — Водопад и ореховый лес',
      en: 'Arslanbob — Waterfall & Walnut Forest'
    },
    summary: {
      ky: 'Дүйнөдөгү эң чоң жаңгак токою. Токой ичиндеги чиеленишкен чыйырларда адашуу мүмкүн.',
      ru: 'Крупнейший реликтовый ореховый лес. Множество развилок троп — держите запись обратного следа.',
      en: 'World’s largest natural walnut forest. Many branching paths — keep backtrack recording enabled.'
    },
    difficulty: 'easy',
    estimatedHours: 3.5,
    ...GEO['jalalabad-arslanbob'],
    rescuePoints: [
      {
        id: 'arslanbob-center-signal',
        type: 'signal',
        ...GEO['jalalabad-arslanbob'].trailhead,
        elevationM: GEO['jalalabad-arslanbob'].minElevationM,
        name: {
          ky: 'Арстанбап борбору (Байланыш 4G)',
          ru: 'Центр Арсланбоба (Связь 4G и CBT)',
          en: 'Arslanbob Center (4G & CBT Office)'
        },
        note: {
          ky: 'Туруктуу байланыш, гиддер жана тез жардам.',
          ru: 'Устойчивая связь, офис CBT, местные гиды.',
          en: 'Reliable cell service, CBT office, local guides.'
        }
      },
      {
        id: 'arslanbob-waterfall-hazard',
        type: 'hazard',
        ...midPointOf('jalalabad-arslanbob', 0.404),
        elevationM: 1596,
        name: {
          ky: 'Шаркыратма тепкичтери (Тайгак)',
          ru: 'Мокрые ступени и камни у водопада',
          en: 'Slippery Waterfall Steps'
        },
        note: {
          ky: 'Таштар суудан тайгак болот.',
          ru: 'Скользкие камни от водяной пыли.',
          en: 'Rocks are slick from waterfall mist.'
        }
      }
    ]
  },
  {
    id: 'osh-tulpar-travellers',
    smsCode: 'LENIN-PASS',
    regionCode: 'osh',
    corridorId: 'peak-lenin-achiktash',
    variantLabel: { ky: 'Саякатчылар ашуусу (4128 м)', ru: 'До пер. Путешественников', en: 'To Travellers Pass' },
    activityTypes: ['day_hike', 'summit_pass', 'lake'],
    sourceTag: 'curated',
    borderPermitRequired: true,
    region: {
      ky: 'Ош облусу • Алай өрөөнү (Ленин чокусу)',
      ru: 'Ошская обл. • Алай / Пик Ленина',
      en: 'Osh Region • Alay / Peak Lenin Base'
    },
    name: {
      ky: 'Тулпар-Көл — Саякатчылар ашуусу (4128 м)',
      ru: 'Тулпар-Кёль — Перевал Путешественников',
      en: 'Tulpar-Kol — Travellers Pass (4128 m)'
    },
    summary: {
      ky: 'Ачык-Таш базалык лагеринен бийик ашууга чыгуу. Бийиктик оорусу (4100м+) жана аба ырайы кескин өзгөрөт.',
      ru: 'Высокогорный трек через Базовый лагерь (Ачик-Таш). Выше 4000 м высок риск горной болезни и резкой метели.',
      en: 'High-altitude trek via Achik-Tash Base Camp. Rapid weather shifts & altitude sickness risk above 4000 m.'
    },
    difficulty: 'hard',
    estimatedHours: 6.5,
    ...GEO['osh-tulpar-travellers'],
    rescuePoints: [
      {
        id: 'tulparkol-camp-signal',
        type: 'signal',
        ...GEO['osh-tulpar-travellers'].trailhead,
        elevationM: GEO['osh-tulpar-travellers'].minElevationM,
        name: {
          ky: 'Тулпар-Көл боз үй лагери (Байланыш / МЧС посту)',
          ru: 'Лагерь Тулпар-Кёль / Ачик-Таш (Связь)',
          en: 'Tulpar-Kol / Achik-Tash Yurt Camp (Signal)'
        },
        note: {
          ky: 'Жайкы сезондо базалык лагерде медик, радио байланыш жана спутник бар.',
          ru: 'Летом работают гиды, медпункт, радиосвязь и связь на возвышенностях.',
          en: 'Summer season yurt camps, base medics, and VHF radio support.'
        }
      },
      {
        id: 'travellers-pass-hazard',
        type: 'hazard',
        ...GEO['osh-tulpar-travellers'].summit,
        elevationM: GEO['osh-tulpar-travellers'].maxElevationM,
        name: {
          ky: 'Саякатчылар ашуусу (Бийиктик 4120м+)',
          ru: 'Перевал Путешественников (Высота 4120м+)',
          en: 'Travellers Pass (4120m+ Exposure)'
        },
        note: {
          ky: 'Катуу шамал, кар жана бийиктик оорусу коркунучу. Түштөн кийин аба ырайы бузулат.',
          ru: 'Сильный ветер, осыпи, риск гипоксии и пурги во второй половине дня.',
          en: 'High wind, loose scree, hypoxia & afternoon whiteout hazard.'
        }
      }
    ]
  },
  {
    id: 'talas-beshtash',
    smsCode: 'BESHTASH',
    regionCode: 'talas',
    corridorId: 'besh-tash-park',
    variantLabel: { ky: 'Негизги капчыгай', ru: 'Долина и горное озеро', en: 'Gorge & Lake Trail' },
    activityTypes: ['day_hike', 'lake', 'canyon_gorge'],
    sourceTag: 'curated',
    region: {
      ky: 'Талас облусу • Беш-Таш улуттук паркы',
      ru: 'Таласская обл. • Нацпарк Беш-Таш',
      en: 'Talas Region • Besh-Tash National Park'
    },
    name: {
      ky: 'Беш-Таш капчыгайы — Тоо көлү',
      ru: 'Беш-Таш — Ущелье и горный маршрут',
      en: 'Besh-Tash Gorge & Alpine Approach'
    },
    summary: {
      ky: 'Талас Ала-Тоосунун узун капчыгайы. Төмөнкү бөлүгүндө токой жана суу мол, өйдөлөгөндө байланыш өчөт.',
      ru: 'Живописное ущелье Таласского Ала-Тоо. Вдоль реки есть родники; выше кордона сотовая связь пропадает.',
      en: 'Scenic gorge in Talas Ala-Too. Reliable river water along the valley; cell signal drops above the park gate.'
    },
    difficulty: 'moderate',
    estimatedHours: 5.5,
    ...GEO['talas-beshtash'],
    rescuePoints: [
      {
        id: 'beshtash-gate-signal',
        type: 'signal',
        ...GEO['talas-beshtash'].trailhead,
        elevationM: GEO['talas-beshtash'].minElevationM,
        name: {
          ky: 'Беш-Таш паркынын кире бериши (Байланыш)',
          ru: 'Кордон нацпарка Беш-Таш (Связь)',
          en: 'Besh-Tash Park Ranger Post (Signal)'
        },
        note: {
          ky: 'Парк кызматкерлеринин посту жана акыркы туруктуу байланыш.',
          ru: 'Пост егерей нацпарка и последняя точка устойчивой сотовой связи.',
          en: 'Park ranger checkpoint and last reliable mobile signal.'
        }
      },
      {
        id: 'beshtash-river-water',
        type: 'water',
        ...midPointOf('talas-beshtash', 0.45),
        elevationM: 2050,
        name: {
          ky: 'Беш-Таш дарыясынын жээги (Суу)',
          ru: 'Долина реки Беш-Таш (Вода)',
          en: 'Besh-Tash River Valley (Water)'
        },
        note: {
          ky: 'Сууну кайнатып же чыпкалап ичүү сунушталат.',
          ru: 'Чистый поток; желательно кипятить или фильтровать из-за пастбищ выше.',
          en: 'Glacial stream; filter or boil due to summer pastures upstream.'
        }
      }
    ]
  },
  {
    id: 'batken-aigultash',
    smsCode: 'AIGUL-BTK',
    regionCode: 'batken',
    corridorId: 'aigul-tash-reserve',
    variantLabel: { ky: 'Кара-Булактан чыгуу', ru: 'От Кара-Булака', en: 'From Kara-Bulak' },
    activityTypes: ['day_hike', 'summit_pass'],
    sourceTag: 'curated',
    region: {
      ky: 'Баткен облусу • Айгүл-Таш коругу',
      ru: 'Баткенская обл. • Гора Айгуль-Таш',
      en: 'Batken Region • Aigul-Tash Reserve'
    },
    name: {
      ky: 'Кара-Булак — Айгүл-Таш чокусу',
      ru: 'Кара-Булак — Заповедник Айгуль-Таш',
      en: 'Kara-Bulak — Aigul-Tash Reserve'
    },
    summary: {
      ky: 'Айгүл гүлү өскөн уникалдуу аскалуу тоо. Жайында абдан ысык, суу өтө аз — жетиштүү суу ала жүрүңүз.',
      ru: 'Уникальный горный склон с цветком Айгуль. Летом сильная жара и нет источников воды — берите запас минимум 2 л.',
      en: 'Rocky reserve famous for the endemic Aigul flower. Very hot & dry in summer — carry at least 2L of water.'
    },
    difficulty: 'moderate',
    estimatedHours: 3.5,
    ...GEO['batken-aigultash'],
    rescuePoints: [
      {
        id: 'karabulak-signal',
        type: 'signal',
        ...GEO['batken-aigultash'].trailhead,
        elevationM: GEO['batken-aigultash'].minElevationM,
        name: {
          ky: 'Кара-Булак айылы (Туруктуу 4G)',
          ru: 'Село Кара-Булак (Устойчивая связь 4G)',
          en: 'Kara-Bulak Village (Reliable 4G)'
        },
        note: {
          ky: 'Тоого чыгар алдындагы соңку суу жана байланыш чекити.',
          ru: 'Последняя точка набора воды и стабильного 4G перед подъёмом.',
          en: 'Last water refill point and stable 4G before the ascent.'
        }
      },
      {
        id: 'aigultash-heat-hazard',
        type: 'hazard',
        ...GEO['batken-aigultash'].summit,
        elevationM: GEO['batken-aigultash'].maxElevationM,
        name: {
          ky: 'Күн уруу жана суу тартыштыгы',
          ru: 'Безводный склон / Риск теплового удара',
          en: 'Dry Exposed Ridge / Heatstroke Risk'
        },
        note: {
          ky: 'Көлөкө жана булак жок. Таштар кургак жана сыйгалак.',
          ru: 'Нет тени и родников. Крутая осыпь и высокий риск обезвоживания летом.',
          en: 'No shade or springs. Loose rock and dehydration risk in warm months.'
        }
      }
    ]
  }
];

const SEEN_ROUTE_IDS = new Set<string>(FLAGSHIP_ROUTES.map((r) => r.id));

const GUIDE_TRACKS = guideTracksRaw as unknown as Record<string, GuideTrackEntry>;
/** New routes that guides proposed, added by scripts/apply-guide-track.mjs. */
const GUIDE_ROUTES = guideRoutesRaw as unknown as MountainRoute[];

/** Swaps the approximate line for a guide's GPS track, made by scripts/apply-guide-track.mjs. */
function withGuideTrack(r: MountainRoute): MountainRoute {
  const g = GUIDE_TRACKS[r.id];
  if (!g) return r;
  return {
    ...r,
    distanceKm: g.distanceKm,
    estimatedHours: g.estimatedHours,
    minElevationM: g.minElevationM,
    maxElevationM: g.maxElevationM,
    trailhead: g.trailhead,
    summit: g.summit,
    bbox: g.bbox,
    elevationProfile: g.elevationProfile,
    polyline: g.polyline,
    noTrail: undefined,
    trackPointCount: undefined,
    trackEnds: undefined,
    guideTrack: { guideName: g.guideName, guideOrg: g.guideOrg, walkedOn: g.walkedOn, checkId: g.checkId }
  };
}

/** Atlas routes as shown in the app: better names, real summaries, hidden ones left out. */
function prepareAtlasRoutes(raw: MountainRoute[]): MountainRoute[] {
  return raw
    .map((r) => {
      const override = ATLAS_NAME_OVERRIDES[r.id];
      return {
        ...r,
        name: override ? { ky: override[0], ru: override[1], en: override[2] } : r.name,
        summary: isPlaceholderSummary(r.summary) ? describeAtlasRoute(r) : r.summary
      };
    })
    .filter((r) => !SEEN_ROUTE_IDS.has(r.id) && (!(r.id in HIDDEN_ROUTE_REASONS) || r.id in GUIDE_TRACKS))
    .map(withGuideTrack);
}

// A hidden route comes back once a guide's track replaces the line that got it hidden.
// In a production build atlasRoutes.json is empty here and the atlas joins in loadAtlasRoutes.
export const MOUNTAIN_ROUTES: MountainRoute[] = [
  ...FLAGSHIP_ROUTES.map(withGuideTrack),
  ...prepareAtlasRoutes(atlasRoutesRaw as unknown as MountainRoute[]),
  ...GUIDE_ROUTES.map(withGuideTrack)
];

let routesSnapshot: MountainRoute[] | null = null;
let atlasPromise: Promise<void> | null = null;
let tracksPromise: Promise<void> | null = null;
const tracksListeners = new Set<() => void>();

function publishRoutes() {
  routesSnapshot = [...MOUNTAIN_ROUTES];
  tracksListeners.forEach((listener) => listener());
}

/**
 * Loads the atlas routes, which a production build keeps out of the first load: the SOS screen
 * and the flagship routes show up without them. Puts them between the flagship and the guide
 * routes, the order of the full list, and notifies subscribers. Safe to call many times;
 * resolves at once in dev and tests.
 */
export function loadAtlasRoutes(): Promise<void> {
  if (!atlasPromise) {
    atlasPromise = import('virtual:atlas-routes').then(({ default: raw }) => {
      if (!raw) return;
      MOUNTAIN_ROUTES.splice(FLAGSHIP_ROUTES.length, 0, ...prepareAtlasRoutes(raw as MountainRoute[]));
      publishRoutes();
    });
    atlasPromise.catch(() => {
      atlasPromise = null;
    });
  }
  return atlasPromise;
}

/**
 * Loads the atlas tracks, which a production build keeps in their own file so the first screen
 * appears sooner, after the atlas routes. Replaces each route in MOUNTAIN_ROUTES with a copy that
 * has its track and notifies subscribers. Safe to call many times; resolves at once in dev and tests.
 */
export function loadRouteTracks(): Promise<void> {
  if (!tracksPromise) {
    tracksPromise = loadAtlasRoutes().then(() => import('virtual:atlas-tracks')).then(async ({ default: tracks }) => {
      if (!tracks) return;
      const { decodePolyline } = await import('../utils/polylineCodec');
      for (let i = 0; i < MOUNTAIN_ROUTES.length; i++) {
        const r = MOUNTAIN_ROUTES[i];
        const encoded = tracks[r.id];
        if (encoded !== undefined && r.polyline.length === 0) {
          MOUNTAIN_ROUTES[i] = { ...r, polyline: decodePolyline(encoded) };
        }
      }
      publishRoutes();
    });
    tracksPromise.catch(() => {
      tracksPromise = null;
    });
  }
  return tracksPromise;
}

export function subscribeRouteTracks(listener: () => void): () => void {
  tracksListeners.add(listener);
  return () => tracksListeners.delete(listener);
}

/** MOUNTAIN_ROUTES as a new array each time the atlas or its tracks load (for useSyncExternalStore). */
export function getMountainRoutesSnapshot(): MountainRoute[] {
  return routesSnapshot ?? MOUNTAIN_ROUTES;
}

/** The same route with its track, waiting for the tracks file if needed (custom routes come back as they are). */
export async function withRouteTrack<T extends { id: string; polyline: Array<[number, number]> }>(route: T): Promise<T> {
  if (route.polyline.length > 0) return route;
  await loadRouteTracks();
  const loaded = MOUNTAIN_ROUTES.find((r) => r.id === route.id);
  return loaded && loaded.polyline.length > 0 ? { ...route, polyline: loaded.polyline } : route;
}

export function getRouteById(id: string): MountainRoute {
  return MOUNTAIN_ROUTES.find((r) => r.id === id) ?? MOUNTAIN_ROUTES[0];
}
