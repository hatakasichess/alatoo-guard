import fs from 'node:fs';
import path from 'node:path';
import { CURATED_TRAIL_SEEDS } from './kg-curated-seeds.mjs';

const EXISTING_IDS = new Set([
  'ala-archa-aksai',
  'ala-archa-ratsek',
  'ala-archa-uchitel',
  'alamedin-waterfall',
  'issyk-ata-waterfall',
  'kegeti-koltor',
  'karakol-alakul',
  'jeti-oguz-kokzhaiyk',
  'sonkul-kyzart',
  'naryn-kelsuu',
  'jalalabad-sarychelek',
  'jalalabad-arslanbob',
  'osh-tulpar-travellers',
  'talas-beshtash',
  'batken-aigultash'
]);

const REGION_META = {
  chuy: { ky: 'Чүй облусу', ru: 'Чуйская обл.', en: 'Chuy Region' },
  issykkul: { ky: 'Ысык-Көл облусу', ru: 'Иссык-Кульская обл.', en: 'Issyk-Kul Region' },
  naryn: { ky: 'Нарын облусу', ru: 'Нарынская обл.', en: 'Naryn Region' },
  jalalabad: { ky: 'Жалал-Абад облусу', ru: 'Джалал-Абадская обл.', en: 'Jalal-Abad Region' },
  osh: { ky: 'Ош / Алай', ru: 'Ошская обл. / Алай', en: 'Osh / Alay Region' },
  talas: { ky: 'Талас облусу', ru: 'Таласская обл.', en: 'Talas Region' },
  batken: { ky: 'Баткен облусу', ru: 'Баткенская обл.', en: 'Batken Region' }
};

function toRad(d) {
  return (d * Math.PI) / 180;
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function polylineDistanceKm(coords) {
  let meters = 0;
  for (let i = 1; i < coords.length; i++) {
    meters += haversineMeters(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  }
  return Number((meters / 1000).toFixed(1));
}

function isStrictKyrgyzstan(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat < 39.17 || lat > 42.96 || lon < 69.25 || lon > 80.32) return false;
  // Exclude northern Tien Shan / Almaty Kazakhstan border spillover
  if (lon >= 76.2 && lon <= 78.25 && lat >= 42.86) return false;
  if (lon >= 74.0 && lon <= 76.2 && lat >= 42.89) return false;
  return true;
}

function isUrbanWalk(coords, maxElevM) {
  if (maxElevM > 1400) return false;
  const [lon, lat] = coords[0];
  // Bishkek city center urban parks
  if (lat >= 42.81 && lat <= 42.93 && lon >= 74.5 && lon <= 74.7) return true;
  // Osh city urban flat roads (keep Sulaiman-Too!)
  if (lat >= 40.48 && lat <= 40.57 && lon >= 72.73 && lon <= 72.85 && maxElevM < 1050) return true;
  return false;
}

function inferRegionCode(lat, lon) {
  if (lat < 40.12 && lon < 72.1) return 'batken';
  if (lat < 40.9 && lon >= 72.1 && lon < 74.6) return 'osh';
  if (lat >= 42.08 && lon < 73.35) return 'talas';
  if (lat >= 40.9 && lat <= 42.15 && lon >= 70.6 && lon < 74.1) return 'jalalabad';
  if (lon >= 76.08 && lat >= 41.78) return 'issykkul';
  if (lat < 42.32 && lon >= 74.1) return 'naryn';
  return 'chuy';
}

function perpDist(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function simplifyRDP(points, eps) {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDist(points[i], points[0], points[points.length - 1]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > eps) {
    const left = simplifyRDP(points.slice(0, index + 1), eps);
    const right = simplifyRDP(points.slice(index), eps);
    return left.slice(0, -1).concat(right);
  }
  return [points[0], points[points.length - 1]];
}

function compactPolyline(rawCoords, maxPts = 65) {
  let eps = 0.0001;
  let simplified = simplifyRDP(rawCoords, eps);
  while (simplified.length > maxPts && eps < 0.015) {
    eps *= 1.35;
    simplified = simplifyRDP(rawCoords, eps);
  }
  return simplified.map(([lon, lat]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]);
}

function decodePolyline6(encoded) {
  const coords = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lon += result & 1 ? ~(result >> 1) : result >> 1;
    coords.push([lon * 1e-6, lat * 1e-6]);
  }
  return coords;
}

async function fetchValhallaLeg(a, b) {
  const res = await fetch('https://valhalla1.openstreetmap.de/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'AlaTooGuard/1.0' },
    body: JSON.stringify({
      locations: [
        { lat: a[0], lon: a[1], radius: 900 },
        { lat: b[0], lon: b[1], radius: 900 }
      ],
      costing: 'pedestrian',
      costing_options: {
        pedestrian: { walkway_factor: 0.7, use_hills: 1.0, max_hiking_difficulty: 6 }
      }
    }),
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`Valhalla HTTP ${res.status}`);
  const data = await res.json();
  const shape = data?.trip?.legs?.[0]?.shape;
  if (!shape) throw new Error('No shape');
  return decodePolyline6(shape);
}

async function fetchOsrmLeg(a, b) {
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'AlaTooGuard/1.0' },
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.[0]?.geometry?.coordinates?.length) {
    throw new Error(`OSRM ${data.code}`);
  }
  return data.routes[0].geometry.coordinates;
}

function subdivideFallback(a, b) {
  const pts = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t]);
  }
  return pts;
}

async function resolveWaypoints(waypoints, id) {
  const full = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const straightKm = Math.max(0.4, haversineMeters(a[0], a[1], b[0], b[1]) / 1000);
    let leg = null;
    try {
      const val = await fetchValhallaLeg(a, b);
      if (polylineDistanceKm(val) <= Math.max(3.5, straightKm * 3.0)) {
        leg = val;
      }
    } catch {
      // try OSRM fallback
    }
    if (!leg) {
      try {
        const osrm = await fetchOsrmLeg(a, b);
        if (polylineDistanceKm(osrm) <= Math.max(3.5, straightKm * 3.0)) {
          leg = osrm;
        }
      } catch {
        // use alpine glacier/off-trail subdivision
      }
    }
    if (!leg) {
      leg = subdivideFallback(a, b);
    }
    const first = leg[0];
    if (haversineMeters(first[1], first[0], a[0], a[1]) > 350) {
      leg.unshift([a[1], a[0]]);
    }
    const last = leg[leg.length - 1];
    if (haversineMeters(last[1], last[0], b[0], b[1]) > 350) {
      leg.push([b[1], b[0]]);
    }
    if (full.length === 0) full.push(...leg);
    else full.push(...leg.slice(1));
  }
  if (full.length < 2) {
    console.warn(`Warn: ${id} fell back to 2-pt segment`);
  }
  return compactPolyline(full, 65);
}

async function queryOverpass(ql) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];
  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'User-Agent': 'AlaTooGuard/1.0 (https://github.com/hatakasichess/alatoo-guard)',
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'data=' + encodeURIComponent(ql),
        signal: AbortSignal.timeout(65000)
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        return JSON.parse(text);
      }
    } catch {
      // try next mirror
    }
  }
  return { elements: [] };
}

/**
 * Stitches OSM way segments into the longest continuous [lon, lat] chain.
 */
function stitchSegments(segments) {
  if (segments.length === 0) return [];
  const unused = segments
    .filter((s) => s.length >= 2)
    .map((s) => s.map((pt) => [pt.lon, pt.lat]));
  if (unused.length === 0) return [];

  const chains = [];
  while (unused.length > 0) {
    let chain = unused.shift();
    let changed = true;
    while (changed) {
      changed = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      let bestIdx = -1;
      let bestDist = 450;
      let attachAt = 'tail';
      let reverseSeg = false;

      for (let i = 0; i < unused.length; i++) {
        const seg = unused[i];
        const sHead = seg[0];
        const sTail = seg[seg.length - 1];

        const dTH = haversineMeters(tail[1], tail[0], sHead[1], sHead[0]);
        if (dTH < bestDist) {
          bestDist = dTH;
          bestIdx = i;
          attachAt = 'tail';
          reverseSeg = false;
        }
        const dTT = haversineMeters(tail[1], tail[0], sTail[1], sTail[0]);
        if (dTT < bestDist) {
          bestDist = dTT;
          bestIdx = i;
          attachAt = 'tail';
          reverseSeg = true;
        }
        const dHT = haversineMeters(head[1], head[0], sTail[1], sTail[0]);
        if (dHT < bestDist) {
          bestDist = dHT;
          bestIdx = i;
          attachAt = 'head';
          reverseSeg = false;
        }
        const dHH = haversineMeters(head[1], head[0], sHead[1], sHead[0]);
        if (dHH < bestDist) {
          bestDist = dHH;
          bestIdx = i;
          attachAt = 'head';
          reverseSeg = true;
        }
      }

      if (bestIdx !== -1) {
        const chosen = unused.splice(bestIdx, 1)[0];
        const oriented = reverseSeg ? [...chosen].reverse() : chosen;
        if (attachAt === 'tail') {
          chain = chain.concat(oriented.slice(1));
        } else {
          chain = oriented.slice(0, -1).concat(chain);
        }
        changed = true;
      }
    }
    chains.push(chain);
  }

  chains.sort((a, b) => polylineDistanceKm(b) - polylineDistanceKm(a));
  return chains[0];
}

async function hydrateElevationsBatch(routesList) {
  const samplePointsPerRoute = 16;
  const flatCoords = [];
  for (const r of routesList) {
    const poly = r.polyline;
    for (let i = 0; i < samplePointsPerRoute; i++) {
      const idx = Math.min(poly.length - 1, Math.round((i / (samplePointsPerRoute - 1)) * (poly.length - 1)));
      flatCoords.push(poly[idx]);
    }
  }

  const allElevations = new Array(flatCoords.length).fill(2200);
  const batchSize = 80;
  for (let i = 0; i < flatCoords.length; i += batchSize) {
    const slice = flatCoords.slice(i, i + batchSize);
    const lats = slice.map((c) => c[1].toFixed(4)).join(',');
    const lons = slice.map((c) => c[0].toFixed(4)).join(',');
    let ok = false;
    for (let attempt = 0; attempt < 5 && !ok; attempt++) {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`,
          { headers: { 'User-Agent': 'AlaTooGuard/1.0' }, signal: AbortSignal.timeout(12000) }
        );
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.elevation)) {
            for (let k = 0; k < json.elevation.length; k++) {
              const val = Number(json.elevation[k]);
              if (Number.isFinite(val)) allElevations[i + k] = Math.round(val);
            }
            ok = true;
          }
        } else {
          await new Promise((r) => setTimeout(r, 3500 * (attempt + 1)));
        }
      } catch {
        await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
      }
    }
    await new Promise((res) => setTimeout(res, 950));
  }

  for (let idx = 0; idx < routesList.length; idx++) {
    const r = routesList[idx];
    const slice = allElevations.slice(idx * samplePointsPerRoute, (idx + 1) * samplePointsPerRoute);
    r.elevationProfile = slice;
    r.minElevationM = Math.min(...slice);
    r.maxElevationM = Math.max(...slice);
  }
}

function bboxOf(poly) {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of poly) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return [
    Number((minLon - 0.012).toFixed(4)),
    Number((minLat - 0.012).toFixed(4)),
    Number((maxLon + 0.012).toFixed(4)),
    Number((maxLat + 0.012).toFixed(4))
  ];
}

function attachRescuePoints(route, osmPois) {
  const points = [];
  const start = route.trailhead;
  const end = route.summit;

  points.push({
    id: `${route.id}-start-sig`,
    type: 'signal',
    lat: start.lat,
    lon: start.lon,
    elevationM: route.minElevationM,
    name: {
      ky: 'Башталыш чекити (GPS/Таймер)',
      ru: 'Старт маршрута (Ориентир / Связь у входа)',
      en: 'Trailhead (Start & Check-in Point)'
    },
    note: {
      ky: 'Чыгар алдында коопсуздук таймерин күйгүзүңүз.',
      ru: 'Удобная точка старта; включите таймер безопасности перед подъёмом.',
      en: 'Recommended trailhead to arm Dead Man’s Switch before ascending.'
    }
  });

  // Match up to 3 nearby real OSM POIs within 1.4 km of trail endpoints/midpoint
  const mid = route.polyline[Math.floor(route.polyline.length / 2)];
  let added = 0;
  for (const poi of osmPois) {
    if (added >= 3) break;
    const d1 = haversineMeters(poi.lat, poi.lon, start.lat, start.lon);
    const d2 = haversineMeters(poi.lat, poi.lon, end.lat, end.lon);
    const d3 = haversineMeters(poi.lat, poi.lon, mid[1], mid[0]);
    if (Math.min(d1, d2, d3) <= 1400) {
      points.push({
        id: `${route.id}-poi-${poi.id}`,
        type: poi.type,
        lat: Number(poi.lat.toFixed(5)),
        lon: Number(poi.lon.toFixed(5)),
        elevationM: poi.elevationM || route.minElevationM,
        name: poi.name,
        note: poi.note
      });
      added++;
    }
  }

  return points;
}

function mapPoiElements(elements) {
  const out = [];
  for (const el of elements) {
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!isStrictKyrgyzstan(lat, lon)) continue;
    const tags = el.tags ?? {};
    const title = tags.name || tags['name:ru'] || tags['name:en'] || tags['name:ky'];
    if (!title) continue;

    let type = 'shelter';
    if (tags.waterway === 'waterfall' || tags.natural === 'spring') {
      type = 'water';
    } else if (tags.mountain_pass === 'yes') {
      type = 'signal';
    }
    const ele = Number(tags.ele);
    out.push({
      id: el.id,
      type,
      lat,
      lon,
      elevationM: Number.isFinite(ele) ? Math.round(ele) : 0,
      name: {
        ky: tags['name:ky'] || title,
        ru: tags['name:ru'] || title,
        en: tags['name:en'] || title
      },
      note: {
        ky: 'OpenStreetMap базалык чекити',
        ru: 'Точка из карты OpenStreetMap',
        en: 'OpenStreetMap landmark'
      }
    });
  }
  return out;
}

function classifyOsmCategories(name, distKm, maxElev, routeTag) {
  const cats = new Set();
  const txt = name.toLowerCase();
  cats.add(distKm >= 14 ? 'multi_day' : 'day_hike');
  if (routeTag === 'horse' || routeTag === 'mtb') cats.add('horse_mtb');
  if (/(озер|көл|кол|lake|kul|кель)/.test(txt)) cats.add('lake');
  if (/(водопад|шаркырат|waterfall)/.test(txt)) cats.add('waterfall');
  if (/(перевал|ашуу|пик|чоку|pass|peak)/.test(txt) || maxElev >= 3600) cats.add('summit_pass');
  if (/(каньон|ущел|капчыгай|canyon|gorge)/.test(txt)) cats.add('canyon_gorge');
  if (/(источник|арашан|ысык|spring)/.test(txt)) cats.add('hot_spring');
  return [...cats];
}

function normalizeNameKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[-–—_./()«»"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  console.log(`1/4 Routing ${CURATED_TRAIL_SEEDS.length} curated corridors via Valhalla/OSRM...`);
  const curatedBuilt = await runPool(CURATED_TRAIL_SEEDS, 5, async (seed) => {
    const polyline = await resolveWaypoints(seed.waypoints, seed.id);
    const distanceKm = Math.max(0.5, polylineDistanceKm(polyline));
    const start = { lat: polyline[0][1], lon: polyline[0][0] };
    const end = { lat: polyline[polyline.length - 1][1], lon: polyline[polyline.length - 1][0] };
    return {
      id: seed.id,
      smsCode: seed.id.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12),
      regionCode: seed.regionCode,
      corridorId: seed.corridorId,
      variantLabel: seed.variant,
      activityTypes: seed.categories,
      sourceTag: 'curated',
      ...(seed.borderPermit ? { borderPermitRequired: true } : {}),
      region: REGION_META[seed.regionCode],
      name: seed.name,
      summary: seed.summary,
      difficulty: seed.difficulty,
      distanceKm,
      estimatedHours: 4,
      minElevationM: 2000,
      maxElevationM: 2800,
      trailhead: start,
      summit: end,
      bbox: bboxOf(polyline),
      elevationProfile: [],
      polyline,
      rescuePoints: []
    };
  });

  console.log('2/4 Fetching Kyrgyzstan OSM relations, sac_scale mountain trails & POIs (area 3600178009)...');
  const [relRes, wayRes, poiRes] = await Promise.all([
    queryOverpass(
      `[out:json][timeout:55];area(3600178009)->.kg;(relation["type"="route"]["route"~"hiking|foot|horse|mtb|ski"](area.kg););out geom;`
    ),
    queryOverpass(
      `[out:json][timeout:55];area(3600178009)->.kg;(way["highway"~"path|track|footway"]["name"]["sac_scale"](area.kg);way["highway"="path"]["name"](area.kg););out geom;`
    ),
    queryOverpass(
      `[out:json][timeout:40];area(3600178009)->.kg;(node["tourism"~"alpine_hut|wilderness_hut"](area.kg);node["mountain_pass"="yes"]["name"](area.kg);node["waterway"="waterfall"]["name"](area.kg);node["natural"="spring"]["name"](area.kg););out body;`
    )
  ]);

  const osmPois = mapPoiElements(poiRes.elements || []);
  console.log(
    `   Fetched ${(relRes.elements || []).length} OSM relations, ${(wayRes.elements || []).length} named paths, ${osmPois.length} POIs.`
  );

  const osmCandidates = [];
  const seenNames = new Set(
    curatedBuilt.flatMap((r) => [normalizeNameKey(r.name.ru), normalizeNameKey(r.name.en)])
  );

  // Process OSM relations first
  for (const rel of relRes.elements || []) {
    const tags = rel.tags || {};
    const rawName = tags.name || tags['name:ru'] || tags['name:en'] || tags['name:ky'];
    if (!rawName || rawName.length < 3) continue;

    const wayGeoms = (rel.members || [])
      .filter((m) => m.type === 'way' && Array.isArray(m.geometry) && m.geometry.length >= 2)
      .map((m) => m.geometry);
    const stitched = stitchSegments(wayGeoms);
    if (stitched.length < 2) continue;

    const polyline = compactPolyline(stitched, 65);
    const distKm = polylineDistanceKm(polyline);
    const start = { lat: polyline[0][1], lon: polyline[0][0] };
    const end = { lat: polyline[polyline.length - 1][1], lon: polyline[polyline.length - 1][0] };
    const mid = polyline[Math.floor(polyline.length / 2)];
    if (!isStrictKyrgyzstan(start.lat, start.lon) || !isStrictKyrgyzstan(mid[1], mid[0])) continue;
    if (distKm < 1.2 || distKm > 125) continue;

    const regionCode = inferRegionCode(mid[1], mid[0]);
    const id = `osm-rel-${rel.id}`;
    if (EXISTING_IDS.has(id)) continue;

    const ruName = tags['name:ru'] || rawName;
    const enName = tags['name:en'] || rawName;
    const kyName = tags['name:ky'] || rawName;
    seenNames.add(normalizeNameKey(ruName));
    seenNames.add(normalizeNameKey(enName));

    const routeKind = tags.route || 'hiking';
    osmCandidates.push({
      id,
      smsCode: `OSM-${String(rel.id).slice(-6)}`,
      regionCode,
      sourceTag: 'osm',
      region: REGION_META[regionCode],
      name: { ky: kyName, ru: ruName, en: enName },
      variantLabel: {
        ky: `OSM · ${distKm} км`,
        ru: `OSM-трек · ${distKm} км`,
        en: `OSM Track · ${distKm} km`
      },
      summary: {
        ky: `OpenStreetMap коомчулугунун маршруту (${routeKind}, ${distKm} км).`,
        ru: `Трек сообщества OpenStreetMap (${routeKind}, ${distKm} км). Проверьте воду и связь на карте.`,
        en: `OpenStreetMap community trail (${routeKind}, ${distKm} km).`
      },
      difficulty: distKm > 15 ? 'hard' : distKm > 6 ? 'moderate' : 'easy',
      distanceKm: distKm,
      estimatedHours: 4,
      minElevationM: 2000,
      maxElevationM: 2500,
      trailhead: start,
      summit: end,
      bbox: bboxOf(polyline),
      elevationProfile: [],
      polyline,
      rescuePoints: [],
      _routeTag: routeKind
    });
  }

  // Group named OSM paths/sac_scale trails by trail name + region to build genuine hiking corridors
  const namedWayGroups = new Map();
  for (const w of wayRes.elements || []) {
    const tags = w.tags || {};
    const name = tags.name || tags['name:ru'] || tags['name:en'] || tags['name:ky'];
    if (!name || name.length < 4 || !Array.isArray(w.geometry) || w.geometry.length < 2) continue;
    const first = w.geometry[0];
    if (!isStrictKyrgyzstan(first.lat, first.lon)) continue;
    const region = inferRegionCode(first.lat, first.lon);
    const key = `${region}::${normalizeNameKey(name)}`;
    if (!namedWayGroups.has(key)) {
      namedWayGroups.set(key, { name, tags, region, ways: [] });
    }
    namedWayGroups.get(key).ways.push(w.geometry);
  }

  let wayCount = 0;
  for (const [, grp] of namedWayGroups) {
    if (seenNames.has(normalizeNameKey(grp.name))) continue;
    const stitched = stitchSegments(grp.ways);
    if (stitched.length < 2) continue;
    const polyline = compactPolyline(stitched, 60);
    const distKm = polylineDistanceKm(polyline);
    if (distKm < 1.8 || distKm > 80) continue;

    const start = { lat: polyline[0][1], lon: polyline[0][0] };
    const end = { lat: polyline[polyline.length - 1][1], lon: polyline[polyline.length - 1][0] };
    const slug = normalizeNameKey(grp.name).replace(/[^a-z0-9]+/g, '-').slice(0, 18);
    wayCount++;
    const id = `osm-trail-${wayCount}-${slug || 'kg'}`;

    osmCandidates.push({
      id,
      smsCode: `TRL-${wayCount}`,
      regionCode: grp.region,
      sourceTag: 'osm',
      region: REGION_META[grp.region],
      name: {
        ky: grp.tags['name:ky'] || grp.name,
        ru: grp.tags['name:ru'] || grp.name,
        en: grp.tags['name:en'] || grp.name
      },
      variantLabel: {
        ky: `Чыйыр · ${distKm} км`,
        ru: `Тропа OSM · ${distKm} км`,
        en: `OSM Path · ${distKm} km`
      },
      summary: {
        ky: `OpenStreetMap тоо чыйыры (${distKm} км). Оффлайн картада жеткиликтүү.`,
        ru: `Горная тропа из базы OpenStreetMap (${distKm} км). Доступна оффлайн на карте.`,
        en: `Mountain trail from OpenStreetMap (${distKm} km). Works fully offline.`
      },
      difficulty: grp.tags.sac_scale?.includes('alpine') || distKm > 15 ? 'hard' : distKm > 6 ? 'moderate' : 'easy',
      distanceKm: distKm,
      estimatedHours: 4,
      minElevationM: 2000,
      maxElevationM: 2500,
      trailhead: start,
      summit: end,
      bbox: bboxOf(polyline),
      elevationProfile: [],
      polyline,
      rescuePoints: [],
      _sac: grp.tags.sac_scale || ''
    });
  }

  // Merge and deduplicate
  const allCombined = [...curatedBuilt];
  for (const cand of osmCandidates) {
    if (allCombined.length >= 235) break;
    // Drop obvious duplicate coordinates to curated routes unless it's a valid variation of distance > 15% diff
    const exactDup = allCombined.some(
      (ex) =>
        haversineMeters(ex.trailhead.lat, ex.trailhead.lon, cand.trailhead.lat, cand.trailhead.lon) < 180 &&
        haversineMeters(ex.summit.lat, ex.summit.lon, cand.summit.lat, cand.summit.lon) < 180 &&
        Math.abs(ex.distanceKm - cand.distanceKm) < 0.6
    );
    if (!exactDup) {
      allCombined.push(cand);
    }
  }

  console.log(`3/4 Hydrating DEM elevations for ${allCombined.length} routes via Open-Meteo...`);
  await hydrateElevationsBatch(allCombined);

  // Finalize durations, categories, difficulty, urban filtering, and POI attachments
  const finalized = [];
  for (const r of allCombined) {
    if (r.sourceTag === 'osm' && isUrbanWalk(r.polyline, r.maxElevationM)) {
      continue;
    }
    const elevGain = Math.max(0, r.maxElevationM - r.minElevationM);
    r.estimatedHours = Number(Math.max(1.0, r.distanceKm / 3.2 + elevGain / 580).toFixed(1));
    if (r.sourceTag === 'osm') {
      r.difficulty =
        elevGain > 1000 || r.maxElevationM >= 3800 || r.distanceKm > 17
          ? 'hard'
          : elevGain > 450 || r.distanceKm > 7
            ? 'moderate'
            : 'easy';
      r.activityTypes = classifyOsmCategories(
        `${r.name.ru} ${r.name.en}`,
        r.distanceKm,
        r.maxElevationM,
        r._routeTag
      );
      delete r._routeTag;
      delete r._sac;
    }
    r.rescuePoints = attachRescuePoints(r, osmPois);
    finalized.push(r);
  }

  console.log('4/4 Summary by region:');
  const byReg = {};
  for (const r of finalized) byReg[r.regionCode] = (byReg[r.regionCode] || 0) + 1;
  console.log(byReg, `Total atlas routes added: ${finalized.length}`);

  const outPath = path.resolve('src/data/atlasRoutes.json');
  fs.writeFileSync(outPath, JSON.stringify(finalized));
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`Saved ${finalized.length} routes to ${outPath} (${kb} KB).`);
}

await main();
