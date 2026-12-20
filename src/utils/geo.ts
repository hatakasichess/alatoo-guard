import { TRANSLATIONS } from '../i18n/translations';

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
  groupSize?: number;
  routeName: string;
  minElevM?: number | null;
  maxElevM?: number | null;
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

  const hasElev =
    typeof params.minElevM === 'number' &&
    Number.isFinite(params.minElevM) &&
    typeof params.maxElevM === 'number' &&
    Number.isFinite(params.maxElevM);
  const routeLine = hasElev
    ? `Маршрут: ${params.routeName} (${params.minElevM}–${params.maxElevM} м)`
    : `Маршрут: ${params.routeName}`;

  return [
    `🚨 СВОДКА ДЛЯ МЧС КР (112) — ALATOO GUARD`,
    `Турист: ${params.hikerName}`,
    ...(params.groupSize && params.groupSize > 1 ? [`${TRANSLATIONS.ru.timer.groupSize}: ${params.groupSize}`] : []),
    routeLine,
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
  /**
   * True when the device has no real GPS fix yet and lat/lon are only the route's
   * trailhead. The SMS then says NOGPS and labels the point as the route START,
   * without altitude or a map pin, so rescuers never mistake it for the caller's position.
   */
  noFix?: boolean;
  /** Short ASCII medical tag such as "MED:B+/ALLERGY" (see medicalSmsTag). Dropped first if space is short. */
  medicalTag?: string;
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

  const medPart = params.medicalTag
    ? ` ${params.medicalTag.replace(/[^\x20-\x7E]/g, '').slice(0, 24)}`
    : '';

  if (params.noFix) {
    let noFixMsg = `SOS!${issuePart} NOGPS${batPart}${routePart}${medPart} START:${latStr},${lonStr}`;
    if (noFixMsg.length > 160) noFixMsg = `SOS!${issuePart} NOGPS${batPart}${routePart} START:${latStr},${lonStr}`;
    if (noFixMsg.length > 160) noFixMsg = `SOS! NOGPS${routePart} START:${latStr},${lonStr}`;
    return noFixMsg.slice(0, 160);
  }

  const mapLink = `https://maps.google.com/?q=${latStr},${lonStr}`;
  let msg = `SOS!${issuePart} ${latStr},${lonStr}${altPart}${batPart}${routePart}${medPart} ${mapLink}`;

  if (msg.length > 160) {
    msg = `SOS!${issuePart} ${latStr},${lonStr}${altPart}${batPart}${routePart} ${mapLink}`;
  }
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

/**
 * Computes tight [minLon, minLat, maxLon, maxLat] camera bounds from actual route polyline
 * (plus nearby trail points within 1.5 km) so MapLibre zooms tightly onto the trail.
 */
export function computeTightRouteBounds(
  polyline: Array<[number, number]>,
  extraPoints: Array<{ lat: number; lon: number }> = []
): [number, number, number, number] {
  if (polyline.length === 0) {
    if (extraPoints.length > 0) {
      const p = extraPoints[0];
      return [p.lon - 0.0025, p.lat - 0.0025, p.lon + 0.0025, p.lat + 0.0025];
    }
    // Fallback: Bishkek / Ala-Archa corridor
    return [74.47, 42.54, 74.52, 42.57];
  }

  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  for (const [lon, lat] of polyline) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  for (const pt of extraPoints) {
    const { distanceMeters } = distanceToPolylineMeters(pt, polyline);
    if (distanceMeters <= 1500) {
      if (pt.lon < minLon) minLon = pt.lon;
      if (pt.lon > maxLon) maxLon = pt.lon;
      if (pt.lat < minLat) minLat = pt.lat;
      if (pt.lat > maxLat) maxLat = pt.lat;
    }
  }

  const minSpanDeg = 0.0025;
  const centerLon = (minLon + maxLon) / 2;
  const centerLat = (minLat + maxLat) / 2;
  const halfLon = Math.max(minSpanDeg / 2, (maxLon - minLon) / 2);
  const halfLat = Math.max(minSpanDeg / 2, (maxLat - minLat) / 2);

  return [
    centerLon - halfLon,
    centerLat - halfLat,
    centerLon + halfLon,
    centerLat + halfLat
  ];
}

/**
 * Emits 3-vertex directional chevron polylines pointing uphill along the route geometry.
 * Uses pure vector lines (zero glyphs/sprite assets needed) so direction arrows work offline.
 */
export function buildRouteDirectionChevrons(
  polyline: Array<[number, number]>,
  intervalMeters = 700
): Array<Array<[number, number]>> {
  if (polyline.length < 2) return [];

  let totalLength = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < polyline.length - 1; i++) {
    const [lonA, latA] = polyline[i];
    const [lonB, latB] = polyline[i + 1];
    const len = haversineMeters(latA, lonA, latB, lonB);
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength < 150) return [];

  const chevrons: Array<Array<[number, number]>> = [];
  const stepMeters = Math.max(150, intervalMeters);
  const targets: number[] = [];

  if (totalLength < stepMeters) {
    targets.push(totalLength * 0.5);
  } else {
    for (let d = stepMeters * 0.65; d < totalLength - 120; d += stepMeters) {
      targets.push(d);
    }
    if (targets.length === 0) {
      targets.push(totalLength * 0.5);
    }
  }

  const wingLenMeters = 32;
  const backCos = Math.cos(toRad(38)); // 180 - 142 deg sweep
  const sideSin = Math.sin(toRad(38));

  let cursor = 0;
  let segIdx = 0;

  for (const targetDist of targets) {
    while (segIdx < segLengths.length - 1 && cursor + segLengths[segIdx] < targetDist) {
      cursor += segLengths[segIdx];
      segIdx++;
    }
    const segLen = segLengths[segIdx];
    if (segLen <= 0) continue;

    const [lonA, latA] = polyline[segIdx];
    const [lonB, latB] = polyline[segIdx + 1];
    const frac = Math.max(0, Math.min(1, (targetDist - cursor) / segLen));
    const tipLon = lonA + frac * (lonB - lonA);
    const tipLat = latA + frac * (latB - latA);

    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * Math.max(0.2, Math.cos(toRad(tipLat)));
    const dx = (lonB - lonA) * mPerDegLon;
    const dy = (latB - latA) * mPerDegLat;
    const vecLen = Math.hypot(dx, dy);
    if (vecLen < 1) continue;

    const ux = dx / vecLen;
    const uy = dy / vecLen;
    const bx = -ux;
    const by = -uy;
    const px = -uy;
    const py = ux;

    const leftLon = tipLon + ((bx * backCos + px * sideSin) * wingLenMeters) / mPerDegLon;
    const leftLat = tipLat + ((by * backCos + py * sideSin) * wingLenMeters) / mPerDegLat;
    const rightLon = tipLon + ((bx * backCos - px * sideSin) * wingLenMeters) / mPerDegLon;
    const rightLat = tipLat + ((by * backCos - py * sideSin) * wingLenMeters) / mPerDegLat;

    chevrons.push([
      [leftLon, leftLat],
      [tipLon, tipLat],
      [rightLon, rightLat]
    ]);
  }

  return chevrons;
}

export interface TacticalGridGeoJSON {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, never>;
    geometry: {
      type: 'LineString';
      coordinates: Array<[number, number]>;
    };
  }>;
}

/**
 * Generates a subtle 0.01° (~1.1 km) lat/lon reference grid GeoJSON covering padded route bounds.
 */
export function buildTacticalGridGeoJSON(
  bounds: [number, number, number, number]
): TacticalGridGeoJSON {
  const padDeg = 0.04;
  const stepDeg = 0.01;
  const minLon = Math.floor((bounds[0] - padDeg) / stepDeg) * stepDeg;
  const minLat = Math.floor((bounds[1] - padDeg) / stepDeg) * stepDeg;
  const maxLon = Math.ceil((bounds[2] + padDeg) / stepDeg) * stepDeg;
  const maxLat = Math.ceil((bounds[3] + padDeg) / stepDeg) * stepDeg;

  const features: TacticalGridGeoJSON['features'] = [];

  for (let lon = minLon; lon <= maxLon + 1e-6; lon += stepDeg) {
    const roundedLon = Number(lon.toFixed(4));
    features.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [roundedLon, minLat],
          [roundedLon, maxLat]
        ]
      }
    });
  }

  for (let lat = minLat; lat <= maxLat + 1e-6; lat += stepDeg) {
    const roundedLat = Number(lat.toFixed(4));
    features.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [minLon, roundedLat],
          [maxLon, roundedLat]
        ]
      }
    });
  }

  return { type: 'FeatureCollection', features };
}

/**
 * Detects iOS / iPadOS browsers (including iPadOS 13+ reporting MacIntel with touch points)
 * because Apple Messages requires `sms:&body=...` instead of `sms:?body=...`.
 */
export function isAppleMobilePlatform(
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number
): boolean {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ua = userAgent ?? nav?.userAgent ?? '';
  const plat = platform ?? nav?.platform ?? '';
  const touchPoints = maxTouchPoints ?? nav?.maxTouchPoints ?? 0;
  return /(iPhone|iPad|iPod)/i.test(ua) || (/Mac/i.test(plat) && touchPoints > 1);
}

/**
 * Builds an SMS URI with the platform-appropriate delimiter before `body=`.
 */
export function buildSmsHref(
  body: string,
  userAgent?: string,
  platform?: string,
  maxTouchPoints?: number,
  recipient?: string | null
): string {
  const delimiter = isAppleMobilePlatform(userAgent, platform, maxTouchPoints) ? '&' : '?';
  return `sms:${recipient ?? ''}${delimiter}body=${encodeURIComponent(body)}`;
}

/**
 * Pulls a dialable phone number out of the free-text "contact" field of the safety timer
 * ("+996 555 12-34-56", "0555123456", "Мама 0555 123 456"). Telegram handles and links
 * return null. Kyrgyz local numbers (0XXX XXX XXX) are converted to +996.
 */
export function extractPhoneNumber(contact: string | null | undefined): string | null {
  if (!contact) return null;
  const text = contact.trim();
  if (/^@|t\.me\//i.test(text)) return null;
  const match = text.match(/\+?\d[\d\s().-]{6,}\d/);
  if (!match) return null;
  const plus = match[0].startsWith('+');
  const digits = match[0].replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  if (plus) return `+${digits}`;
  if (digits.length === 10 && digits.startsWith('0')) return `+996${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('996')) return `+${digits}`;
  if (digits.length === 9) return `+996${digits}`;
  return digits;
}

const VALID_ROUTE_ID_RE = /^[a-zA-Z0-9._-]{1,120}$/;

/**
 * Extracts a route ID from `#/route/<id>`, `#/route/<id>?...`, or `?route=<id>` URL parameters.
 */
export function extractRouteIdFromUrl(hash: string, search: string): string | null {
  let candidate: string | null = null;
  if (hash.startsWith('#/route/')) {
    const raw = hash.slice('#/route/'.length).split(/[?#]/)[0] ?? '';
    try {
      candidate = decodeURIComponent(raw).trim();
    } catch {
      candidate = raw.trim();
    }
  } else {
    const searchParam = new URLSearchParams(search).get('route');
    if (searchParam) {
      candidate = searchParam.trim();
    } else if (hash.includes('?')) {
      const hashQuery = hash.slice(hash.indexOf('?'));
      const hashParam = new URLSearchParams(hashQuery).get('route');
      if (hashParam) {
        candidate = hashParam.trim();
      }
    }
  }
  return candidate && VALID_ROUTE_ID_RE.test(candidate) ? candidate : null;
}

/**
 * Link to share a route: its public page (/route/<id>/, /ky/route/<id>/, /en/route/<id>/), which
 * messengers show with a preview card and which opens the route in the app with one tap. Routes
 * without a page (a user's own GPX) get the app link, which opens the route on the Map tab.
 */
export function buildRouteShareUrl(
  origin: string,
  routeId: string,
  lang: Language = 'ru',
  hasPublicPage = true
): string {
  const base = origin.replace(/\/+$/, '');
  const id = encodeURIComponent(routeId);
  if (!hasPublicPage) return `${base}/#/route/${id}`;
  return `${base}/${lang === 'ru' ? '' : `${lang}/`}route/${id}/`;
}

export interface CheckInMessageParams {
  lat: number;
  lon: number;
  altitudeM: number | null;
  routeName: string;
  nowMs: number;
  lang: Language;
}

/** "I'm OK, here is where I am" message for SMS / Telegram / WhatsApp, with a map link. */
export function buildCheckInMessage(p: CheckInMessageParams): string {
  const coords = `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
  const alt = p.altitudeM !== null && Number.isFinite(p.altitudeM) ? Math.round(p.altitudeM) : null;
  const time = new Date(p.nowMs + 6 * 3600 * 1000).toISOString().slice(11, 16);
  const map = `https://maps.google.com/?q=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;
  if (p.lang === 'ky') {
    return `Мен жакшымын. Азыр бул жердемин: ${coords}${alt !== null ? ` (${alt} м)` : ''}, «${p.routeName}» маршруту, ${time}. Карта: ${map}`;
  }
  if (p.lang === 'en') {
    return `I'm OK. I'm here now: ${coords}${alt !== null ? ` (${alt} m)` : ''}, route "${p.routeName}", ${time} (Bishkek). Map: ${map}`;
  }
  return `Я в порядке. Сейчас здесь: ${coords}${alt !== null ? ` (${alt} м)` : ''}, маршрут «${p.routeName}», ${time}. Карта: ${map}`;
}
