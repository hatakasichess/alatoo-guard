/**
 * Static, crawlable pages for every route (/route/<id>/), a hub page (/routes/), sitemap.xml
 * and robots.txt. The app itself is a single page with hash routes, which search engines do
 * not index; these pages give each trail its own URL, title and description and link into
 * the app at /#/route/<id>. Generated at build time by the Vite plugin in vite.config.ts.
 */
import type { MountainRoute, RegionCode } from '../data/routes';
import { haversineMeters } from '../utils/geo';
import { profileSvg, routeMapSvg, thumbSvg } from './routeMap';
import { OG_HEIGHT, OG_HOME_PATH, OG_WIDTH, ogImagePath } from './ogImage';

export const SITE_ORIGIN = 'https://alatoo-guard.pages.dev';

export type PageLang = 'ru' | 'ky' | 'en';
export const PAGE_LANGS: PageLang[] = ['ru', 'ky', 'en'];
const LANG_NAMES: Record<PageLang, string> = { ru: 'Русский', ky: 'Кыргызча', en: 'English' };
const OG_LOCALES: Record<PageLang, string> = { ru: 'ru_RU', ky: 'ky_KG', en: 'en_US' };

const REGION_ORDER: RegionCode[] = ['chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

const DIFFICULTY = {
  easy: { ru: 'Лёгкий', ky: 'Жеңил', en: 'Easy' },
  moderate: { ru: 'Средний', ky: 'Орточо', en: 'Moderate' },
  hard: { ru: 'Сложный', ky: 'Татаал', en: 'Hard' }
} as const;

/** Page text in Russian, Kyrgyz and English (foreign hikers search in English). */
const TEXT = {
  ru: {
    km: 'км',
    m: 'м',
    h: 'ч',
    distance: 'Дистанция',
    elevation: 'Высота',
    time: 'Время',
    difficulty: 'Сложность',
    upTo: 'до',
    openMap: 'Открыть маршрут на карте',
    appPitch:
      'В приложении: оффлайн-карта трека, погода на высоте, время возврата до темноты, таймер «Я вернулся» и SOS-SMS с координатами.',
    landmarks: 'Ориентиры на маршруте',
    hazards: 'Опасности',
    warn: 'Перед выходом проверьте погоду, скачайте карту оффлайн и сообщите близким маршрут. В экстренной ситуации звоните 112.',
    titleSuffix: 'маршрут, карта и высота',
    descr: (name: string, km: number, maxM: number, h: number, summary: string) =>
      `${name}: ${km} км, высота до ${maxM} м, ~${h} ч. ${summary}`,
    start: 'Старт',
    finish: 'Финиш',
    dashed: 'Пунктиром показан участок без тропы на карте: линия там даёт только направление.',
    mapOf: 'Карта маршрута',
    profile: 'Профиль высоты',
    nearby: 'Маршруты рядом',
    allRoutes: 'Все маршруты Кыргызстана',
    openApp: 'Открыть приложение',
    privacy: 'Конфиденциальность',
    hubTitle: (n: number) => `Маршруты в горах Кыргызстана — ${n} троп с картой`,
    hubDescr: (n: number) =>
      `${n} пеших маршрутов по всем областям Кыргызстана: Ала-Арча, Иссык-Куль, Нарын, Джалал-Абад, Ош, Талас, Баткен. Карта, высота, время и безопасность.`,
    hubH1: 'Маршруты в горах Кыргызстана',
    hubLead: (n: number) => `${n} троп с оффлайн-картой, профилем высоты и прогнозом погоды на высоте.`
  },
  ky: {
    km: 'км',
    m: 'м',
    h: 'саат',
    distance: 'Аралык',
    elevation: 'Бийиктик',
    time: 'Убакыт',
    difficulty: 'Татаалдыгы',
    upTo: '',
    openMap: 'Маршрутту картадан ачуу',
    appPitch:
      'Тиркемеде: тректин оффлайн картасы, бийиктиктеги аба ырайы, караңгыга чейин кайтуу убактысы, «Мен кайттым» таймери жана координаттар менен SOS-SMS.',
    landmarks: 'Маршруттагы белгилер',
    hazards: 'Коркунучтар',
    warn: 'Чыгаар алдында аба ырайын текшериңиз, картаны оффлайн жүктөп алыңыз жана жакындарыңызга маршрутуңузду айтыңыз. Шашылыш учурда 112ге чалыңыз.',
    titleSuffix: 'маршрут, карта жана бийиктик',
    descr: (name: string, km: number, maxM: number, h: number, summary: string) =>
      `${name}: ${km} км, бийиктиги ${maxM} м чейин, ~${h} саат. ${summary}`,
    start: 'Башталышы',
    finish: 'Аягы',
    dashed: 'Үзүк сызык — картада жолу жок жер: сызык багытты гана көрсөтөт.',
    mapOf: 'Маршруттун картасы',
    profile: 'Бийиктик профили',
    nearby: 'Жакынкы маршруттар',
    allRoutes: 'Кыргызстандын бардык маршруттары',
    openApp: 'Тиркемени ачуу',
    privacy: 'Купуялык',
    hubTitle: (n: number) => `Кыргызстандын тоолорундагы маршруттар — картасы менен ${n} жол`,
    hubDescr: (n: number) =>
      `Кыргызстандын бардык облустарындагы ${n} жөө маршрут: Ала-Арча, Ысык-Көл, Нарын, Жалал-Абад, Ош, Талас, Баткен. Карта, бийиктик, убакыт жана коопсуздук.`,
    hubH1: 'Кыргызстандын тоолорундагы маршруттар',
    hubLead: (n: number) => `Оффлайн картасы, бийиктик профили жана бийиктиктеги аба ырайы менен ${n} жол.`
  },
  en: {
    km: 'km',
    m: 'm',
    h: 'h',
    distance: 'Distance',
    elevation: 'Elevation',
    time: 'Time',
    difficulty: 'Difficulty',
    upTo: 'up to',
    openMap: 'Open the route map',
    appPitch:
      'In the free app: offline map of the trail, weather at altitude, a turn-back time before dark, an "I am back" timer that alerts your contact, and an SOS text with your coordinates.',
    landmarks: 'Landmarks on the route',
    hazards: 'Hazards',
    warn: 'Before you set off, check the weather, download the map for offline use and tell someone your route. In an emergency call 112.',
    titleSuffix: 'trail map, elevation and hiking time',
    descr: (name: string, km: number, maxM: number, h: number, summary: string) =>
      `${name}: ${km} km, up to ${maxM} m, ~${h} h. ${summary}`,
    start: 'Start',
    finish: 'Finish',
    dashed: 'The dashed part has no trail on the map: the line there only shows the direction.',
    mapOf: 'Route map',
    profile: 'Elevation profile',
    nearby: 'Routes nearby',
    allRoutes: 'All hiking routes in Kyrgyzstan',
    openApp: 'Open the app',
    privacy: 'Privacy',
    hubTitle: (n: number) => `Hiking in Kyrgyzstan — ${n} trails with maps`,
    hubDescr: (n: number) =>
      `${n} hiking routes in every region of Kyrgyzstan: Ala-Archa, Issyk-Kul, Naryn, Jalal-Abad, Osh, Talas, Batken. Offline maps, elevation, time and safety.`,
    hubH1: 'Hiking routes in the mountains of Kyrgyzstan',
    hubLead: (n: number) => `${n} trails with an offline map, an elevation profile and the weather at altitude.`
  }
} as const;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const langPrefix = (lang: PageLang) => (lang === 'ru' ? '' : `${lang}/`);
export const routePagePath = (id: string, lang: PageLang = 'ru') =>
  `${langPrefix(lang)}route/${encodeURIComponent(id)}/`;
export const hubPagePath = (lang: PageLang = 'ru') => `${langPrefix(lang)}routes/`;
/**
 * Link into the app; ?lang= makes the app open in the page's language, ?ref=page lets it count
 * (anonymously, once a day) that it was opened from a route page.
 */
const appLink = (lang: PageLang, routeId?: string) =>
  `/?${lang === 'ru' ? '' : `lang=${lang}&`}ref=page${routeId ? `#/route/${encodeURIComponent(routeId)}` : ''}`;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

const STYLE = `
:root{color-scheme:dark;--page:#080b0f;--text:#e2e8f0;--strong:#fff;--link:#38bdf8;--muted:#94a3b8;--card:#10151c;--line:#1e293b;--inset:#090d12;--track:#ff7a33;--cta:#0ea5e9;--on-cta:#020617}
:root[data-theme=light]{color-scheme:light;--page:#eef1f5;--text:#1e293b;--strong:#0b1220;--link:#075985;--muted:#475569;--card:#fff;--line:#ccd4de;--inset:#f3f5f8;--track:#d9480f;--cta:#0369a1;--on-cta:#fff}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--text);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 20px 64px}
a{color:var(--link)}
.brand{font-weight:700;color:var(--link);text-decoration:none}
h1{font-size:30px;line-height:1.2;margin:18px 0 6px;color:var(--strong)}
h2{font-size:20px;margin:32px 0 8px;color:var(--strong)}
.muted{color:var(--muted)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:22px 0}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.stat b{display:block;font-size:20px;color:var(--strong)}
.cta{display:inline-block;margin:8px 0;padding:14px 22px;border-radius:14px;background:var(--cta);color:var(--on-cta);font-weight:700;text-decoration:none}
nav.lang{float:right;font-size:14px;margin-top:4px}
.warn{background:#f59e0b14;border:1px solid #f59e0b40;border-radius:12px;padding:12px 14px;font-size:14px}
ul.list{padding-left:18px}
ul.list li{margin:4px 0}
footer{margin-top:40px;font-size:14px}
main.wide{max-width:1080px}
.lead{max-width:68ch}
.top{display:grid;gap:20px;margin:22px 0}
.top .stats{grid-template-columns:1fr 1fr;margin:0 0 16px}
.map{display:block;width:100%;height:auto;border-radius:16px;background:#e9e6dd}
.key{display:flex;flex-wrap:wrap;gap:4px 16px;margin:8px 0 0;font-size:13px;color:var(--muted)}
.key i{display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:50%}
.key a{color:inherit}
.top .cta{display:block;text-align:center}
.profile{position:relative;margin:0;padding-left:62px}
.profile svg{display:block;width:100%;height:150px}
.profile span{position:absolute;left:0;font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums}
.profile path[stroke]{stroke:var(--link)}
.near svg g{stroke:var(--track)}
.profile .hi{top:-6px}
.profile .lo{top:130px}
.profile i{font-style:normal}
.profile figcaption{display:flex;justify-content:space-between;font-size:13px;color:var(--muted)}
.near{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:10px;padding:0;list-style:none}
.near a{display:flex;align-items:center;gap:12px;height:100%;padding:10px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--strong);font-weight:600;line-height:1.35;text-decoration:none}
.near a:hover{border-color:var(--link)}
.near svg{flex:none;border-radius:10px;background:var(--inset)}
.near small{display:block;margin-top:2px;font-weight:400;font-size:13px;color:var(--muted)}
@media(min-width:860px){.top{grid-template-columns:minmax(0,1.75fr) minmax(280px,1fr)}.two{display:grid;grid-template-columns:1fr 1fr;gap:0 40px}}
`;

function shell(opts: {
  lang: PageLang;
  title: string;
  description: string;
  /** Page path for each language; the current one is the canonical URL. */
  paths: Record<PageLang, string>;
  body: string;
  image?: string;
  wide?: boolean;
  jsonLd?: object;
}): string {
  const T = TEXT[opts.lang];
  const url = `${SITE_ORIGIN}/${opts.paths[opts.lang]}`;
  const image = `${SITE_ORIGIN}/${opts.image ?? OG_HOME_PATH}`;
  const alternates = PAGE_LANGS.map(
    (l) => `<link rel="alternate" hreflang="${l}" href="${SITE_ORIGIN}/${opts.paths[l]}">`
  ).join('\n');
  return `<!doctype html>
<html lang="${opts.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<link rel="canonical" href="${url}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}/${opts.paths.ru}">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<meta name="theme-color" content="#080B0F">
<script src="/theme.js"></script>
<meta property="og:type" content="website">
<meta property="og:site_name" content="AlaToo Guard">
<meta property="og:locale" content="${OG_LOCALES[opts.lang]}">
<meta property="og:title" content="${escapeHtml(opts.title)}">
<meta property="og:description" content="${escapeHtml(opts.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="${OG_WIDTH}">
<meta property="og:image:height" content="${OG_HEIGHT}">
<meta name="twitter:card" content="summary_large_image">
${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}<style>${STYLE}</style>
</head>
<body>
<main${opts.wide ? ' class="wide"' : ''}>
<nav class="lang">${PAGE_LANGS.filter((l) => l !== opts.lang)
    .map((l) => `<a href="/${opts.paths[l]}" hreflang="${l}" lang="${l}">${LANG_NAMES[l]}</a>`)
    .join(' · ')}</nav>
<a class="brand" href="${appLink(opts.lang)}">AlaToo Guard</a>
${opts.body}
<footer class="muted">
<p><a href="/${hubPagePath(opts.lang)}">${T.allRoutes}</a> · <a href="${appLink(opts.lang)}">${T.openApp}</a> · <a href="/privacy.html">${T.privacy}</a></p>
<p>Telegram <a href="https://t.me/alatooguard">@alatooguard</a> · Instagram <a href="https://www.instagram.com/alatooguard/">@alatooguard</a></p>
</footer>
</main>
</body>
</html>
`;
}

/** Closest routes to start from next, by distance between trailheads; variants of this one are left out. */
export function nearbyRoutes(route: MountainRoute, all: MountainRoute[], limit = 6): MountainRoute[] {
  const km = (r: MountainRoute) =>
    haversineMeters(route.trailhead.lat, route.trailhead.lon, r.trailhead.lat, r.trailhead.lon);
  const corridors = new Set([route.corridorId]);
  return all
    .filter((r) => r.id !== route.id)
    .sort((a, b) => km(a) - km(b))
    .filter((r) => {
      if (!r.corridorId) return true;
      if (corridors.has(r.corridorId)) return false;
      corridors.add(r.corridorId);
      return true;
    })
    .slice(0, limit);
}

export function renderRoutePage(route: MountainRoute, lang: PageLang = 'ru', all: MountainRoute[] = []): string {
  const T = TEXT[lang];
  const name = route.name[lang] || route.name.ru;
  const summary = route.summary[lang] || route.summary.ru;
  const region = route.region[lang] || route.region.ru;
  const appUrl = appLink(lang, route.id);
  const diff = DIFFICULTY[route.difficulty];
  const maxM = Math.round(route.maxElevationM);
  const description = clip(T.descr(name, route.distanceKm, maxM, route.estimatedHours, summary), 160);
  const pointName = (p: MountainRoute['rescuePoints'][number]) => p.name[lang] || p.name.ru;
  const landmarks = route.rescuePoints
    .filter((p) => p.type !== 'hazard')
    .slice(0, 8)
    .map((p) => `<li>${escapeHtml(pointName(p))}</li>`)
    .join('');
  const hazards = route.rescuePoints
    .filter((p) => p.type === 'hazard')
    .slice(0, 6)
    .map((p) => {
      const note = p.note?.[lang] || p.note?.ru;
      return `<li>${escapeHtml(pointName(p))}${note ? ` — ${escapeHtml(note)}` : ''}</li>`;
    })
    .join('');

  const map = routeMapSvg(route, escapeHtml(`${T.mapOf}: ${name}`));
  const profile = profileSvg(route.elevationProfile ?? []);
  const nearby = nearbyRoutes(route, all)
    .map(
      (r) =>
        `<li><a href="/${routePagePath(r.id, lang)}">${thumbSvg(r)}<span>${escapeHtml(r.name[lang] || r.name.ru)}<small>${r.distanceKm} ${T.km} · ${Math.round(r.minElevationM)}–${Math.round(r.maxElevationM)} ${T.m} · ${DIFFICULTY[r.difficulty][lang]}</small></span></a></li>`
    )
    .join('');

  const body = `
<p class="muted">${escapeHtml(region)}</p>
<h1>${escapeHtml(name)}</h1>
<p class="lead">${escapeHtml(summary)}</p>
<div class="top">
<div>
${
  map
    ? `<a href="${appUrl}" title="${T.openMap}">${map}</a>
<p class="key"><span><i style="background:#059669"></i>${T.start}</span><span><i style="background:#dc2626"></i>${T.finish}</span><span>© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, SRTM, <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)</span></p>
${route.noTrail?.length ? `<p class="key">${T.dashed}</p>` : ''}`
    : ''
}
</div>
<div>
<div class="stats">
<div class="stat"><span class="muted">${T.distance}</span><b>${route.distanceKm} ${T.km}</b></div>
<div class="stat"><span class="muted">${T.elevation}</span><b>${Math.round(route.minElevationM)}–${maxM} ${T.m}</b></div>
<div class="stat"><span class="muted">${T.time}</span><b>~${route.estimatedHours} ${T.h}</b></div>
<div class="stat"><span class="muted">${T.difficulty}</span><b>${diff[lang]}</b></div>
</div>
<a class="cta" href="${appUrl}">${T.openMap}</a>
<p class="muted">${T.appPitch}</p>
</div>
</div>
${
  profile
    ? `<h2>${T.profile}</h2><figure class="profile">${profile}<span class="hi">${maxM} ${T.m}</span><span class="lo">${Math.round(route.minElevationM)} ${T.m}</span><figcaption><i>0 ${T.km}</i><i>${route.distanceKm} ${T.km}</i></figcaption></figure>`
    : ''
}
<div class="two">
${landmarks ? `<section><h2>${T.landmarks}</h2><ul class="list">${landmarks}</ul></section>` : ''}
${hazards ? `<section><h2>${T.hazards}</h2><ul class="list">${hazards}</ul></section>` : ''}
</div>
<p class="warn">${T.warn}</p>
${nearby ? `<h2>${T.nearby}</h2><ul class="near">${nearby}</ul>` : ''}
`;

  return shell({
    lang,
    title: `${name} — ${T.titleSuffix} | AlaToo Guard`,
    description,
    paths: { ru: routePagePath(route.id, 'ru'), ky: routePagePath(route.id, 'ky'), en: routePagePath(route.id, 'en') },
    body,
    wide: true,
    image: ogImagePath(route.id, lang),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'TouristAttraction',
      name,
      alternateName: [...new Set([route.name.ru, route.name.ky, route.name.en])].filter((n) => n && n !== name),
      description: summary,
      inLanguage: lang,
      url: `${SITE_ORIGIN}/${routePagePath(route.id, lang)}`,
      image: `${SITE_ORIGIN}/${ogImagePath(route.id, lang)}`,
      geo: { '@type': 'GeoCoordinates', latitude: route.trailhead.lat, longitude: route.trailhead.lon },
      containedInPlace: { '@type': 'AdministrativeArea', name: region }
    }
  });
}

export function renderRoutesHub(routes: MountainRoute[], lang: PageLang = 'ru'): string {
  const T = TEXT[lang];
  const locale = lang;
  const sections = REGION_ORDER.map((region) => {
    const inRegion = routes
      .filter((r) => r.regionCode === region)
      .sort((a, b) => (a.name[lang] || a.name.ru).localeCompare(b.name[lang] || b.name.ru, locale));
    if (inRegion.length === 0) return '';
    const items = inRegion
      .map(
        (r) =>
          `<li><a href="/${routePagePath(r.id, lang)}">${escapeHtml(r.name[lang] || r.name.ru)}</a> <span class="muted">· ${r.distanceKm} ${T.km} · ${T.upTo ? `${T.upTo} ` : ''}${Math.round(r.maxElevationM)} ${T.m}</span></li>`
      )
      .join('');
    const regionName = inRegion[0].region[lang] || inRegion[0].region.ru;
    return `<h2>${escapeHtml(regionName.split(' • ')[0])} (${inRegion.length})</h2><ul class="list">${items}</ul>`;
  }).join('');

  return shell({
    lang,
    title: `${T.hubTitle(routes.length)} | AlaToo Guard`,
    description: T.hubDescr(routes.length),
    paths: { ru: hubPagePath('ru'), ky: hubPagePath('ky'), en: hubPagePath('en') },
    body: `<h1>${T.hubH1}</h1><p>${T.hubLead(routes.length)}</p><a class="cta" href="${appLink(lang)}">${T.openApp}</a>${sections}`
  });
}

export function renderSitemap(routes: MountainRoute[], lastmod: string): string {
  const urls = [
    '',
    'privacy',
    ...PAGE_LANGS.flatMap((l) => [hubPagePath(l), ...routes.map((r) => routePagePath(r.id, l))])
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `<url><loc>${SITE_ORIGIN}/${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
}

export function renderRobots(): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;
}

/** Routes that get a public page: everything except user-imported GPX tracks. */
export function publicRoutes(routes: MountainRoute[]): MountainRoute[] {
  return routes.filter((r) => !r.isCustom);
}
