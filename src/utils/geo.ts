export type Language = 'ky' | 'ru' | 'en';

export interface LatLon {
  lat: number;
  lon: number;
}

const EARTH_RADIUS_M = 6371000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Great-circle distance between two WGS84 coordinates in meters.
 */
export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Initial compass bearing from point 1 to point 2 in degrees [0, 360).
 */
export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lon2 - lon1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = Math.atan2(y, x);
  return (toDeg(theta) + 360) % 360;
}

const CARDINALS: Record<Language, string[]> = {
  en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  ru: ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'],
  ky: ['Түн', 'Түн-Чыг', 'Чыг', 'Түш-Чыг', 'Түш', 'Түш-Бат', 'Бат', 'Түн-Бат']
};

export function bearingToCardinal(deg: number, lang: Language): string {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return CARDINALS[lang][idx];
}

/**
 * Shortest distance in meters from a point to a [lon, lat] polyline using local equirectangular projection.
 */
export function distanceToPolylineMeters(
  point: LatLon,
  polyline: Array<[number, number]>
): { distanceMeters: number; nearestPoint: [number, number] } {
  if (polyline.length === 0) {
    return { distanceMeters: Infinity, nearestPoint: [point.lon, point.lat] };
  }
  if (polyline.length === 1) {
    const [lon, lat] = polyline[0];
    return {
      distanceMeters: haversineMeters(point.lat, point.lon, lat, lon),
      nearestPoint: polyline[0]
    };
  }

  const cosLat = Math.cos(toRad(point.lat));
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * cosLat;

  const toXY = (lon: number, lat: number): [number, number] => [
    (lon - point.lon) * mPerDegLon,
    (lat - point.lat) * mPerDegLat
  ];

  let minDistSq = Infinity;
  let bestNearest: [number, number] = polyline[0];

  for (let i = 0; i < polyline.length - 1; i++) {
    const [lonA, latA] = polyline[i];
    const [lonB, latB] = polyline[i + 1];
    const [ax, ay] = toXY(lonA, latA);
    const [bx, by] = toXY(lonB, latB);

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq));
    }

    const projX = ax + t * dx;
    const projY = ay + t * dy;
    const distSq = projX * projX + projY * projY;

    if (distSq < minDistSq) {
      minDistSq = distSq;
      bestNearest = [lonA + t * (lonB - lonA), latA + t * (latB - latA)];
    }
  }

  const exactDist = haversineMeters(point.lat, point.lon, bestNearest[1], bestNearest[0]);
  return { distanceMeters: exactDist, nearestPoint: bestNearest };
}

function toDMSPart(value: number, posHem: string, negHem: string): string {
  const hem = value >= 0 ? posHem : negHem;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = Math.round((minFloat - min) * 60);
  if (sec === 60) {
    return `${deg}°${String(min + 1).padStart(2, '0')}'00"${hem}`;
  }
  return `${deg}°${String(min).padStart(2, '0')}'${String(sec).padStart(2, '0')}"${hem}`;
}

export function formatDMS(lat: number, lon: number): string {
  return `${toDMSPart(lat, 'N', 'S')} ${toDMSPart(lon, 'E', 'W')}`;
}

/**
 * Formats an epoch timestamp in Bishkek time (Asia/Bishkek, UTC+6) so hikers and contacts abroad
 * never misread deadlines across timezones.
 */
export function formatBishkekDateTime(ms: number): string {
  try {
    const formatted = new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Asia/Bishkek',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms));
    return `${formatted} (UTC+6)`;
  } catch {
    return new Date(ms).toISOString();
  }
}

export interface EmercomBriefParams {
  hikerName: string;
  routeName: string;
  minElevM: number;
  maxElevM: number;
  deadlineAt: number;
  clothingDesc: string;
  lastLat?: number | null;
  lastLon?: number | null;
  lastAlt?: number | null;
  rescueUrl: string;
}

/**
 * Builds a structured EMERCOM KG (112) search-and-rescue brief ready to copy or share via WhatsApp.
 */
export function buildEmercomBrief(params: EmercomBriefParams): string {
  const hasCoords =
    params.lastLat !== null &&
    params.lastLat !== undefined &&
    params.lastLon !== null &&
    params.lastLon !== undefined;

  const coordLine = hasCoords
    ? `${params.lastLat!.toFixed(5)}, ${params.lastLon!.toFixed(5)} (${formatDMS(
        params.lastLat!,
        params.lastLon!
      )})${params.lastAlt ? ` • ${Math.round(params.lastAlt)} м` : ''}`
    : 'Координаты не переданы';

  const mapsLine = hasCoords
    ? `https://maps.google.com/?q=${params.lastLat},${params.lastLon}`
    : null;

  return [
    `🚨 СВОДКА ДЛЯ МЧС КР (112) — ALATOO GUARD`,
    `Турист: ${params.hikerName}`,
    `Маршрут: ${params.routeName} (${params.minElevM}–${params.maxElevM} м)`,
    `Контрольное время (Бишкек): ${formatBishkekDateTime(params.deadlineAt)}`,
    `Одежда / приметы: ${params.clothingDesc || '—'}`,
    `Последние GPS-координаты: ${coordLine}`,
    ...(mapsLine ? [`Карта: ${mapsLine}`] : []),
    `Карточка тревоги: ${params.rescueUrl}`
  ].join('\n');
}

export function findNearestPoint<T extends { lat: number; lon: number }>(
  origin: LatLon,
  points: T[]
): { item: T; distanceMeters: number; bearing: number } | null {
  if (points.length === 0) return null;
  let bestItem = points[0];
  let bestDist = haversineMeters(origin.lat, origin.lon, bestItem.lat, bestItem.lon);

  for (let i = 1; i < points.length; i++) {
    const candidate = points[i];
    const d = haversineMeters(origin.lat, origin.lon, candidate.lat, candidate.lon);
    if (d < bestDist) {
      bestDist = d;
      bestItem = candidate;
    }
  }

  return {
    item: bestItem,
    distanceMeters: bestDist,
    bearing: calculateBearing(origin.lat, origin.lon, bestItem.lat, bestItem.lon)
  };
}

export interface SosSmsParams {
  lat: number;
  lon: number;
  altitudeM?: number | null;
  batteryPct?: number | null;
  routeCode?: string;
  issueCode?: string;
}

/**
 * Builds an ASCII-only emergency SMS guaranteed to be <= 160 characters (single GSM-7 segment).
 */
export function buildSosSmsBody(params: SosSmsParams): string {
  const latStr = params.lat.toFixed(5);
  const lonStr = params.lon.toFixed(5);
  const altPart =
    params.altitudeM !== null && params.altitudeM !== undefined
      ? ` ALT:${Math.round(params.altitudeM)}m`
      : '';
  const batPart =
    params.batteryPct !== null && params.batteryPct !== undefined
      ? ` BAT:${Math.round(params.batteryPct)}%`
      : '';
  const issuePart = params.issueCode
    ? ` ${params.issueCode.replace(/[^\x20-\x7E]/g, '').slice(0, 12)}`
    : '';
  const routePart = params.routeCode
    ? ` ${params.routeCode.replace(/[^\x20-\x7E]/g, '').slice(0, 14)}`
    : '';

  const mapLink = `https://maps.google.com/?q=${latStr},${lonStr}`;
  let msg = `SOS!${issuePart} ${latStr},${lonStr}${altPart}${batPart}${routePart} ${mapLink}`;

  if (msg.length > 160) {
    msg = `SOS! ${latStr},${lonStr}${altPart}${batPart} ${mapLink}`;
  }
  if (msg.length > 160) {
    msg = `SOS! ${latStr},${lonStr} ${mapLink}`;
  }
  return msg.slice(0, 160);
}

export function formatDistance(meters: number, lang: Language): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) {
    const unit = lang === 'en' ? 'm' : 'м';
    return `${Math.round(meters)} ${unit}`;
  }
  const unit = lang === 'en' ? 'km' : 'км';
  return `${(meters / 1000).toFixed(1)} ${unit}`;
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export function latLonToTile(lat: number, lon: number, zoom: number): TileCoord {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = toRad(lat);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return {
    z: zoom,
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y))
  };
}

/**
 * Computes OpenTopoMap tile coordinates covering a bounding box [minLon, minLat, maxLon, maxLat].
 */
export function getTilesForBounds(
  bbox: [number, number, number, number],
  zooms: number[],
  maxTiles = 350
): TileCoord[] {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const tiles: TileCoord[] = [];

  for (const z of zooms) {
    const topLeft = latLonToTile(maxLat, minLon, z);
    const bottomRight = latLonToTile(minLat, maxLon, z);
    for (let x = topLeft.x; x <= bottomRight.x; x++) {
      for (let y = topLeft.y; y <= bottomRight.y; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= maxTiles) {
          return tiles;
        }
      }
    }
  }
  return tiles;
}
