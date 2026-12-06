import fs from 'node:fs';
import path from 'node:path';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function classifyOsmCategories(name, distKm, maxElev) {
  const cats = new Set();
  const txt = name.toLowerCase();
  cats.add(distKm >= 14 ? 'multi_day' : 'day_hike');
  if (/(озер|көл|кол|lake|kul|кель)/.test(txt)) cats.add('lake');
  if (/(водопад|шаркырат|waterfall)/.test(txt)) cats.add('waterfall');
  if (/(перевал|ашуу|пик|чоку|pass|peak)/.test(txt) || maxElev >= 3600) cats.add('summit_pass');
  if (/(каньон|ущел|капчыгай|canyon|gorge)/.test(txt)) cats.add('canyon_gorge');
  if (/(источник|арашан|ысык|spring)/.test(txt)) cats.add('hot_spring');
  return [...cats];
}

function isUrbanWalk(coords, maxElevM) {
  if (maxElevM >= 1300) return false;
  const [lon, lat] = coords[0];
  if (lat >= 42.81 && lat <= 42.93 && lon >= 74.5 && lon <= 74.7) return true;
  if (lat >= 40.48 && lat <= 40.57 && lon >= 72.73 && lon <= 72.85 && maxElevM < 1050) return true;
  return false;
}

async function main() {
  const atlasPath = path.resolve('src/data/atlasRoutes.json');
  const raw = JSON.parse(fs.readFileSync(atlasPath, 'utf8'));

  // Drop utility non-trails (e.g. powerlines)
  const atlas = raw.filter(
    (r) => !/powerline/i.test(`${r.name?.en ?? ''} ${r.name?.ru ?? ''}`)
  );

  const missing = atlas.filter((r) => r.minElevationM === 2200 && r.maxElevationM === 2200);
  console.log(`Total atlas routes: ${atlas.length}; routes needing DEM hydration: ${missing.length}`);

  const samplePerRoute = 12;
  const flatCoords = [];
  for (const r of missing) {
    const poly = r.polyline;
    for (let i = 0; i < samplePerRoute; i++) {
      const idx = Math.min(
        poly.length - 1,
        Math.round((i / (samplePerRoute - 1)) * (poly.length - 1))
      );
      flatCoords.push(poly[idx]);
    }
  }

  const allElev = new Array(flatCoords.length).fill(null);
  const batchSize = 96; // 8 routes per batch
  const totalBatches = Math.ceil(flatCoords.length / batchSize);

  for (let i = 0; i < flatCoords.length; i += batchSize) {
    const batchNum = Math.floor(i / batchSize) + 1;
    const slice = flatCoords.slice(i, i + batchSize);
    const lats = slice.map((c) => c[1].toFixed(4)).join(',');
    const lons = slice.map((c) => c[0].toFixed(4)).join(',');

    let ok = false;
    for (let attempt = 0; attempt < 6 && !ok; attempt++) {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`,
          { headers: { 'User-Agent': 'AlaTooGuard/1.0' }, signal: AbortSignal.timeout(15000) }
        );
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.elevation)) {
            for (let k = 0; k < json.elevation.length; k++) {
              const val = Number(json.elevation[k]);
              if (Number.isFinite(val)) allElev[i + k] = Math.round(val);
            }
            ok = true;
            console.log(`  Batch ${batchNum}/${totalBatches} OK`);
          }
        } else {
          const waitMs = 3500 * (attempt + 1);
          console.log(`  Batch ${batchNum} HTTP ${res.status} -> backing off ${waitMs}ms...`);
          await sleep(waitMs);
        }
      } catch (err) {
        const waitMs = 2500 * (attempt + 1);
        console.log(`  Batch ${batchNum} error (${err.message}) -> retrying in ${waitMs}ms...`);
        await sleep(waitMs);
      }
    }
    if (!ok) {
      throw new Error(`Open-Meteo batch ${batchNum} failed after 6 attempts`);
    }
    if (i + batchSize < flatCoords.length) {
      await sleep(950);
    }
  }

  for (let idx = 0; idx < missing.length; idx++) {
    const r = missing[idx];
    const slice = allElev.slice(idx * samplePerRoute, (idx + 1) * samplePerRoute);
    if (slice.some((v) => v === null)) {
      throw new Error(`Incomplete elevation slice for ${r.id}`);
    }
    r.elevationProfile = slice;
    r.minElevationM = Math.min(...slice);
    r.maxElevationM = Math.max(...slice);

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
        r.maxElevationM
      );
    }
    if (Array.isArray(r.rescuePoints) && r.rescuePoints.length > 0) {
      r.rescuePoints[0].elevationM = r.minElevationM;
    }
  }

  const cleaned = atlas.filter((r) => !(r.sourceTag === 'osm' && isUrbanWalk(r.polyline, r.maxElevationM)));
  fs.writeFileSync(atlasPath, JSON.stringify(cleaned));
  const kb = Math.round(fs.statSync(atlasPath).size / 1024);
  console.log(`Patched and saved ${cleaned.length} routes to ${atlasPath} (${kb} KB).`);
}

await main();
