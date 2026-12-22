import fs from 'node:fs';
import path from 'node:path';

// Verified OSM/Nominatim trailhead & destination coordinates in Kyrgyzstan (WGS84)
const ROUTES_INPUT = [
  {
    id: 'ala-archa-aksai',
    waypoints: [
      [42.56187, 74.48292],
      [42.54648, 74.51726]
    ]
  },
  {
    id: 'ala-archa-ratsek',
    waypoints: [
      [42.56187, 74.48292],
      [42.54648, 74.51726],
      [42.53499, 74.52878]
    ]
  },
  {
    id: 'ala-archa-uchitel',
    waypoints: [
      [42.56187, 74.48292],
      [42.53499, 74.52878],
      [42.53802, 74.55306]
    ]
  },
  {
    id: 'alamedin-waterfall',
    waypoints: [
      [42.6306, 74.66976],
      [42.5979, 74.6622]
    ]
  },
  {
    id: 'issyk-ata-waterfall',
    waypoints: [
      [42.59871, 74.9074],
      [42.5796, 74.9045]
    ]
  },
  {
    id: 'kegeti-koltor',
    waypoints: [
      [42.61989, 75.14023],
      [42.56374, 75.16133]
    ]
  },
  {
    id: 'karakol-alakul',
    waypoints: [
      [42.3795, 78.459],
      [42.3178, 78.468],
      [42.3255, 78.5015],
      [42.3185, 78.533]
    ]
  },
  {
    id: 'jeti-oguz-kokzhaiyk',
    waypoints: [
      [42.33122, 78.23997],
      [42.29576, 78.2704]
    ]
  },
  {
    id: 'sonkul-kyzart',
    waypoints: [
      [41.98038, 74.95281],
      [41.9572, 75.0645],
      [41.9157, 75.1405]
    ]
  },
  {
    id: 'naryn-kelsuu',
    waypoints: [
      [40.7615, 76.4325],
      [40.65682, 76.39094]
    ]
  },
  {
    id: 'jalalabad-sarychelek',
    waypoints: [
      [41.8495, 71.9765],
      [41.89501, 71.95921]
    ]
  },
  {
    id: 'jalalabad-arslanbob',
    waypoints: [
      [41.33734, 72.92865],
      [41.3458, 72.9374],
      [41.3449, 72.9639]
    ]
  },
  {
    id: 'osh-tulpar-travellers',
    waypoints: [
      [39.50715, 72.93673],
      [39.4372, 72.89935]
    ]
  },
  {
    id: 'talas-beshtash',
    waypoints: [
      [42.3485, 72.3095],
      [42.2405, 72.392]
    ]
  },
  {
    id: 'batken-aigultash',
    waypoints: [
      [39.94585, 70.9308],
      [39.96463, 70.96992]
    ]
  }
];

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

/**
 * Decodes Valhalla polyline6 string into GeoJSON [lon, lat] coordinate pairs.
 */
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
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlon = result & 1 ? ~(result >> 1) : result >> 1;
    lon += dlon;

    coords.push([lon * 1e-6, lat * 1e-6]);
  }
  return coords;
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

async function fetchValhallaLeg(a, b) {
  const res = await fetch('https://valhalla1.openstreetmap.de/route', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'AlaTooGuard/1.0' },
    body: JSON.stringify({
      locations: [
        { lat: a[0], lon: a[1], radius: 600 },
        { lat: b[0], lon: b[1], radius: 600 }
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
  if (!shape) throw new Error(data.error || 'Valhalla no shape');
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
    throw new Error(`OSRM error: ${data.code}`);
  }
  return data.routes[0].geometry.coordinates;
}

async function resolveRouteCoords(route) {
  const full = [];
  for (let i = 0; i < route.waypoints.length - 1; i++) {
    const a = route.waypoints[i];
    const b = route.waypoints[i + 1];
    const straightKm = haversineMeters(a[0], a[1], b[0], b[1]) / 1000;

    let leg = null;
    try {
      const valLeg = await fetchValhallaLeg(a, b);
      const valKm = polylineDistanceKm(valLeg);
      if (valKm <= Math.max(2.5, straightKm * 2.5)) {
        leg = valLeg;
      } else {
        console.log(`  [valhalla detour] ${route.id} leg ${i}: ${valKm}km vs straight ${straightKm.toFixed(1)}km`);
      }
    } catch (e) {
      console.log(`  [valhalla err] ${route.id} leg ${i}: ${e.message}`);
    }

    if (!leg) {
      try {
        const osrmLeg = await fetchOsrmLeg(a, b);
        const osrmKm = polylineDistanceKm(osrmLeg);
        if (osrmKm <= Math.max(2.5, straightKm * 2.5)) {
          leg = osrmLeg;
        } else {
          console.log(`  [osrm detour] ${route.id} leg ${i}: ${osrmKm}km vs straight ${straightKm.toFixed(1)}km`);
        }
      } catch (e) {
        console.log(`  [osrm err] ${route.id} leg ${i}: ${e.message}`);
      }
    }

    if (!leg) {
      leg = [
        [a[1], a[0]],
        [b[1], b[0]]
      ];
    }

    // Ensure exact summit/waypoint endpoint if router stopped >250m short on alpine ridge
    const last = leg[leg.length - 1];
    if (haversineMeters(last[1], last[0], b[0], b[1]) > 250) {
      leg.push([b[1], b[0]]);
    }

    if (full.length === 0) {
      full.push(...leg);
    } else {
      full.push(...leg.slice(1));
    }
  }
  return full;
}

async function fetchElevations(coords) {
  const sampleCount = 24;
  const sampled = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(
      coords.length - 1,
      Math.round((i / (sampleCount - 1)) * (coords.length - 1))
    );
    sampled.push(coords[idx]);
  }
  const lats = sampled.map((c) => c[1].toFixed(5)).join(',');
  const lons = sampled.map((c) => c[0].toFixed(5)).join(',');
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Elevation HTTP ${res.status}`);
  const data = await res.json();
  return (data.elevation ?? []).map((e) => Math.round(e));
}

async function main() {
  const output = {};

  for (const r of ROUTES_INPUT) {
    const rawCoords = await resolveRouteCoords(r);

    let eps = 0.00008;
    let simplified = simplifyRDP(rawCoords, eps);
    while (simplified.length > 180) {
      eps *= 1.4;
      simplified = simplifyRDP(rawCoords, eps);
    }

    const polyline = simplified.map(([lon, lat]) => [
      Number(lon.toFixed(5)),
      Number(lat.toFixed(5))
    ]);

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

    const bbox = [
      Number((minLon - 0.012).toFixed(4)),
      Number((minLat - 0.012).toFixed(4)),
      Number((maxLon + 0.012).toFixed(4)),
      Number((maxLat + 0.012).toFixed(4))
    ];

    const elevationProfile = await fetchElevations(polyline);
    const distanceKm = polylineDistanceKm(polyline);
    const minElevationM = Math.min(...elevationProfile);
    const maxElevationM = Math.max(...elevationProfile);

    output[r.id] = {
      distanceKm,
      minElevationM,
      maxElevationM,
      trailhead: { lat: polyline[0][1], lon: polyline[0][0] },
      summit: {
        lat: polyline[polyline.length - 1][1],
        lon: polyline[polyline.length - 1][0]
      },
      bbox,
      elevationProfile,
      polyline
    };

    console.log(
      `${r.id.padEnd(22)} pts=${String(polyline.length).padStart(3)} dist=${String(distanceKm).padStart(5)}km elev=${minElevationM}..${maxElevationM}m`
    );

    await new Promise((res) => setTimeout(res, 250));
  }

  const outPath = path.resolve('src/data/trailGeometries.json');
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(`Saved ${Object.keys(output).length} routes to ${outPath}`);
}

await main();
