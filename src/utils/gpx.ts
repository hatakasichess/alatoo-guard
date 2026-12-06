import type { MountainRoute, RescuePoint, RouteCategory } from '../data/routes';
import { haversineMeters } from './geo';

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function readTagValue(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? decodeXmlEntities(match[1]) : null;
}

function parseAttr(attrs: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = attrs.match(re);
  return match ? (match[1] ?? match[2] ?? null) : null;
}

interface RawGpxPoint {
  lat: number;
  lon: number;
  ele: number | null;
  name?: string | null;
}

function extractPointElements(xml: string, tagName: 'trkpt' | 'rtept' | 'wpt'): RawGpxPoint[] {
  const points: RawGpxPoint[] = [];
  const re = new RegExp(
    `<${tagName}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${tagName}>)`,
    'gi'
  );
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';
    const latStr = parseAttr(attrs, 'lat');
    const lonStr = parseAttr(attrs, 'lon');
    if (!latStr || !lonStr) continue;
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;

    const eleStr = inner ? readTagValue(inner, 'ele') : null;
    const ele = eleStr !== null && Number.isFinite(Number(eleStr)) ? Number(eleStr) : null;
    const name = inner ? readTagValue(inner, 'name') : null;
    points.push({ lat, lon, ele, name });
  }
  return points;
}

function perpDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function simplifyPolyline(points: Array<[number, number]>, maxPoints = 1500): Array<[number, number]> {
  if (points.length <= maxPoints) return points;
  const rdp = (pts: Array<[number, number]>, eps: number): Array<[number, number]> => {
    if (pts.length <= 2) return pts;
    let maxD = 0;
    let idx = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = perpDist(pts[i], pts[0], pts[pts.length - 1]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > eps) {
      return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
    }
    return [pts[0], pts[pts.length - 1]];
  };

  let eps = 0.00005;
  let simplified = rdp(points, eps);
  while (simplified.length > maxPoints && eps < 0.01) {
    eps *= 1.6;
    simplified = rdp(points, eps);
  }
  return simplified;
}

function sampleElevationProfile(points: RawGpxPoint[], samples = 24): number[] | undefined {
  const withEle = points.filter((p) => p.ele !== null);
  if (withEle.length < 2) return undefined;
  const profile: number[] = [];
  for (let i = 0; i < samples; i++) {
    const idx = Math.min(
      withEle.length - 1,
      Math.round((i / (samples - 1)) * (withEle.length - 1))
    );
    profile.push(Math.round(withEle[idx].ele ?? 0));
  }
  return profile;
}

/**
 * Pure TypeScript GPX parser supporting <trkpt>, <rtept>, <wpt>, <ele>, <name>,
 * self-closing tags, and CDATA without relying on browser DOMParser.
 */
export function parseGpxToRoute(xmlText: string, fallbackName = 'Custom GPX Trail'): MountainRoute {
  if (!xmlText || typeof xmlText !== 'string' || !xmlText.includes('<')) {
    throw new Error('INVALID_GPX');
  }

  const trkPoints = extractPointElements(xmlText, 'trkpt');
  const rawTrack = trkPoints.length >= 2 ? trkPoints : extractPointElements(xmlText, 'rtept');
  if (rawTrack.length < 2) {
    throw new Error('EMPTY_GPX');
  }

  const waypoints = extractPointElements(xmlText, 'wpt');

  // Prefer track <name>, then metadata <name>, then fallbackName
  const trkSection = xmlText.match(/<trk\b[^>]*>([\s\S]*?)<\/trk>/i)?.[1] ?? xmlText;
  const parsedName = readTagValue(trkSection, 'name') || readTagValue(xmlText, 'name') || fallbackName;
  const cleanName = parsedName.replace(/\.gpx$/i, '').trim() || fallbackName;

  const fullCoords: Array<[number, number]> = rawTrack.map((p) => [
    Number(p.lon.toFixed(5)),
    Number(p.lat.toFixed(5))
  ]);
  const polyline = simplifyPolyline(fullCoords, 1500);

  let totalMeters = 0;
  for (let i = 1; i < fullCoords.length; i++) {
    totalMeters += haversineMeters(
      fullCoords[i - 1][1],
      fullCoords[i - 1][0],
      fullCoords[i][1],
      fullCoords[i][0]
    );
  }
  const distanceKm = Math.max(0.1, Number((totalMeters / 1000).toFixed(1)));

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of polyline) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }

  const eles = rawTrack.map((p) => p.ele).filter((e): e is number => e !== null);
  const minElevationM = eles.length ? Math.round(Math.min(...eles)) : 0;
  const maxElevationM = eles.length ? Math.round(Math.max(...eles)) : 0;
  const elevGain = Math.max(0, maxElevationM - minElevationM);
  const estimatedHours = Number(Math.max(1, distanceKm / 3.2 + elevGain / 600).toFixed(1));

  const rescuePoints: RescuePoint[] = waypoints.map((w, idx) => {
    const label = w.name || `Waypoint ${idx + 1}`;
    return {
      id: `gpx-wpt-${idx}-${Date.now()}`,
      type: 'shelter',
      lat: w.lat,
      lon: w.lon,
      elevationM: Math.round(w.ele ?? minElevationM),
      name: { ky: label, ru: label, en: label },
      note: {
        ky: 'GPX файлдан жүктөлгөн чекит',
        ru: 'Точка из импортированного GPX',
        en: 'Waypoint from imported GPX'
      }
    };
  });

  const slug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);

  return {
    id: `gpx-${slug || 'trail'}-${Date.now().toString(36)}`,
    smsCode: (slug || 'GPX').toUpperCase().slice(0, 12),
    regionCode: 'custom',
    isCustom: true,
    sourceTag: 'gpx',
    activityTypes: inferGpxActivityTypes(cleanName, distanceKm, estimatedHours, maxElevationM),
    region: {
      ky: 'Өздүк GPX трек',
      ru: 'Мой GPX-трек',
      en: 'Custom GPX Trail'
    },
    name: { ky: cleanName, ru: cleanName, en: cleanName },
    variantLabel: {
      ky: `GPX · ${distanceKm} км`,
      ru: `GPX · ${distanceKm} км`,
      en: `GPX · ${distanceKm} km`
    },
    summary: {
      ky: `GPX файлынан импорттолду (${polyline.length} чекит).`,
      ru: `Импортировано из GPX-файла (${polyline.length} точек).`,
      en: `Imported from GPX file (${polyline.length} points).`
    },
    difficulty: elevGain > 900 || distanceKm > 16 ? 'hard' : elevGain > 400 ? 'moderate' : 'easy',
    distanceKm,
    estimatedHours,
    minElevationM,
    maxElevationM,
    elevationProfile: sampleElevationProfile(rawTrack),
    trailhead: { lat: polyline[0][1], lon: polyline[0][0] },
    summit: {
      lat: polyline[polyline.length - 1][1],
      lon: polyline[polyline.length - 1][0]
    },
    bbox: [
      Number((minLon - 0.012).toFixed(4)),
      Number((minLat - 0.012).toFixed(4)),
      Number((maxLon + 0.012).toFixed(4)),
      Number((maxLat + 0.012).toFixed(4))
    ],
    polyline,
    rescuePoints
  };
}

function inferGpxActivityTypes(
  name: string,
  distanceKm: number,
  estimatedHours: number,
  maxElevationM: number
): RouteCategory[] {
  const cats = new Set<RouteCategory>();
  const lower = name.toLowerCase();
  cats.add(estimatedHours > 7.5 || distanceKm >= 14 ? 'multi_day' : 'day_hike');
  if (/(lake|озер|көл|кол|kul|кель)/.test(lower)) cats.add('lake');
  if (/(waterfall|водопад|шаркырат)/.test(lower)) cats.add('waterfall');
  if (/(pass|peak|пик|перевал|ашуу|чоку|summit)/.test(lower) || maxElevationM >= 3600) {
    cats.add('summit_pass');
  }
  if (/(canyon|gorge|каньон|ущел|капчыгай)/.test(lower)) cats.add('canyon_gorge');
  if (/(hot|spring|арашан|ысык|источник)/.test(lower)) cats.add('hot_spring');
  if (/(horse|mtb|bike|кон|вело|байк)/.test(lower)) cats.add('horse_mtb');
  return [...cats];
}

/**
 * Parses a GPX file containing one or multiple <trk> / <rte> elements into separate route variations
 * (common in Wikiloc, Hiking.kg, and Topo GPS multi-track exports).
 */
export function parseGpxFileToRoutes(
  xmlText: string,
  fallbackName = 'Custom GPX Trail'
): MountainRoute[] {
  if (!xmlText || typeof xmlText !== 'string' || !xmlText.includes('<')) {
    throw new Error('INVALID_GPX');
  }

  const trkBlocks = [...xmlText.matchAll(/<trk\b[^>]*>[\s\S]*?<\/trk>/gi)].map((m) => m[0]);
  if (trkBlocks.length <= 1) {
    return [parseGpxToRoute(xmlText, fallbackName)];
  }

  const topWaypoints = xmlText.match(/<wpt\b[^>]*?(?:\/>|>[\s\S]*?<\/wpt>)/gi)?.join('\n') ?? '';
  const results: MountainRoute[] = [];

  for (let i = 0; i < trkBlocks.length; i++) {
    const wrapped = `<?xml version="1.0"?><gpx>${topWaypoints}${trkBlocks[i]}</gpx>`;
    try {
      const parsed = parseGpxToRoute(wrapped, `${fallbackName} #${i + 1}`);
      results.push({
        ...parsed,
        id: `${parsed.id}-${i}`
      });
    } catch {
      // skip empty sub-tracks
    }
  }

  if (results.length === 0) {
    throw new Error('EMPTY_GPX');
  }
  return results;
}

/**
 * Exports recorded breadcrumb coordinates to a valid GPX 1.1 XML string.
 */
export function exportBreadcrumbsToGpx(
  points: Array<{ lat: number; lon: number; alt: number | null; timestamp: number }>,
  trackName = 'AlaToo Guard Track'
): string {
  const safeName = escapeXml(trackName);
  const trkpts = points
    .map((p) => {
      const eleLine =
        p.alt !== null && Number.isFinite(p.alt) ? `\n        <ele>${p.alt.toFixed(1)}</ele>` : '';
      const timeIso = new Date(p.timestamp).toISOString();
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${eleLine}\n        <time>${timeIso}</time>\n      </trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="AlaToo Guard" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${safeName}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}
