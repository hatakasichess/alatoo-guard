/**
 * Link-preview image (Open Graph, 1200x630) for every route: name, region, difficulty, key
 * numbers, the track and its elevation profile. Built as SVG here and rasterised to PNG at
 * build time (resvg, Noto Sans) by the Vite plugin, so Telegram/WhatsApp/Instagram show a
 * real card instead of the app icon. No map tiles: builds must not bulk-download them.
 */
import type { MountainRoute } from '../data/routes';
import { projectTrack } from '../utils/trackShape';

export type OgLang = 'ru' | 'ky' | 'en';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

export const ogImagePath = (id: string, lang: OgLang = 'ru') =>
  `og/${lang === 'ru' ? '' : `${lang}/`}${encodeURIComponent(id)}.png`;

/** Link preview of the site itself; index.html and the route lists point to it. */
export const OG_HOME_PATH = 'og/home.png';

const DIFF_COLOR = { easy: '#34d399', moderate: '#f59e0b', hard: '#f43f5e' } as const;

const LABELS: Record<OgLang, { distance: string; elevation: string; time: string; km: string; m: string; h: string; difficulty: Record<MountainRoute['difficulty'], string> }> = {
  ru: {
    distance: 'Дистанция',
    elevation: 'Высота',
    time: 'Время',
    km: 'км',
    m: 'м',
    h: 'ч',
    difficulty: { easy: 'Лёгкий', moderate: 'Средний', hard: 'Сложный' }
  },
  ky: {
    distance: 'Аралык',
    elevation: 'Бийиктик',
    time: 'Убакыт',
    km: 'км',
    m: 'м',
    h: 'саат',
    difficulty: { easy: 'Жеңил', moderate: 'Орточо', hard: 'Татаал' }
  },
  en: {
    distance: 'Distance',
    elevation: 'Elevation',
    time: 'Time',
    km: 'km',
    m: 'm',
    h: 'h',
    difficulty: { easy: 'Easy', moderate: 'Moderate', hard: 'Hard' }
  }
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Greedy word wrap by an average glyph width (Noto Sans Bold ≈ 0.58 em for Cyrillic). */
export function wrapByWidth(text: string, fontSize: number, maxWidth: number, maxLines: number): string[] {
  const maxChars = Math.max(6, Math.floor(maxWidth / (fontSize * 0.58)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= maxChars || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/[\s—–-]+$/, '')}…`;
    return kept;
  }
  return lines;
}

export function buildOgSvg(route: MountainRoute, lang: OgLang = 'ru'): string {
  const L = LABELS[lang];
  const name = route.name[lang] || route.name.ru;
  const titleSize = name.length > 44 ? 46 : 54;
  const titleLines = wrapByWidth(name, titleSize, 560, 3);
  const titleY = 214;
  const lineH = titleSize * 1.16;
  const pillY = titleY + (titleLines.length - 1) * lineH + 34;
  const diffText = L.difficulty[route.difficulty];
  const pillW = diffText.length * 17 + 58;
  const color = DIFF_COLOR[route.difficulty];

  const hours = route.estimatedHours;
  const time = `~${Math.round(hours * 10) / 10} ${L.h}`;
  const stats = [
    [L.distance, `${route.distanceKm} ${L.km}`],
    [L.elevation, `${Math.round(route.maxElevationM)} ${L.m}`],
    [L.time, time]
  ];

  // Track panel on the right
  const panel = { x: 700, y: 48, w: 452, h: 392 };
  const pts = projectTrack(route.polyline, { x: panel.x + 40, y: panel.y + 40, w: panel.w - 80, h: panel.h - 80 });
  const path = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

  // Elevation profile under it
  const prof = route.elevationProfile ?? [];
  let profile = '';
  if (prof.length > 1) {
    const box = { x: 700, y: 468, w: 452, h: 110 };
    const lo = Math.min(...prof);
    const hi = Math.max(...prof);
    const span = Math.max(hi - lo, 1);
    const px = (i: number) => box.x + (i / (prof.length - 1)) * box.w;
    const py = (v: number) => box.y + box.h - ((v - lo) / span) * box.h;
    const line = prof.map((v, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)} ${py(v).toFixed(1)}`).join('');
    profile = `<path d="${line}L${box.x + box.w} ${box.y + box.h}L${box.x} ${box.y + box.h}Z" fill="url(#prof)"/>
<path d="${line}" fill="none" stroke="#38bdf8" stroke-width="4" stroke-linejoin="round"/>`;
  }

  const dot = (p: [number, number] | undefined, fill: string) =>
    p ? `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="13" fill="#fff"/><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="8.5" fill="${fill}"/>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1520"/><stop offset="1" stop-color="#06090d"/></linearGradient>
<linearGradient id="prof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.45"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)"/>
<text x="64" y="92" font-family="Noto Sans" font-weight="700" font-size="32" fill="#38bdf8">AlaToo Guard</text>
<text x="64" y="140" font-family="Noto Sans" font-size="26" fill="#94a3b8">${esc(route.region[lang] || route.region.ru)}</text>
${titleLines.map((l, i) => `<text x="64" y="${(titleY + i * lineH).toFixed(1)}" font-family="Noto Sans" font-weight="700" font-size="${titleSize}" fill="#ffffff">${esc(l)}</text>`).join('\n')}
<rect x="64" y="${pillY.toFixed(1)}" width="${pillW}" height="48" rx="24" fill="${color}" fill-opacity="0.16"/>
<circle cx="92" cy="${(pillY + 24).toFixed(1)}" r="8" fill="${color}"/>
<text x="110" y="${(pillY + 33).toFixed(1)}" font-family="Noto Sans" font-weight="700" font-size="26" fill="${color}">${esc(diffText)}</text>
${stats
  .map(
    ([label, value], i) => `<text x="${64 + i * 200}" y="512" font-family="Noto Sans" font-size="22" fill="#94a3b8">${esc(label)}</text>
<text x="${64 + i * 200}" y="552" font-family="Noto Sans" font-weight="700" font-size="34" fill="#ffffff">${esc(value)}</text>`
  )
  .join('\n')}
<text x="64" y="600" font-family="Noto Sans" font-size="22" fill="#64748b">alatoo-guard.pages.dev</text>
<rect x="${panel.x}" y="${panel.y}" width="${panel.w}" height="${panel.h}" rx="28" fill="#0f1823" stroke="#ffffff" stroke-opacity="0.08" stroke-width="2"/>
${path ? `<path d="${path}" fill="none" stroke="#f97316" stroke-opacity="0.25" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${path}" fill="none" stroke="#f97316" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
${dot(pts[0], '#22c55e')}
${dot(pts[pts.length - 1], '#ef4444')}
${profile}
</svg>`;
}

/** The whole country as the app sees it: every track in its place, no base map. */
export function buildHomeOgSvg(routes: MountainRoute[]): string {
  const box = { x: 90, y: 236, w: 1020, h: 330 };
  const all = routes.flatMap((r) => r.polyline);
  const lons = all.map(([lon]) => lon);
  const lats = all.map(([, lat]) => lat);
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  // A degree of longitude is shorter than one of latitude this far from the equator.
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const scale = Math.min(box.w / ((east - west) * squeeze), box.h / (north - south));
  const left = box.x + (box.w - (east - west) * squeeze * scale) / 2;
  const top = box.y + (box.h - (north - south) * scale) / 2;
  const at = ([lon, lat]: [number, number]) =>
    [(left + (lon - west) * squeeze * scale).toFixed(1), (top + (north - lat) * scale).toFixed(1)] as const;
  const tracks = routes
    .map((r) => r.polyline.map((p, i) => `${i ? 'L' : 'M'}${at(p).join(' ')}`).join(''))
    .join('');
  const starts = routes
    .filter((r) => r.polyline.length > 0)
    .map((r) => {
      const [x, y] = at(r.polyline[0]);
      return `<circle cx="${x}" cy="${y}" r="5.5" fill="#f97316" stroke="#fff" stroke-width="1.5"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d1520"/><stop offset="1" stop-color="#06090d"/></linearGradient></defs>
<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#bg)"/>
<text x="64" y="92" font-family="Noto Sans" font-weight="700" font-size="32" fill="#38bdf8">AlaToo Guard</text>
<text x="64" y="164" font-family="Noto Sans" font-weight="700" font-size="56" fill="#ffffff">Сходите в горы и вернитесь</text>
<text x="64" y="212" font-family="Noto Sans" font-size="27" fill="#cbd5e1">Карта без связи, таймер «Я вернулся» и SOS. ${routes.length} маршрутов по Кыргызстану</text>
<path d="${tracks}" fill="none" stroke="#f97316" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
${starts}
<text x="64" y="600" font-family="Noto Sans" font-size="22" fill="#94a3b8">alatoo-guard.pages.dev</text>
</svg>`;
}
