/**
 * Static, crawlable pages for every route (/route/<id>/), a hub page (/routes/), sitemap.xml
 * and robots.txt. The app itself is a single page with hash routes, which search engines do
 * not index; these pages give each trail its own URL, title and description and link into
 * the app at /#/route/<id>. Generated at build time by the Vite plugin in vite.config.ts.
 */
import type { MountainRoute, RegionCode } from '../data/routes';

export const SITE_ORIGIN = 'https://alatoo-guard.pages.dev';

const REGION_ORDER: RegionCode[] = ['chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

const DIFFICULTY = {
  easy: { ru: 'Лёгкий', en: 'Easy' },
  moderate: { ru: 'Средний', en: 'Moderate' },
  hard: { ru: 'Сложный', en: 'Hard' }
} as const;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const routePagePath = (id: string) => `route/${encodeURIComponent(id)}/`;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

const STYLE = `
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:#080b0f;color:#e2e8f0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 20px 64px}
a{color:#38bdf8}
.brand{font-weight:700;color:#38bdf8;text-decoration:none}
h1{font-size:30px;line-height:1.2;margin:18px 0 6px;color:#fff}
h2{font-size:20px;margin:32px 0 8px;color:#fff}
.muted{color:#94a3b8}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:22px 0}
.stat{background:#10151c;border:1px solid #1e293b;border-radius:14px;padding:12px 14px}
.stat b{display:block;font-size:20px;color:#fff}
.cta{display:inline-block;margin:8px 0;padding:14px 22px;border-radius:14px;background:#0ea5e9;color:#020617;font-weight:700;text-decoration:none}
.warn{background:#f59e0b14;border:1px solid #f59e0b40;border-radius:12px;padding:12px 14px;font-size:14px}
ul.list{padding-left:18px}
ul.list li{margin:4px 0}
footer{margin-top:40px;font-size:14px}
`;

function shell(opts: {
  title: string;
  description: string;
  path: string;
  body: string;
  jsonLd?: object;
}): string {
  const url = `${SITE_ORIGIN}/${opts.path}`;
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<meta name="theme-color" content="#080B0F">
<meta property="og:type" content="website">
<meta property="og:site_name" content="AlaToo Guard">
<meta property="og:title" content="${escapeHtml(opts.title)}">
<meta property="og:description" content="${escapeHtml(opts.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE_ORIGIN}/pwa-512x512.png">
<meta name="twitter:card" content="summary">
${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, '\\u003c')}</script>\n` : ''}<style>${STYLE}</style>
</head>
<body>
<main>
<a class="brand" href="/">AlaToo Guard</a>
${opts.body}
<footer class="muted">
<p><a href="/routes/">Все маршруты Кыргызстана</a> · <a href="/">Открыть приложение</a> · <a href="/privacy.html">Конфиденциальность</a></p>
<p>Telegram <a href="https://t.me/alatooguard">@alatooguard</a> · Instagram <a href="https://www.instagram.com/alatooguard/">@alatooguard</a></p>
</footer>
</main>
</body>
</html>
`;
}

export function renderRoutePage(route: MountainRoute): string {
  const name = route.name.ru;
  const appUrl = `/#/route/${encodeURIComponent(route.id)}`;
  const diff = DIFFICULTY[route.difficulty];
  const description = clip(
    `${name}: ${route.distanceKm} км, высота до ${Math.round(route.maxElevationM)} м, ~${route.estimatedHours} ч. ${route.summary.ru}`,
    160
  );
  const landmarks = route.rescuePoints
    .filter((p) => p.type !== 'hazard')
    .slice(0, 8)
    .map((p) => `<li>${escapeHtml(p.name.ru)}</li>`)
    .join('');
  const hazards = route.rescuePoints
    .filter((p) => p.type === 'hazard')
    .slice(0, 6)
    .map((p) => `<li>${escapeHtml(p.name.ru)}${p.note?.ru ? ` — ${escapeHtml(p.note.ru)}` : ''}</li>`)
    .join('');

  const body = `
<p class="muted">${escapeHtml(route.region.ru)}</p>
<h1>${escapeHtml(name)}</h1>
<p>${escapeHtml(route.summary.ru)}</p>
<div class="stats">
<div class="stat"><span class="muted">Дистанция</span><b>${route.distanceKm} км</b></div>
<div class="stat"><span class="muted">Высота</span><b>${Math.round(route.minElevationM)}–${Math.round(route.maxElevationM)} м</b></div>
<div class="stat"><span class="muted">Время</span><b>~${route.estimatedHours} ч</b></div>
<div class="stat"><span class="muted">Сложность</span><b>${diff.ru}</b></div>
</div>
<a class="cta" href="${appUrl}">Открыть маршрут на карте</a>
<p class="muted">В приложении: оффлайн-карта трека, погода на высоте, время возврата до темноты, таймер «Я вернулся» и SOS-SMS с координатами.</p>
${landmarks ? `<h2>Ориентиры на маршруте</h2><ul class="list">${landmarks}</ul>` : ''}
${hazards ? `<h2>Опасности</h2><ul class="list">${hazards}</ul>` : ''}
<p class="warn">Перед выходом проверьте погоду, скачайте карту оффлайн и сообщите близким маршрут. В экстренной ситуации звоните 112.</p>
<h2 lang="en">${escapeHtml(route.name.en)}</h2>
<p lang="en">${escapeHtml(route.summary.en)} ${route.distanceKm} km, up to ${Math.round(route.maxElevationM)} m, ~${route.estimatedHours} h, ${diff.en.toLowerCase()}. <a href="${appUrl}">Open the route map</a>.</p>
`;

  return shell({
    title: `${name} — маршрут, карта и высота | AlaToo Guard`,
    description,
    path: routePagePath(route.id),
    body,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'TouristAttraction',
      name,
      alternateName: route.name.en,
      description: route.summary.ru,
      url: `${SITE_ORIGIN}/${routePagePath(route.id)}`,
      geo: { '@type': 'GeoCoordinates', latitude: route.trailhead.lat, longitude: route.trailhead.lon },
      containedInPlace: { '@type': 'AdministrativeArea', name: route.region.ru }
    }
  });
}

export function renderRoutesHub(routes: MountainRoute[]): string {
  const sections = REGION_ORDER.map((region) => {
    const inRegion = routes
      .filter((r) => r.regionCode === region)
      .sort((a, b) => a.name.ru.localeCompare(b.name.ru, 'ru'));
    if (inRegion.length === 0) return '';
    const items = inRegion
      .map(
        (r) =>
          `<li><a href="/${routePagePath(r.id)}">${escapeHtml(r.name.ru)}</a> <span class="muted">· ${r.distanceKm} км · до ${Math.round(r.maxElevationM)} м</span></li>`
      )
      .join('');
    return `<h2>${escapeHtml(inRegion[0].region.ru)} (${inRegion.length})</h2><ul class="list">${items}</ul>`;
  }).join('');

  return shell({
    title: `Маршруты в горах Кыргызстана — ${routes.length} троп с картой | AlaToo Guard`,
    description: `${routes.length} пеших маршрутов по всем областям Кыргызстана: Ала-Арча, Иссык-Куль, Нарын, Джалал-Абад, Ош, Талас, Баткен. Карта, высота, время и безопасность.`,
    path: 'routes/',
    body: `<h1>Маршруты в горах Кыргызстана</h1><p>${routes.length} троп с оффлайн-картой, профилем высоты и прогнозом погоды на высоте.</p><a class="cta" href="/">Открыть приложение</a>${sections}`
  });
}

export function renderSitemap(routes: MountainRoute[], lastmod: string): string {
  const urls = ['', 'routes/', 'privacy', ...routes.map((r) => routePagePath(r.id))];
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
