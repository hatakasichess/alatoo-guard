import type { FeatureCollection, Point } from 'geojson';
import type { MountainRoute } from './routes';

export type KgLabelKind =
  | 'country'
  | 'region'
  | 'city'
  | 'town'
  | 'lake'
  | 'range'
  | 'peak'
  | 'pass'
  | 'gorge'
  | 'trail_dest';

export interface KgMapLabelItem {
  id: string;
  kind: KgLabelKind;
  lat: number;
  lon: number;
  ele?: number;
  minzoom?: number;
  maxzoom?: number;
  ky: string;
  ru: string;
  en: string;
}

/**
 * Curated offline-first trilingual gazetteer for Kyrgyzstan.
 * Superset of OpenMapTiles to provide authentic Kyrgyz (ky), Russian (ru),
 * and English (en) labels for all major peaks, passes, lakes, gorges, ranges, and towns.
 */
export const KG_MAP_LABELS: KgMapLabelItem[] = [
  // Country & 7 Oblasts + Bishkek / Osh
  {
    id: 'kg-country',
    kind: 'country',
    lat: 41.45,
    lon: 74.65,
    minzoom: 3,
    maxzoom: 6.5,
    ky: 'Кыргызстан',
    ru: 'Кыргызстан',
    en: 'Kyrgyzstan'
  },
  {
    id: 'reg-chuy',
    kind: 'region',
    lat: 42.68,
    lon: 74.45,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Чүй облусу',
    ru: 'Чуйская область',
    en: 'Chuy Region'
  },
  {
    id: 'reg-issykkul',
    kind: 'region',
    lat: 42.22,
    lon: 77.65,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Ысык-Көл облусу',
    ru: 'Иссык-Кульская область',
    en: 'Issyk-Kul Region'
  },
  {
    id: 'reg-naryn',
    kind: 'region',
    lat: 41.32,
    lon: 75.75,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Нарын облусу',
    ru: 'Нарынская область',
    en: 'Naryn Region'
  },
  {
    id: 'reg-jalalabad',
    kind: 'region',
    lat: 41.48,
    lon: 72.65,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Жалал-Абад облусу',
    ru: 'Джалал-Абадская область',
    en: 'Jalal-Abad Region'
  },
  {
    id: 'reg-osh',
    kind: 'region',
    lat: 39.92,
    lon: 73.12,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Ош облусу',
    ru: 'Ошская область',
    en: 'Osh Region'
  },
  {
    id: 'reg-talas',
    kind: 'region',
    lat: 42.45,
    lon: 71.95,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Талас облусу',
    ru: 'Таласская область',
    en: 'Talas Region'
  },
  {
    id: 'reg-batken',
    kind: 'region',
    lat: 39.95,
    lon: 70.65,
    minzoom: 5.5,
    maxzoom: 8.5,
    ky: 'Баткен облусу',
    ru: 'Баткенская область',
    en: 'Batken Region'
  },

  // Major Cities & Regional Centers
  {
    id: 'city-bishkek',
    kind: 'city',
    lat: 42.8746,
    lon: 74.5698,
    minzoom: 4,
    ky: 'Бишкек',
    ru: 'Бишкек',
    en: 'Bishkek'
  },
  {
    id: 'city-osh',
    kind: 'city',
    lat: 40.5139,
    lon: 72.8161,
    minzoom: 4.5,
    ky: 'Ош',
    ru: 'Ош',
    en: 'Osh'
  },
  {
    id: 'city-jalalabad',
    kind: 'city',
    lat: 40.9333,
    lon: 73.0,
    minzoom: 5.5,
    ky: 'Жалал-Абад',
    ru: 'Джалал-Абад',
    en: 'Jalal-Abad'
  },
  {
    id: 'city-karakol',
    kind: 'city',
    lat: 42.4907,
    lon: 78.3936,
    minzoom: 5.5,
    ky: 'Каракол',
    ru: 'Каракол',
    en: 'Karakol'
  },
  {
    id: 'city-naryn',
    kind: 'city',
    lat: 41.4287,
    lon: 75.9911,
    minzoom: 5.5,
    ky: 'Нарын',
    ru: 'Нарын',
    en: 'Naryn'
  },
  {
    id: 'city-talas',
    kind: 'city',
    lat: 42.5228,
    lon: 72.2427,
    minzoom: 5.5,
    ky: 'Талас',
    ru: 'Талас',
    en: 'Talas'
  },
  {
    id: 'city-batken',
    kind: 'city',
    lat: 40.0626,
    lon: 70.8194,
    minzoom: 5.5,
    ky: 'Баткен',
    ru: 'Баткен',
    en: 'Batken'
  },
  {
    id: 'city-tokmok',
    kind: 'city',
    lat: 42.8419,
    lon: 75.3015,
    minzoom: 7,
    ky: 'Токмок',
    ru: 'Токмок',
    en: 'Tokmok'
  },
  {
    id: 'city-balykchy',
    kind: 'city',
    lat: 42.4602,
    lon: 76.1871,
    minzoom: 6.5,
    ky: 'Балыкчы',
    ru: 'Балыкчи',
    en: 'Balykchy'
  },
  {
    id: 'city-cholponata',
    kind: 'city',
    lat: 42.6494,
    lon: 77.0822,
    minzoom: 6.5,
    ky: 'Чолпон-Ата',
    ru: 'Чолпон-Ата',
    en: 'Cholpon-Ata'
  },
  {
    id: 'city-karabalta',
    kind: 'city',
    lat: 42.8142,
    lon: 73.8481,
    minzoom: 7.5,
    ky: 'Кара-Балта',
    ru: 'Кара-Балта',
    en: 'Kara-Balta'
  },
  {
    id: 'city-uzgen',
    kind: 'city',
    lat: 40.7699,
    lon: 73.3007,
    minzoom: 7.5,
    ky: 'Өзгөн',
    ru: 'Узген',
    en: 'Uzgen'
  },
  {
    id: 'city-kyzylkiya',
    kind: 'city',
    lat: 40.2568,
    lon: 72.1279,
    minzoom: 7.5,
    ky: 'Кызыл-Кыя',
    ru: 'Кызыл-Кия',
    en: 'Kyzyl-Kiya'
  },
  {
    id: 'city-karakol-jb',
    kind: 'city',
    lat: 41.6267,
    lon: 72.6708,
    minzoom: 7.5,
    ky: 'Кара-Көл',
    ru: 'Кара-Куль',
    en: 'Kara-Kul'
  },
  {
    id: 'city-bazar-korgon',
    kind: 'city',
    lat: 41.0376,
    lon: 72.7459,
    minzoom: 8,
    ky: 'Базар-Коргон',
    ru: 'Базар-Коргон',
    en: 'Bazar-Korgon'
  },

  // Trailhead Towns & Villages
  {
    id: 'town-kochkor',
    kind: 'town',
    lat: 42.2133,
    lon: 75.7544,
    minzoom: 7.5,
    ky: 'Кочкор',
    ru: 'Кочкор',
    en: 'Kochkor'
  },
  {
    id: 'town-bokonbaevo',
    kind: 'town',
    lat: 42.1144,
    lon: 76.985,
    minzoom: 7.5,
    ky: 'Бөкөнбаев',
    ru: 'Боконбаево',
    en: 'Bokonbaevo'
  },
  {
    id: 'town-tamga',
    kind: 'town',
    lat: 42.1544,
    lon: 77.5419,
    minzoom: 8.5,
    ky: 'Тамга',
    ru: 'Тамга',
    en: 'Tamga'
  },
  {
    id: 'town-barskoon',
    kind: 'town',
    lat: 42.1578,
    lon: 77.6033,
    minzoom: 8.5,
    ky: 'Барскоон',
    ru: 'Барскоон',
    en: 'Barskoon'
  },
  {
    id: 'town-kyzylsuu',
    kind: 'town',
    lat: 42.3422,
    lon: 78.0044,
    minzoom: 8.5,
    ky: 'Кызыл-Суу',
    ru: 'Кызыл-Суу',
    en: 'Kyzyl-Suu'
  },
  {
    id: 'town-teploklyuchenka',
    kind: 'town',
    lat: 42.4958,
    lon: 78.5322,
    minzoom: 8.5,
    ky: 'Ак-Суу',
    ru: 'Ак-Суу (Теплоключенка)',
    en: 'Ak-Suu'
  },
  {
    id: 'town-tyup',
    kind: 'town',
    lat: 42.7278,
    lon: 78.3631,
    minzoom: 8,
    ky: 'Түп',
    ru: 'Тюп',
    en: 'Tyup'
  },
  {
    id: 'town-atbashy',
    kind: 'town',
    lat: 41.1694,
    lon: 75.8031,
    minzoom: 7.5,
    ky: 'Ат-Башы',
    ru: 'Ат-Баши',
    en: 'At-Bashi'
  },
  {
    id: 'town-chaek',
    kind: 'town',
    lat: 41.9231,
    lon: 74.4589,
    minzoom: 8,
    ky: 'Чаек',
    ru: 'Чаек',
    en: 'Chaek'
  },
  {
    id: 'town-kazarman',
    kind: 'town',
    lat: 41.4044,
    lon: 74.0369,
    minzoom: 8,
    ky: 'Казарман',
    ru: 'Казарман',
    en: 'Kazarman'
  },
  {
    id: 'town-baetov',
    kind: 'town',
    lat: 41.2681,
    lon: 74.9481,
    minzoom: 8,
    ky: 'Баетов',
    ru: 'Баетов',
    en: 'Baetov'
  },
  {
    id: 'town-toktogul',
    kind: 'town',
    lat: 41.8744,
    lon: 72.9444,
    minzoom: 7.5,
    ky: 'Токтогул',
    ru: 'Токтогул',
    en: 'Toktogul'
  },
  {
    id: 'town-arslanbob',
    kind: 'town',
    lat: 41.3358,
    lon: 72.9278,
    minzoom: 8,
    ky: 'Арстанбап',
    ru: 'Арсланбоб',
    en: 'Arslanbob'
  },
  {
    id: 'town-gulcha',
    kind: 'town',
    lat: 40.3164,
    lon: 73.4431,
    minzoom: 8,
    ky: 'Гүлчө',
    ru: 'Гульча',
    en: 'Gulcha'
  },
  {
    id: 'town-sarytash',
    kind: 'town',
    lat: 39.7336,
    lon: 73.2494,
    minzoom: 7.5,
    ky: 'Сары-Таш',
    ru: 'Сары-Таш',
    en: 'Sary-Tash'
  },
  {
    id: 'town-darootkorgon',
    kind: 'town',
    lat: 39.5522,
    lon: 72.2039,
    minzoom: 8,
    ky: 'Дароот-Коргон',
    ru: 'Дароот-Коргон',
    en: 'Daroot-Korgon'
  },
  {
    id: 'town-sarymogol',
    kind: 'town',
    lat: 39.6719,
    lon: 72.8858,
    minzoom: 8.5,
    ky: 'Сары-Могол',
    ru: 'Сары-Могол',
    en: 'Sary-Mogol'
  },
  {
    id: 'town-kadamjai',
    kind: 'town',
    lat: 40.1333,
    lon: 71.7333,
    minzoom: 8,
    ky: 'Кадамжай',
    ru: 'Кадамжай',
    en: 'Kadamjay'
  },
  {
    id: 'town-isfana',
    kind: 'town',
    lat: 39.8403,
    lon: 69.5275,
    minzoom: 8,
    ky: 'Раззаков',
    ru: 'Раззаков (Исфана)',
    en: 'Razzakov'
  },
  {
    id: 'town-kemin',
    kind: 'town',
    lat: 42.7856,
    lon: 75.6914,
    minzoom: 8,
    ky: 'Кемин',
    ru: 'Кемин',
    en: 'Kemin'
  },
  {
    id: 'town-kashkasuu',
    kind: 'town',
    lat: 42.6605,
    lon: 74.5133,
    minzoom: 9.5,
    ky: 'Кашка-Суу',
    ru: 'Кашка-Суу',
    en: 'Kashka-Suu'
  },
  {
    id: 'town-bosteri',
    kind: 'town',
    lat: 42.6489,
    lon: 77.185,
    minzoom: 9,
    ky: 'Бостери',
    ru: 'Бостери',
    en: 'Bosteri'
  },
  {
    id: 'town-karkyra',
    kind: 'town',
    lat: 42.7422,
    lon: 79.1389,
    minzoom: 8.5,
    ky: 'Каркыра',
    ru: 'Каркыра',
    en: 'Karkyra'
  },

  // Major Alpine & Tectonic Lakes
  {
    id: 'lake-issyk-kul',
    kind: 'lake',
    lat: 42.44,
    lon: 77.28,
    ele: 1607,
    minzoom: 5,
    ky: 'Ысык-Көл',
    ru: 'Озеро Иссык-Куль',
    en: 'Lake Issyk-Kul'
  },
  {
    id: 'lake-son-kul',
    kind: 'lake',
    lat: 41.84,
    lon: 75.13,
    ele: 3016,
    minzoom: 6.5,
    ky: 'Соң-Көл',
    ru: 'Озеро Сон-Куль',
    en: 'Lake Song-Kol'
  },
  {
    id: 'lake-chatyr-kul',
    kind: 'lake',
    lat: 40.618,
    lon: 75.31,
    ele: 3530,
    minzoom: 7,
    ky: 'Чатыр-Көл',
    ru: 'Озеро Чатыр-Куль',
    en: 'Lake Chatyr-Kul'
  },
  {
    id: 'lake-sary-chelek',
    kind: 'lake',
    lat: 41.883,
    lon: 71.976,
    ele: 1873,
    minzoom: 7.5,
    ky: 'Сары-Челек көлү',
    ru: 'Озеро Сары-Челек',
    en: 'Lake Sary-Chelek'
  },
  {
    id: 'lake-kel-suu',
    kind: 'lake',
    lat: 40.692,
    lon: 76.382,
    ele: 3514,
    minzoom: 8,
    ky: 'Көл-Суу',
    ru: 'Озеро Кель-Суу',
    en: 'Lake Kel-Suu'
  },
  {
    id: 'lake-ala-kul',
    kind: 'lake',
    lat: 42.317,
    lon: 78.545,
    ele: 3532,
    minzoom: 9,
    ky: 'Ала-Көл',
    ru: 'Озеро Ала-Куль',
    en: 'Lake Ala-Kul'
  },
  {
    id: 'lake-kol-tor',
    kind: 'lake',
    lat: 42.501,
    lon: 75.157,
    ele: 2725,
    minzoom: 9,
    ky: 'Көл-Төр көлү',
    ru: 'Озеро Коль-Тор',
    en: 'Lake Kol-Tor'
  },
  {
    id: 'lake-tulpar-kul',
    kind: 'lake',
    lat: 39.486,
    lon: 72.905,
    ele: 3500,
    minzoom: 8.5,
    ky: 'Тулпар-Көл',
    ru: 'Озеро Тулпар-Куль',
    en: 'Lake Tulpar-Kul'
  },
  {
    id: 'lake-merzbaher',
    kind: 'lake',
    lat: 42.193,
    lon: 79.865,
    ele: 3304,
    minzoom: 8.5,
    ky: 'Мерцбахер көлү',
    ru: 'Озеро Мерцбахера',
    en: 'Merzbacher Lake'
  },
  {
    id: 'lake-toktogul-res',
    kind: 'lake',
    lat: 41.775,
    lon: 72.875,
    ele: 880,
    minzoom: 7,
    ky: 'Токтогул суу сактагычы',
    ru: 'Токтогульское водохранилище',
    en: 'Toktogul Reservoir'
  },
  {
    id: 'lake-ortotokoy-res',
    kind: 'lake',
    lat: 42.305,
    lon: 75.95,
    ele: 1700,
    minzoom: 8.5,
    ky: 'Орто-Токой суу сактагычы',
    ru: 'Орто-Токойское водохранилище',
    en: 'Orto-Tokoy Reservoir'
  },
  {
    id: 'lake-kara-suu',
    kind: 'lake',
    lat: 41.586,
    lon: 73.175,
    ele: 2022,
    minzoom: 8.5,
    ky: 'Кара-Суу көлү',
    ru: 'Озеро Кара-Суу',
    en: 'Lake Kara-Suu'
  },
  {
    id: 'lake-besh-tash',
    kind: 'lake',
    lat: 42.266,
    lon: 72.426,
    ele: 2997,
    minzoom: 9,
    ky: 'Беш-Таш көлү',
    ru: 'Озеро Беш-Таш',
    en: 'Lake Besh-Tash'
  },
  {
    id: 'lake-kol-ukok',
    kind: 'lake',
    lat: 42.104,
    lon: 75.875,
    ele: 3048,
    minzoom: 9,
    ky: 'Көл-Үкөк',
    ru: 'Озеро Кель-Укок',
    en: 'Lake Kol-Ukok'
  },

  // Major Mountain Ranges
  {
    id: 'range-kyrgyz-alatoo',
    kind: 'range',
    lat: 42.54,
    lon: 74.12,
    minzoom: 6,
    maxzoom: 10.5,
    ky: 'Кыргыз Ала-Тоосу',
    ru: 'Киргизский хребет',
    en: 'Kyrgyz Range'
  },
  {
    id: 'range-terskey-alatoo',
    kind: 'range',
    lat: 42.13,
    lon: 78.15,
    minzoom: 6,
    maxzoom: 10.5,
    ky: 'Тескей Ала-Тоо',
    ru: 'Хребет Терскей Ала-Тоо',
    en: 'Terskey Alatau'
  },
  {
    id: 'range-kungey-alatoo',
    kind: 'range',
    lat: 42.82,
    lon: 77.35,
    minzoom: 6.5,
    maxzoom: 10.5,
    ky: 'Күнгөй Ала-Тоо',
    ru: 'Хребет Кунгей Ала-Тоо',
    en: 'Kungey Alatau'
  },
  {
    id: 'range-talas-alatoo',
    kind: 'range',
    lat: 42.25,
    lon: 71.75,
    minzoom: 6.5,
    maxzoom: 10.5,
    ky: 'Талас Ала-Тоосу',
    ru: 'Таласский Алатау',
    en: 'Talas Alatau'
  },
  {
    id: 'range-fergana',
    kind: 'range',
    lat: 41.22,
    lon: 73.78,
    minzoom: 6.5,
    maxzoom: 10.5,
    ky: 'Фергана тоо тизмеги',
    ru: 'Ферганский хребет',
    en: 'Fergana Range'
  },
  {
    id: 'range-kakshaal',
    kind: 'range',
    lat: 41.05,
    lon: 77.45,
    minzoom: 6,
    maxzoom: 10.5,
    ky: 'Какшаал-Тоо',
    ru: 'Хребет Кокшаал-Тоо',
    en: 'Kakshaal Too'
  },
  {
    id: 'range-trans-alay',
    kind: 'range',
    lat: 39.42,
    lon: 72.75,
    minzoom: 6.5,
    maxzoom: 10.5,
    ky: 'Чоң Алай кырка тоосу',
    ru: 'Заалайский хребет',
    en: 'Trans-Alay Range'
  },
  {
    id: 'range-alay',
    kind: 'range',
    lat: 39.85,
    lon: 72.15,
    minzoom: 6.5,
    maxzoom: 10.5,
    ky: 'Алай кырка тоосу',
    ru: 'Алайский хребет',
    en: 'Alay Range'
  },
  {
    id: 'range-atbashy',
    kind: 'range',
    lat: 40.92,
    lon: 75.85,
    minzoom: 7,
    maxzoom: 10.5,
    ky: 'Ат-Башы кырка тоосу',
    ru: 'Хребет Ат-Баши',
    en: 'At-Bashi Range'
  },

  // Iconic Peaks
  {
    id: 'peak-pobeda',
    kind: 'peak',
    lat: 42.0347,
    lon: 80.1292,
    ele: 7439,
    minzoom: 6.5,
    ky: 'Жеңиш чокусу',
    ru: 'Пик Победы',
    en: 'Victory Peak (Jengish Chokusu)'
  },
  {
    id: 'peak-lenin',
    kind: 'peak',
    lat: 39.3436,
    lon: 72.8775,
    ele: 7134,
    minzoom: 6.5,
    ky: 'Ленин чокусу',
    ru: 'Пик Ленина',
    en: 'Lenin Peak'
  },
  {
    id: 'peak-khan-tengri',
    kind: 'peak',
    lat: 42.2108,
    lon: 80.1753,
    ele: 7010,
    minzoom: 6.5,
    ky: 'Хан-Теңири чокусу',
    ru: 'Пик Хан-Тенгри',
    en: 'Khan Tengri Peak'
  },
  {
    id: 'peak-karakol',
    kind: 'peak',
    lat: 42.1558,
    lon: 78.4614,
    ele: 5216,
    minzoom: 8,
    ky: 'Каракол чокусу',
    ru: 'Пик Каракол',
    en: 'Karakol Peak'
  },
  {
    id: 'peak-semenov',
    kind: 'peak',
    lat: 42.5175,
    lon: 74.5686,
    ele: 4895,
    minzoom: 9,
    ky: 'Семёнов-Тян-Шанский чокусу',
    ru: 'Пик Семёнова-Тян-Шанского',
    en: 'Semyonov-Tyan-Shansky Peak'
  },
  {
    id: 'peak-korona',
    kind: 'peak',
    lat: 42.5169,
    lon: 74.5444,
    ele: 4860,
    minzoom: 9.5,
    ky: 'Корона чокусу',
    ru: 'Пик Корона',
    en: 'Peak Korona'
  },
  {
    id: 'peak-uchitel',
    kind: 'peak',
    lat: 42.5236,
    lon: 74.525,
    ele: 4540,
    minzoom: 10,
    ky: 'Учитель чокусу',
    ru: 'Пик Учитель',
    en: 'Peak Uchitel'
  },
  {
    id: 'peak-komsomol',
    kind: 'peak',
    lat: 42.5675,
    lon: 74.4775,
    ele: 4204,
    minzoom: 10,
    ky: 'Комсомол чокусу',
    ru: 'Пик Комсомолец',
    en: 'Peak Komsomolets'
  },
  {
    id: 'peak-ratsek',
    kind: 'peak',
    lat: 42.5364,
    lon: 74.5131,
    ele: 3300,
    minzoom: 10.5,
    ky: 'Рацек түнөмөсү',
    ru: 'Хижина Рацека',
    en: 'Ratsek Hut'
  },
  {
    id: 'peak-alamudun',
    kind: 'peak',
    lat: 42.5489,
    lon: 74.6872,
    ele: 4895,
    minzoom: 9,
    ky: 'Батыш Аламүдүн чокусу',
    ru: 'Пик Западный Аламедин',
    en: 'West Alamedin Peak'
  },
  {
    id: 'peak-manas',
    kind: 'peak',
    lat: 42.2886,
    lon: 71.1322,
    ele: 4482,
    minzoom: 8,
    ky: 'Манас чокусу',
    ru: 'Пик Манас',
    en: 'Peak Manas'
  },
  {
    id: 'peak-dzhigit',
    kind: 'peak',
    lat: 42.1636,
    lon: 78.4142,
    ele: 5170,
    minzoom: 9.5,
    ky: 'Жигит чокусу',
    ru: 'Пик Джигит',
    en: 'Jigit Peak'
  },
  {
    id: 'peak-oguz-bashy',
    kind: 'peak',
    lat: 42.1714,
    lon: 78.2683,
    ele: 5168,
    minzoom: 9.5,
    ky: 'Өгүз-Башы чокусу',
    ru: 'Пик Огуз-Баши',
    en: 'Oguz-Bashi Peak'
  },
  {
    id: 'peak-babash-ata',
    kind: 'peak',
    lat: 41.3917,
    lon: 72.885,
    ele: 4427,
    minzoom: 8.5,
    ky: 'Бабаш-Ата чокусу',
    ru: 'Гора Бабаш-Ата',
    en: 'Mount Babash-Ata'
  },

  // Major Mountain Passes
  {
    id: 'pass-too-ashuu',
    kind: 'pass',
    lat: 42.3408,
    lon: 73.8167,
    ele: 3586,
    minzoom: 7.5,
    ky: 'Төө-Ашуу ашуусу',
    ru: 'Перевал Тоо-Ашуу',
    en: 'Too-Ashuu Pass'
  },
  {
    id: 'pass-ala-bel',
    kind: 'pass',
    lat: 42.2261,
    lon: 73.0631,
    ele: 3175,
    minzoom: 7.5,
    ky: 'Ала-Бел ашуусу',
    ru: 'Перевал Ала-Бель',
    en: 'Ala-Bel Pass'
  },
  {
    id: 'pass-dolon',
    kind: 'pass',
    lat: 41.8428,
    lon: 75.7361,
    ele: 3030,
    minzoom: 7.5,
    ky: 'Долон ашуусу',
    ru: 'Перевал Долон',
    en: 'Dolon Pass'
  },
  {
    id: 'pass-taldyk',
    kind: 'pass',
    lat: 39.7767,
    lon: 73.1753,
    ele: 3615,
    minzoom: 7.5,
    ky: 'Талдык ашуусу',
    ru: 'Перевал Талдык',
    en: 'Taldyk Pass'
  },
  {
    id: 'pass-chyrchyk',
    kind: 'pass',
    lat: 40.0725,
    lon: 73.2842,
    ele: 2402,
    minzoom: 8.5,
    ky: 'Чыйырчык ашуусу',
    ru: 'Перевал Чыйырчык',
    en: 'Chyyyrchyk Pass'
  },
  {
    id: 'pass-ala-kul-pass',
    kind: 'pass',
    lat: 42.3131,
    lon: 78.5758,
    ele: 3914,
    minzoom: 9.5,
    ky: 'Ала-Көл ашуусу',
    ru: 'Перевал Ала-Куль',
    en: 'Ala-Kul Pass'
  },
  {
    id: 'pass-tosor',
    kind: 'pass',
    lat: 42.0206,
    lon: 77.3194,
    ele: 3893,
    minzoom: 8.5,
    ky: 'Тосор ашуусу',
    ru: 'Перевал Тосор',
    en: 'Tosor Pass'
  },
  {
    id: 'pass-barskoon',
    kind: 'pass',
    lat: 41.8692,
    lon: 77.7072,
    ele: 3754,
    minzoom: 8,
    ky: 'Барскоон ашуусу',
    ru: 'Перевал Барскоон',
    en: 'Barskoon Pass'
  },
  {
    id: 'pass-kalmak-ashuu',
    kind: 'pass',
    lat: 41.9197,
    lon: 75.3497,
    ele: 3446,
    minzoom: 8.5,
    ky: 'Калмак-Ашуу ашуусу',
    ru: 'Перевал Калмак-Ашуу',
    en: 'Kalmak-Ashuu Pass'
  },
  {
    id: 'pass-otmok',
    kind: 'pass',
    lat: 42.3194,
    lon: 73.1128,
    ele: 3330,
    minzoom: 8,
    ky: 'Өтмөк ашуусу',
    ru: 'Перевал Отмок',
    en: 'Otmok Pass'
  },
  {
    id: 'pass-kok-bel',
    kind: 'pass',
    lat: 42.548,
    lon: 76.48,
    minzoom: 9,
    ele: 2800,
    ky: 'Көк-Айрык ашуусу',
    ru: 'Перевал Кок-Айрык',
    en: 'Kok-Airyk Pass'
  },
  {
    id: 'pass-torugart',
    kind: 'pass',
    lat: 40.525,
    lon: 75.419,
    ele: 3752,
    minzoom: 8,
    ky: 'Торугарт ашуусу',
    ru: 'Перевал Торугарт',
    en: 'Torugart Pass'
  },

  // Iconic National Parks, Gorges, Canyons & Valleys
  {
    id: 'gorge-ala-archa',
    kind: 'gorge',
    lat: 42.567,
    lon: 74.482,
    minzoom: 8.5,
    ky: 'Ала-Арча улуттук паркы',
    ru: 'Нацпарк Ала-Арча',
    en: 'Ala-Archa National Park'
  },
  {
    id: 'gorge-alamedin',
    kind: 'gorge',
    lat: 42.575,
    lon: 74.668,
    minzoom: 9,
    ky: 'Аламүдүн капчыгайы',
    ru: 'Аламединское ущелье',
    en: 'Alamedin Gorge'
  },
  {
    id: 'gorge-issyk-ata',
    kind: 'gorge',
    lat: 42.598,
    lon: 74.918,
    minzoom: 9,
    ky: 'Ысык-Ата капчыгайы',
    ru: 'Ущелье Иссык-Ата',
    en: 'Issyk-Ata Gorge'
  },
  {
    id: 'gorge-kegeti',
    kind: 'gorge',
    lat: 42.58,
    lon: 75.158,
    minzoom: 9,
    ky: 'Кегети капчыгайы',
    ru: 'Ущелье Кегети',
    en: 'Kegeti Gorge'
  },
  {
    id: 'gorge-chon-kemin',
    kind: 'gorge',
    lat: 42.695,
    lon: 76.025,
    minzoom: 8.5,
    ky: 'Чоң-Кемин улуттук паркы',
    ru: 'Нацпарк Чон-Кемин',
    en: 'Chon-Kemin National Park'
  },
  {
    id: 'gorge-grigorievka',
    kind: 'gorge',
    lat: 42.735,
    lon: 77.456,
    minzoom: 9,
    ky: 'Чоң-Ак-Суу (Григорьев капчыгайы)',
    ru: 'Григорьевское ущелье',
    en: 'Grigorievka Gorge'
  },
  {
    id: 'gorge-semenovka',
    kind: 'gorge',
    lat: 42.742,
    lon: 77.528,
    minzoom: 9,
    ky: 'Семёнов капчыгайы',
    ru: 'Семёновское ущелье',
    en: 'Semyonovka Gorge'
  },
  {
    id: 'gorge-karakol-valley',
    kind: 'gorge',
    lat: 42.345,
    lon: 78.472,
    minzoom: 9,
    ky: 'Каракол капчыгайы',
    ru: 'Ущелье Каракол',
    en: 'Karakol Gorge'
  },
  {
    id: 'gorge-altyn-arashan',
    kind: 'gorge',
    lat: 42.376,
    lon: 78.613,
    minzoom: 9,
    ky: 'Алтын-Арашан',
    ru: 'Алтын-Арашан',
    en: 'Altyn-Arashan Valley'
  },
  {
    id: 'gorge-jeti-oguz',
    kind: 'gorge',
    lat: 42.326,
    lon: 78.234,
    minzoom: 8.5,
    ky: 'Жети-Өгүз капчыгайы',
    ru: 'Ущелье Джеты-Огуз',
    en: 'Jeti-Oguz Gorge'
  },
  {
    id: 'gorge-skazka',
    kind: 'gorge',
    lat: 42.163,
    lon: 77.353,
    minzoom: 9,
    ky: 'Жомок каньону',
    ru: 'Каньон Сказка',
    en: 'Skazka (Fairy Tale) Canyon'
  },
  {
    id: 'gorge-barskoon-gorge',
    kind: 'gorge',
    lat: 42.022,
    lon: 77.638,
    minzoom: 9,
    ky: 'Барскоон капчыгайы',
    ru: 'Ущелье Барскоон',
    en: 'Barskoon Gorge'
  },
  {
    id: 'gorge-konorchek',
    kind: 'gorge',
    lat: 42.607,
    lon: 75.81,
    minzoom: 9,
    ky: 'Конорчок каньондору',
    ru: 'Каньоны Конорчек',
    en: 'Konorchek Canyons'
  },
  {
    id: 'gorge-boom',
    kind: 'gorge',
    lat: 42.58,
    lon: 75.84,
    minzoom: 8.5,
    ky: 'Боом капчыгайы',
    ru: 'Боомское ущелье',
    en: 'Boom Gorge'
  },
  {
    id: 'gorge-suusamyr',
    kind: 'gorge',
    lat: 42.18,
    lon: 73.96,
    minzoom: 7.5,
    ky: 'Суусамыр өрөөнү',
    ru: 'Суусамырская долина',
    en: 'Suusamyr Valley'
  },
  {
    id: 'gorge-alay-valley',
    kind: 'gorge',
    lat: 39.65,
    lon: 72.72,
    minzoom: 7.5,
    ky: 'Алай өрөөнү',
    ru: 'Алайская долина',
    en: 'Alay Valley'
  },
  {
    id: 'gorge-achik-tash',
    kind: 'gorge',
    lat: 39.483,
    lon: 72.909,
    minzoom: 9,
    ky: 'Ачык-Таш өрөөнү',
    ru: 'Урочище Ачик-Таш',
    en: 'Achik-Tash Base Camp'
  },
  {
    id: 'gorge-tash-rabat',
    kind: 'gorge',
    lat: 40.822,
    lon: 75.291,
    minzoom: 8.5,
    ky: 'Таш-Рабат капчыгайы',
    ru: 'Ущелье Таш-Рабат',
    en: 'Tash-Rabat Gorge'
  },
  {
    id: 'gorge-besh-tash-park',
    kind: 'gorge',
    lat: 42.345,
    lon: 72.375,
    minzoom: 8.5,
    ky: 'Беш-Таш улуттук паркы',
    ru: 'Нацпарк Беш-Таш',
    en: 'Besh-Tash National Park'
  },
  {
    id: 'gorge-aigul-tash',
    kind: 'gorge',
    lat: 39.974,
    lon: 70.922,
    minzoom: 9,
    ky: 'Айгүл-Таш коругу',
    ru: 'Заповедник Айгуль-Таш',
    en: 'Aigul-Tash Reserve'
  }
];

function squaredApproxKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.32;
  const dLon = (lon2 - lon1) * 82.0;
  return dLat * dLat + dLon * dLon;
}

/**
 * Builds the GeoJSON FeatureCollection for the trilingual Kyrgyzstan gazetteer layer.
 * Optionally appends unique summit/trailhead landmarks from curated MountainRoute items
 * so trail destinations appear in KY/RU/EN when browsing the map zoomed in.
 */
export function buildKgGazetteerGeoJSON(
  routes?: MountainRoute[]
): FeatureCollection<Point> {
  const points: Array<{
    id: string;
    kind: KgLabelKind;
    lat: number;
    lon: number;
    ele?: number;
    minzoom: number;
    maxzoom: number;
    ky: string;
    ru: string;
    en: string;
  }> = KG_MAP_LABELS.map((item) => ({
    id: item.id,
    kind: item.kind,
    lat: item.lat,
    lon: item.lon,
    ele: item.ele,
    minzoom: item.minzoom ?? 8,
    maxzoom: item.maxzoom ?? 18,
    ky: item.ky,
    ru: item.ru,
    en: item.en
  }));

  if (routes && routes.length > 0) {
    for (const r of routes) {
      if (r.sourceTag !== 'curated' || r.isCustom) continue;
      const nearbyExists = points.some(
        (existing) =>
          (existing.kind === 'peak' || existing.kind === 'pass' || existing.kind === 'gorge' || existing.kind === 'lake' || existing.kind === 'trail_dest') &&
          squaredApproxKm(existing.lat, existing.lon, r.summit.lat, r.summit.lon) < 6.25 // < 2.5 km
      );
      if (nearbyExists) continue;

      points.push({
        id: `route-dest-${r.id}`,
        kind: 'trail_dest',
        lat: r.summit.lat,
        lon: r.summit.lon,
        minzoom: 11.5,
        maxzoom: 18,
        ky: r.name.ky,
        ru: r.name.ru,
        en: r.name.en
      });
    }
  }

  return {
    type: 'FeatureCollection',
    features: points.map((p) => ({
      type: 'Feature',
      properties: {
        id: p.id,
        kind: p.kind,
        ky: p.ky,
        ru: p.ru,
        en: p.en,
        minzoom: p.minzoom,
        maxzoom: p.maxzoom,
        ...(p.ele !== undefined ? { ele: p.ele } : {})
      },
      geometry: {
        type: 'Point',
        coordinates: [p.lon, p.lat]
      }
    }))
  };
}
