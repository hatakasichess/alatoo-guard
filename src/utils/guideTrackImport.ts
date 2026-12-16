/**
 * Turns a guide's GPS track (the GPX the moderator gets in Telegram) into route geometry.
 * Used by scripts/apply-guide-track.mjs, which Node runs straight from this .ts file,
 * so this module imports nothing and uses only erasable TypeScript syntax.
 */

/** [lon, lat, elevation or null] */
export type GpxPoint = [number, number, number | null];

export interface ParsedGpx {
  points: GpxPoint[];
  /** Attributes of <ag:check> that the server writes into <metadata><extensions>. */
  meta: Record<string, string>;
}

/** Kyrgyzstan with a margin, the same box the server accepts tracks in. */
const BOUNDS = { minLat: 39, maxLat: 44, minLon: 69, maxLon: 81 };
/** As many points as the atlas routes keep. */
export const MAX_ROUTE_POINTS = 65;
export const PROFILE_POINTS = 16;

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*'([^']*)'/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

/** Track points (trkpt, or rtept when there is no track) and the AlaToo Guard metadata. */
export function parseGpx(xml: string): ParsedGpx {
  const points: GpxPoint[] = [];
  const read = (kind: 'trkpt' | 'rtept') => {
    const re = new RegExp(`<${kind}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${kind}>)`, 'g');
    for (const m of xml.matchAll(re)) {
      const a = attrs(m[1]);
      const lat = Number(a.lat);
      const lon = Number(a.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const ele = m[2]?.match(/<ele>\s*([-\d.eE+]+)\s*<\/ele>/);
      const e = ele ? Number(ele[1]) : NaN;
      points.push([lon, lat, Number.isFinite(e) ? e : null]);
    }
  };
  read('trkpt');
  if (points.length === 0) read('rtept');
  const check = xml.match(/<ag:check\b([^>]*?)\/?>/);
  return { points, meta: check ? attrs(check[1]) : {} };
}

export function haversineM(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Drops points outside Kyrgyzstan, repeats closer than 2 m, and single-point GPS spikes
 * (a jump out and straight back that adds far more distance than it covers).
 */
export function cleanTrack(points: GpxPoint[]): GpxPoint[] {
  const inside = points.filter(
    ([lon, lat]) => lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lon >= BOUNDS.minLon && lon <= BOUNDS.maxLon
  );
  const deduped: GpxPoint[] = [];
  for (const p of inside) {
    const last = deduped[deduped.length - 1];
    if (!last || haversineM([last[0], last[1]], [p[0], p[1]]) >= 2) deduped.push(p);
  }
  const out: GpxPoint[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const prev = out[out.length - 1];
    const next = deduped[i + 1];
    if (prev && next) {
      const p = deduped[i];
      const detour =
        haversineM([prev[0], prev[1]], [p[0], p[1]]) + haversineM([p[0], p[1]], [next[0], next[1]]);
      const direct = haversineM([prev[0], prev[1]], [next[0], next[1]]);
      if (detour > 3 * direct + 400) continue;
    }
    out.push(deduped[i]);
  }
  return out;
}

/** Distance in metres from p to the segment a-b, on a local flat projection. */
function segmentDistanceM(p: [number, number], a: [number, number], b: [number, number]): number {
  const kx = 111320 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110540;
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * ky;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Ramer–Douglas–Peucker with a tolerance in metres. Keeps both ends. */
export function simplify(line: Array<[number, number]>, toleranceM: number): Array<[number, number]> {
  if (line.length <= 2) return line.slice();
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, line.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    let worst = -1;
    let worstD = 0;
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistanceM(line[i], line[from], line[to]);
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0 && worstD > toleranceM) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return line.filter((_, i) => keep[i] === 1);
}

/** The loosest-needed simplification that leaves at most maxPoints points. */
export function simplifyToMax(line: Array<[number, number]>, maxPoints = MAX_ROUTE_POINTS): Array<[number, number]> {
  let tolerance = 3;
  let out = simplify(line, tolerance);
  while (out.length > maxPoints) {
    tolerance *= 1.25;
    out = simplify(line, tolerance);
  }
  return out;
}

export function lineLengthKm(line: Array<[number, number]>): number {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += haversineM(line[i - 1], line[i]);
  return m / 1000;
}

/** n points spaced evenly by distance along the line (first and last included). */
export function sampleAlong(line: Array<[number, number]>, n = PROFILE_POINTS): Array<[number, number]> {
  if (line.length === 0) return [];
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineM(line[i - 1], line[i]));
  const total = cum[cum.length - 1];
  const out: Array<[number, number]> = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const target = n === 1 ? 0 : (total * k) / (n - 1);
    while (j < line.length - 1 && cum[j] < target) j++;
    const segLen = cum[j] - cum[j - 1];
    const t = segLen === 0 ? 0 : Math.max(0, Math.min(1, (target - cum[j - 1]) / segLen));
    const a = line[j - 1] ?? line[0];
    const b = line[j] ?? line[0];
    out.push([round5(a[0] + (b[0] - a[0]) * t), round5(a[1] + (b[1] - a[1]) * t)]);
  }
  return out;
}

const round5 = (x: number) => Math.round(x * 1e5) / 1e5;

/** Elevation along the track from the GPX itself, when nearly every point has one. */
export function gpxProfile(points: GpxPoint[], n = PROFILE_POINTS): number[] | null {
  const withEle = points.filter((p) => p[2] !== null);
  if (withEle.length < points.length * 0.8 || withEle.length < 2) return null;
  const line = withEle.map((p) => [p[0], p[1]] as [number, number]);
  const samples = sampleAlong(line, n);
  return samples.map((s) => {
    let best = withEle[0];
    let bestD = Infinity;
    for (const p of withEle) {
      const d = haversineM(s, [p[0], p[1]]);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return Math.round(best[2] as number);
  });
}

/** The same walking-time rule the atlas build uses. */
export function estimateHours(distanceKm: number, profile: number[]): number {
  let gain = 0;
  for (let i = 1; i < profile.length; i++) gain += Math.max(0, profile[i] - profile[i - 1]);
  return Number(Math.max(1, distanceKm / 3.2 + gain / 580).toFixed(1));
}

/** The track's extent plus the same 0.012° margin as the atlas routes (offline map area). */
export function bboxOf(line: Array<[number, number]>): [number, number, number, number] {
  const lons = line.map((p) => p[0]);
  const lats = line.map((p) => p[1]);
  const r4 = (x: number) => Number(x.toFixed(4));
  return [
    r4(Math.min(...lons) - 0.012),
    r4(Math.min(...lats) - 0.012),
    r4(Math.max(...lons) + 0.012),
    r4(Math.max(...lats) + 0.012)
  ];
}

/** Share of the track's points within maxM of the other line. */
export function shareNear(track: Array<[number, number]>, line: Array<[number, number]>, maxM = 150): number {
  if (track.length === 0 || line.length === 0) return 0;
  let near = 0;
  for (const p of track) {
    let best = Infinity;
    if (line.length === 1) best = haversineM(p, line[0]);
    for (let i = 1; i < line.length && best > maxM; i++) best = Math.min(best, segmentDistanceM(p, line[i - 1], line[i]));
    if (best <= maxM) near++;
  }
  return near / track.length;
}

export interface GuideTrackEntry {
  checkId?: string;
  guideName: string;
  guideOrg?: string;
  walkedOn: string;
  distanceKm: number;
  estimatedHours: number;
  minElevationM: number;
  maxElevationM: number;
  trailhead: { lat: number; lon: number };
  summit: { lat: number; lon: number };
  bbox: [number, number, number, number];
  elevationProfile: number[];
  polyline: Array<[number, number]>;
}

/**
 * Route geometry from a cleaned track and its elevation profile. The summit is the highest
 * profile sample (the end of the track for a one-way walk that ends lower).
 */
export function buildGuideTrackEntry(
  points: GpxPoint[],
  profile: number[],
  who: { checkId?: string; guideName: string; guideOrg?: string; walkedOn: string }
): GuideTrackEntry {
  const full = points.map((p) => [round5(p[0]), round5(p[1])] as [number, number]);
  // Phone GPS wanders by 5–10 m; measuring the raw zigzag would add 10–20% to the distance.
  const distanceKm = Number(lineLengthKm(simplify(full, 10)).toFixed(1));
  const polyline = simplifyToMax(full);
  const samples = sampleAlong(full, profile.length);
  const top = profile.indexOf(Math.max(...profile));
  const summit = top > 0 ? samples[top] : full[full.length - 1];
  const entry: GuideTrackEntry = {
    guideName: who.guideName,
    walkedOn: who.walkedOn,
    distanceKm,
    estimatedHours: estimateHours(distanceKm, profile),
    minElevationM: Math.min(...profile),
    maxElevationM: Math.max(...profile),
    trailhead: { lat: full[0][1], lon: full[0][0] },
    summit: { lat: summit[1], lon: summit[0] },
    bbox: bboxOf(full),
    elevationProfile: profile,
    polyline
  };
  if (who.checkId) entry.checkId = who.checkId;
  if (who.guideOrg) entry.guideOrg = who.guideOrg;
  return entry;
}

type Lang3 = { ky: string; ru: string; en: string };

/** Route kinds from the name and size, the same rules the atlas build uses for OSM trails. */
export function classifyRoute(name: string, distanceKm: number, maxElevationM: number): string[] {
  const cats = new Set<string>();
  const txt = name.toLowerCase();
  cats.add(distanceKm >= 14 ? 'multi_day' : 'day_hike');
  if (/(озер|көл|кол|lake|kul|кель)/.test(txt)) cats.add('lake');
  if (/(водопад|шаркырат|waterfall)/.test(txt)) cats.add('waterfall');
  if (/(перевал|ашуу|пик|чоку|pass|peak)/.test(txt) || maxElevationM >= 3600) cats.add('summit_pass');
  if (/(каньон|ущел|капчыгай|canyon|gorge)/.test(txt)) cats.add('canyon_gorge');
  if (/(источник|арашан|ысык|spring)/.test(txt)) cats.add('hot_spring');
  return [...cats];
}

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
  м: 'm', н: 'n', ң: 'ng', о: 'o', ө: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'kh',
  ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya'
};

/** Cyrillic (Russian and Kyrgyz) to Latin letters: a stand-in English name until someone translates it. */
export function transliterate(s: string): string {
  return [...s]
    .map((ch) => {
      const lower = ch.toLowerCase();
      const out = TRANSLIT[lower];
      if (out === undefined) return ch;
      return ch === lower || out === '' ? out : out[0].toUpperCase() + out.slice(1);
    })
    .join('');
}

/** The guide's name in all three languages: the original, a Russian spelling of Kyrgyz letters, a transliteration. */
export function namesFrom(name: string, lang: string): Lang3 {
  if (lang === 'en') return { ky: name, ru: name, en: name };
  const ru = lang === 'ky' ? name.replace(/[өӨүҮңҢ]/g, (c) => ({ ө: 'о', Ө: 'О', ү: 'у', Ү: 'У', ң: 'н', Ң: 'Н' })[c] ?? c) : name;
  return { ky: name, ru, en: transliterate(name) };
}

const DEFAULT_SUMMARY: Lang3 = {
  ky: 'Гид сунуштаган маршрут. Чыгардан мурун гидден тактаңыз.',
  ru: 'Маршрут, предложенный гидом. Уточните у гида перед выходом.',
  en: 'A route suggested by a guide. Check with a guide before you go.'
};

/**
 * A whole new route from a guide's proposal. The name and description come in the guide's
 * language and are copied to all three until someone translates them in the pull request.
 */
export function buildNewRoute(
  points: GpxPoint[],
  profile: number[],
  p: {
    id: string;
    name: string;
    /** The language the guide wrote the name and description in. */
    lang?: string;
    description?: string;
    difficulty: 'easy' | 'moderate' | 'hard';
    guideName: string;
    guideOrg?: string;
    walkedOn: string;
    regionCode: string;
    region: Lang3;
  }
): Record<string, unknown> {
  const geo = buildGuideTrackEntry(points, profile, p);
  const same = (s: string): Lang3 => ({ ky: s, ru: s, en: s });
  const shortId = p.id.replace(/^guide-/, '').toUpperCase();
  return {
    id: p.id,
    smsCode: `G-${shortId}`.slice(0, 12),
    regionCode: p.regionCode,
    activityTypes: classifyRoute(p.name, geo.distanceKm, geo.maxElevationM),
    sourceTag: 'curated',
    region: p.region,
    name: namesFrom(p.name, p.lang ?? 'ru'),
    summary: p.description ? same(p.description) : DEFAULT_SUMMARY,
    difficulty: p.difficulty,
    distanceKm: geo.distanceKm,
    estimatedHours: geo.estimatedHours,
    minElevationM: geo.minElevationM,
    maxElevationM: geo.maxElevationM,
    trailhead: geo.trailhead,
    summit: geo.summit,
    bbox: geo.bbox,
    elevationProfile: geo.elevationProfile,
    polyline: geo.polyline,
    rescuePoints: [
      {
        id: `${p.id}-start-sig`,
        type: 'signal',
        lat: geo.trailhead.lat,
        lon: geo.trailhead.lon,
        elevationM: profile[0],
        name: {
          ky: 'Башталыш чекити (GPS/Таймер)',
          ru: 'Старт маршрута (Ориентир / Связь у входа)',
          en: 'Trailhead (Start & Check-in Point)'
        },
        note: {
          ky: 'Чыгар алдында коопсуздук таймерин күйгүзүңүз.',
          ru: 'Удобная точка старта; включите таймер безопасности перед подъёмом.',
          en: 'Recommended trailhead to arm the safety timer before ascending.'
        }
      }
    ],
    guideTrack: { guideName: p.guideName, ...(p.guideOrg ? { guideOrg: p.guideOrg } : {}), walkedOn: p.walkedOn }
  };
}
