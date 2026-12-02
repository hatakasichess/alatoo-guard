import type { Language } from '../utils/geo';

export type RescuePointType = 'signal' | 'shelter' | 'water' | 'hazard';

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
  region: Record<Language, string>;
  name: Record<Language, string>;
  summary: Record<Language, string>;
  difficulty: 'easy' | 'moderate' | 'hard';
  distanceKm: number;
  estimatedHours: number;
  minElevationM: number;
  maxElevationM: number;
  borderPermitRequired?: boolean;
  trailhead: { lat: number; lon: number };
  summit: { lat: number; lon: number };
  /** [minLon, minLat, maxLon, maxLat] */
  bbox: [number, number, number, number];
  /** [lon, lat] GeoJSON LineString order */
  polyline: Array<[number, number]>;
  rescuePoints: RescuePoint[];
}

/**
 * Community baseline mountain routes in Kyrgyzstan.
 * Coordinates use WGS84 and represent key trail corridors and known waypoints.
 */
export const MOUNTAIN_ROUTES: MountainRoute[] = [
  {
    id: 'ala-archa-aksai',
    smsCode: 'ALA-AKSAI',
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
      ru: 'Самый популярный однодневный маршрут. Зимой и весной ледяные участки — нужны кошки/ледоходы.',
      en: 'Most popular day hike near Bishkek. Icy sections in winter/spring require microspikes.'
    },
    difficulty: 'moderate',
    distanceKm: 7.6,
    estimatedHours: 4.5,
    minElevationM: 2115,
    maxElevationM: 2660,
    trailhead: { lat: 42.5625, lon: 74.4822 },
    summit: { lat: 42.5433, lon: 74.5138 },
    bbox: [74.472, 42.536, 74.524, 42.569],
    polyline: [
      [74.4822, 42.5625],
      [74.4871, 42.5594],
      [74.4926, 42.5561],
      [74.4985, 42.5522],
      [74.5041, 42.5488],
      [74.5094, 42.5457],
      [74.5138, 42.5433]
    ],
    rescuePoints: [
      {
        id: 'aksai-camp-signal',
        type: 'signal',
        lat: 42.5622,
        lon: 74.4826,
        elevationM: 2115,
        name: {
          ky: 'Альплагерь (Туруктуу байланыш)',
          ru: 'Альплагерь Ала-Арча (Связь 4G)',
          en: 'Ala-Archa Alplager (4G Signal)'
        },
        note: {
          ky: 'O!, Beeline, MegaCard бардык операторлор тартат. Куткаруу бекети жакын.',
          ru: 'Ловят O!, Beeline, Mega. База и пост спасения рядом.',
          en: 'O!, Beeline, Mega coverage. Base camp & park ranger post.'
        }
      },
      {
        id: 'aksai-ridge-signal',
        type: 'signal',
        lat: 42.5495,
        lon: 74.5028,
        elevationM: 2450,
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
        lat: 42.5561,
        lon: 74.4926,
        elevationM: 2290,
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
        lat: 42.5468,
        lon: 74.5079,
        elevationM: 2540,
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
        lat: 42.5446,
        lon: 74.5112,
        elevationM: 2610,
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
    region: {
      ky: 'Чүй облусу • Ала-Арча',
      ru: 'Чуйская обл. • Ала-Арча',
      en: 'Chuy Region • Ala-Archa'
    },
    name: {
      ky: 'Ала-Арча — Рацек үйү (3386 м)',
      ru: 'Ала-Арча — Хижина Рацека (3386 м)',
      en: 'Ala-Archa — Ratsek Hut (3386 m)'
    },
    summary: {
      ky: 'Бийик тоолуу альпинисттик маршрут. Бийиктик оорусу жана суук шамал коркунучу жогору.',
      ru: 'Высокогорный маршрут. Высокий риск горной болезни, сильного ветра и резкого похолодания.',
      en: 'High-altitude alpine climb. Significant risk of altitude sickness and sudden freeze.'
    },
    difficulty: 'hard',
    distanceKm: 11.2,
    estimatedHours: 7.5,
    minElevationM: 2115,
    maxElevationM: 3386,
    trailhead: { lat: 42.5625, lon: 74.4822 },
    summit: { lat: 42.5339, lon: 74.5308 },
    bbox: [74.475, 42.526, 74.54, 42.568],
    polyline: [
      [74.4822, 42.5625],
      [74.4926, 42.5561],
      [74.5041, 42.5488],
      [74.5138, 42.5433],
      [74.5198, 42.5391],
      [74.5256, 42.5364],
      [74.5308, 42.5339]
    ],
    rescuePoints: [
      {
        id: 'ratsek-hut',
        type: 'shelter',
        lat: 42.5339,
        lon: 74.5308,
        elevationM: 3386,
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
        lat: 42.5345,
        lon: 74.5295,
        elevationM: 3360,
        name: {
          ky: 'Рацек таш кыры (Байланыш)',
          ru: 'Камень связи у Хижины Рацека',
          en: 'Ratsek Signal Rock'
        },
        note: {
          ky: 'Түндүк-батыш жакка караган дөңсөөдө SMS/O! тартат.',
          ru: 'На выступе над лагерем периодически ловит связь.',
          en: 'Rocky outcrop above camp where SMS/voice occasionally connects.'
        }
      },
      {
        id: 'ratsek-water',
        type: 'water',
        lat: 42.5342,
        lon: 74.5301,
        elevationM: 3375,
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
        lat: 42.5382,
        lon: 74.5214,
        elevationM: 3050,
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
    id: 'alamedin-waterfall',
    smsCode: 'ALAMEDIN',
    region: {
      ky: 'Чүй облусу • Аламүдүн капчыгайы',
      ru: 'Чуйская обл. • Аламединское ущелье',
      en: 'Chuy Region • Alamedin Gorge'
    },
    name: {
      ky: 'Аламүдүн капчыгайы — Шаркыратма',
      ru: 'Аламединское ущелье — Водопад',
      en: 'Alamedin Gorge — Waterfall'
    },
    summary: {
      ky: 'Карагай токойлуу жеңил-орточо маршрут. Көпүрөлөр жазында сууга толушу мүмкүн.',
      ru: 'Маршрут вдоль реки и арчового леса. В паводок переправы могут быть опасны.',
      en: 'Scenic pine gorge trail along the river. Watch river crossings during spring melt.'
    },
    difficulty: 'easy',
    distanceKm: 8.4,
    estimatedHours: 3.5,
    minElevationM: 1800,
    maxElevationM: 2180,
    trailhead: { lat: 42.6345, lon: 74.6612 },
    summit: { lat: 42.5968, lon: 74.6685 },
    bbox: [74.652, 42.591, 74.678, 42.64],
    polyline: [
      [74.6612, 42.6345],
      [74.663, 42.6261],
      [74.6648, 42.6174],
      [74.6661, 42.6085],
      [74.6674, 42.6022],
      [74.6685, 42.5968]
    ],
    rescuePoints: [
      {
        id: 'alamedin-sanatorium-signal',
        type: 'signal',
        lat: 42.6342,
        lon: 74.6614,
        elevationM: 1805,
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
        lat: 42.6122,
        lon: 74.6656,
        elevationM: 2010,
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
        lat: 42.6022,
        lon: 74.6674,
        elevationM: 2110,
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
    id: 'kegeti-koltor',
    smsCode: 'KEGETI-KT',
    region: {
      ky: 'Чүй облусу • Кегети капчыгайы',
      ru: 'Чуйская обл. • Ущелье Кегети',
      en: 'Chuy Region • Kegeti Gorge'
    },
    name: {
      ky: 'Кегети — Көл-Төр көлү (2725 м)',
      ru: 'Кегети — Озеро Кёль-Тор (2725 м)',
      en: 'Kegeti — Kol-Tor Lake (2725 m)'
    },
    summary: {
      ky: 'Жашыл көлгө алып баруучу токой маршруту. Жолдо байланыш тез жоголот.',
      ru: 'Живописный лесной подъём к бирюзовому озеру. Связь пропадает почти сразу за базой.',
      en: 'Forested ascent to a turquoise alpine lake. Cell signal drops shortly after the base.'
    },
    difficulty: 'moderate',
    distanceKm: 9.4,
    estimatedHours: 5.0,
    minElevationM: 1850,
    maxElevationM: 2725,
    trailhead: { lat: 42.5738, lon: 75.0412 },
    summit: { lat: 42.5486, lon: 75.0748 },
    bbox: [75.034, 42.542, 75.083, 42.58],
    polyline: [
      [75.0412, 42.5738],
      [75.0485, 42.5692],
      [75.0558, 42.5635],
      [75.0634, 42.5579],
      [75.0695, 42.5531],
      [75.0748, 42.5486]
    ],
    rescuePoints: [
      {
        id: 'kegeti-base-signal',
        type: 'signal',
        lat: 42.574,
        lon: 75.0415,
        elevationM: 1850,
        name: {
          ky: 'Кегети конок үйү (Байланыш)',
          ru: 'Гостевой двор Кегети (Связь)',
          en: 'Kegeti Guest Base (Signal)'
        },
        note: {
          ky: 'Маршрут алдындагы акыркы туруктуу байланыш чекити.',
          ru: 'Последняя уверенная точка связи перед лесом.',
          en: 'Last reliable cell reception before forest climb.'
        }
      },
      {
        id: 'kegeti-forest-shelter',
        type: 'shelter',
        lat: 42.5605,
        lon: 75.0598,
        elevationM: 2310,
        name: {
          ky: 'Карагайлуу боз үй / Беседка',
          ru: 'Лесная поляна и навес',
          en: 'Forest Clearing & Canopy'
        },
        note: {
          ky: 'Жамгырдан коргонууга ыңгайлуу жай.',
          ru: 'Укрытие от дождя и ветра на середине подъёма.',
          en: 'Mid-ascent rain cover.'
        }
      },
      {
        id: 'kegeti-water',
        type: 'water',
        lat: 42.554,
        lon: 75.068,
        elevationM: 2560,
        name: {
          ky: 'Тоо суусу',
          ru: 'Ручей у тропы',
          en: 'Trailside Stream'
        },
        note: {
          ky: 'Ичүүгө жарактуу таза булак.',
          ru: 'Чистая проточная вода.',
          en: 'Clean mountain stream.'
        }
      }
    ]
  },
  {
    id: 'karakol-alakul',
    smsCode: 'ALAKUL',
    region: {
      ky: 'Ысык-Көл облусу • Каракол',
      ru: 'Иссык-Кульская обл. • Каракол',
      en: 'Issyk-Kul Region • Karakol'
    },
    name: {
      ky: 'Каракол — Ала-Көл көлү & Ашуусу (3910 м)',
      ru: 'Каракол — Озеро Ала-Куль и перевал (3910 м)',
      en: 'Karakol — Ala-Kul Lake & Pass (3910 m)'
    },
    summary: {
      ky: 'Көп күндүк бийик тоо маршруту. Байланыш жок. Суук, туман жана ашуудагы шамал кооптуу.',
      ru: 'Многодневный трек без связи. Высота 3910 м, резкие штормы и крутой спуск с перевала.',
      en: 'Multi-day high-altitude trek with zero coverage. Pass at 3910 m has steep scree and sudden storms.'
    },
    difficulty: 'hard',
    distanceKm: 28.0,
    estimatedHours: 14.0,
    minElevationM: 2500,
    maxElevationM: 3910,
    trailhead: { lat: 42.3692, lon: 78.4865 },
    summit: { lat: 42.3238, lon: 78.5284 },
    bbox: [78.47, 42.312, 78.56, 42.38],
    polyline: [
      [78.4865, 42.3692],
      [78.4945, 42.3578],
      [78.5032, 42.3461],
      [78.5125, 42.3345],
      [78.521, 42.3282],
      [78.5284, 42.3238],
      [78.5415, 42.3218]
    ],
    rescuePoints: [
      {
        id: 'alakul-sirota-shelter',
        type: 'shelter',
        lat: 42.3461,
        lon: 78.5032,
        elevationM: 2850,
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
        lat: 42.3238,
        lon: 78.5284,
        elevationM: 3910,
        name: {
          ky: 'Ала-Көл ашуусу (Сейрек байланыш)',
          ru: 'Перевал Ала-Куль (Иногда ловит 2G)',
          en: 'Ala-Kul Pass (Occasional 2G)'
        },
        note: {
          ky: 'Ашуунун эң бийик жеринде кээде SMS өтөт.',
          ru: 'На самой верхней точке перевала иногда пробивается SMS.',
          en: 'Highest ridge occasionally catches faint 2G for SMS.'
        }
      },
      {
        id: 'alakul-pass-hazard',
        type: 'hazard',
        lat: 42.3228,
        lon: 78.5325,
        elevationM: 3820,
        name: {
          ky: 'Келин-Тайгак (Тик шагыл түшүү)',
          ru: 'Крутая сыпуха с перевала к Кельдике',
          en: 'Steep Scree Descent Hazard'
        },
        note: {
          ky: 'Таякчаларсыз (треккинг палка) түшүү кооптуу.',
          ru: 'Крутой осыпной склон, часты травмы голеностопа.',
          en: 'Very steep loose gravel; high ankle injury risk.'
        }
      }
    ]
  }
];

export function getRouteById(id: string): MountainRoute {
  return MOUNTAIN_ROUTES.find((r) => r.id === id) ?? MOUNTAIN_ROUTES[0];
}
