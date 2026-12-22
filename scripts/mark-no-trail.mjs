// Marks the stretches of our routes where OpenStreetMap has no trail or road (`noTrail` in the
// route data). The app draws them dashed and does not call the hiker back to them.
//
//   node scripts/mark-no-trail.mjs            check, print what would change
//   node scripts/mark-no-trail.mjs --write    update src/data/atlasRoutes.json and trailGeometries.json
//   ... --cache <dir>   keep the downloaded OSM ways there (<route id>.json) and reuse them
//   ... --only id,id    only these routes
//
// Run it again after changing a track. The first run downloads about 170 small answers from
// Overpass and takes a while.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const OVERPASS = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
/** Farther than this from every OSM way there is no trail under the line. */
const FAR_M = 100;
/** Our tracks are simplified, so a real trail can be up to ~150 m from the line for a short while. */
const PEAK_M = 160;
const MIN_LENGTH_M = 200;
const STEP_M = 20;

const M_LAT = 111320;
const metersPerLon = (lat) => M_LAT * Math.cos((lat * Math.PI) / 180);

/** Meters from p to the segment a–b; all points are [lon, lat]. */
function toSegmentM(p, a, b) {
  const kx = metersPerLon(p[1]);
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * M_LAT;
  const dx = (b[0] - a[0]) * kx;
  const dy = (b[1] - a[1]) * M_LAT;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * [from, to] indexes of the line's points between which it runs away from every way. A stretch
 * that starts in the middle of a segment takes the whole segment: it is one straight line.
 */
export function findNoTrail(line, ways) {
  const segments = ways.flatMap((w) => w.slice(1).map((p, i) => [w[i], p]));
  const pad = (PEAK_M * 1.5) / M_LAT;
  const nearestM = (p) => {
    const padLon = (PEAK_M * 1.5) / metersPerLon(p[1]);
    let best = Infinity;
    for (const [a, b] of segments) {
      if (Math.min(a[1], b[1]) - pad > p[1] || Math.max(a[1], b[1]) + pad < p[1]) continue;
      if (Math.min(a[0], b[0]) - padLon > p[0] || Math.max(a[0], b[0]) + padLon < p[0]) continue;
      const d = toSegmentM(p, a, b);
      if (d < best) best = d;
    }
    return best;
  };

  const runs = [];
  let run = null;
  const close = () => {
    if (run && run.meters >= MIN_LENGTH_M && run.peak > PEAK_M) runs.push([run.from, run.to]);
    run = null;
  };
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const length = Math.hypot((b[0] - a[0]) * metersPerLon(a[1]), (b[1] - a[1]) * M_LAT);
    const n = Math.max(1, Math.round(length / STEP_M));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const d = nearestM([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      if (d <= FAR_M) {
        close();
        continue;
      }
      run ??= { from: i - 1, to: i, meters: 0, peak: 0 };
      run.to = i;
      run.meters += length / n;
      run.peak = Math.max(run.peak, d);
    }
  }
  close();

  // Neighbours can now share a segment: join them.
  return runs.reduce((out, [from, to]) => {
    const last = out.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
    return out;
  }, []);
}

async function downloadWays(line) {
  const around = line.map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(',');
  const query = `[out:json][timeout:50];way(around:300,${around})["highway"];out body geom;`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'User-Agent': 'alatoo-guard-route-check/1.0' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(60_000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      // An overloaded server answers 200 with a remark and an incomplete list.
      if (json.remark) throw new Error(json.remark);
      return json.elements;
    } catch (err) {
      if (attempt === 4) throw err;
      await new Promise((r) => setTimeout(r, attempt * 4000));
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const cacheDir = option('--cache');
  const only = option('--only')?.split(',');
  if (cacheDir) mkdirSync(cacheDir, { recursive: true });

  const atlasPath = 'src/data/atlasRoutes.json';
  const geoPath = 'src/data/trailGeometries.json';
  const atlas = JSON.parse(readFileSync(atlasPath, 'utf8'));
  const geoRaw = readFileSync(geoPath, 'utf8');
  const geo = JSON.parse(geoRaw);
  const hidden = readFileSync('src/data/hiddenRoutes.ts', 'utf8');
  const targets = [...Object.entries(geo), ...atlas.map((r) => [r.id, r])].filter(
    ([id]) => (only ? only.includes(id) : !hidden.includes(`'${id}'`))
  );

  const failed = [];
  let marked = 0;
  for (const [id, route] of targets) {
    const file = cacheDir && path.join(cacheDir, `${id}.json`);
    let elements;
    try {
      elements = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : await downloadWays(route.polyline);
    } catch (err) {
      failed.push(`${id}: ${err.message}`);
      continue; // keeps the marks it had
    }
    if (file && !existsSync(file)) writeFileSync(file, JSON.stringify(elements));
    const ways = elements
      .filter((e) => e.type === 'way' && e.geometry && e.tags?.highway)
      .map((e) => e.geometry.map((p) => [p.lon, p.lat]));
    const found = findNoTrail(route.polyline, ways);
    const before = JSON.stringify(route.noTrail ?? []);
    if (found.length) {
      route.noTrail = found;
      marked++;
    } else delete route.noTrail;
    if (JSON.stringify(found) !== before) console.log(`${id}: ${before} → ${JSON.stringify(found)}`);
  }

  console.log(`\n${targets.length} routes, ${marked} with stretches without a trail, ${failed.length} not checked`);
  for (const line of failed) console.log(`  ${line}`);
  if (args.includes('--write')) {
    writeFileSync(atlasPath, JSON.stringify(atlas));
    writeFileSync(geoPath, JSON.stringify(geo, null, 2) + (geoRaw.endsWith('\n') ? '\n' : ''));
  }
  if (failed.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
