// Puts a guide's GPS track into the app, from the GPX the bot sends to the moderator:
//  - a guide check: the route's approximate line is replaced by the guide's track, labelled
//    "Guide's track" with the guide's name and date (src/data/guideTracks.json). A route hidden
//    after the audit comes back with it;
//  - a new route a guide proposed: the route is added with the track as its line
//    (src/data/guideRoutes.json). Its name and description are in the guide's language only:
//    translate them in the JSON before merging.
//
//   node scripts/apply-guide-track.mjs <track.gpx> [--dry-run]
//   node scripts/apply-guide-track.mjs <track.gpx> --route <id> --guide "Name" [--org "Org"] --date YYYY-MM-DD
//   node scripts/apply-guide-track.mjs <track.gpx> --new --name "Route" --difficulty easy|moderate|hard --id guide-xxxx --guide "Name" --date YYYY-MM-DD
//   node scripts/apply-guide-track.mjs --remove <route-id>
//
// The bot's GPX already carries everything; flags override it (needed for a GPX from elsewhere).
// Publish only what you approved, after talking to the guide. Elevations come from the Open-Meteo
// DEM (one request of 16 points); without network the GPX's own elevations are used if nearly all
// points have one. Review `git diff`, run `npm test`, then commit. The "Guide tracks" GitHub
// workflow runs this for every approved check and proposal and opens a pull request.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import {
  PROFILE_POINTS,
  buildGuideTrackEntry,
  buildNewRoute,
  cleanTrack,
  gpxProfile,
  haversineM,
  lineLengthKm,
  parseGpx,
  sampleAlong,
  shareNear
} from '../src/utils/guideTrackImport.ts';

const TRACKS_JSON = 'src/data/guideTracks.json';
const ROUTES_JSON = 'src/data/guideRoutes.json';
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes('--dry-run');
const fail = (msg) => {
  console.error(`Ошибка: ${msg}`);
  process.exit(1);
};
const note = dryRun ? ' (пробный запуск, файлы не изменены)' : '';

const tracks = JSON.parse(readFileSync(TRACKS_JSON, 'utf8'));
const guideRoutes = JSON.parse(readFileSync(ROUTES_JSON, 'utf8'));
const saveTracks = () => {
  const sorted = Object.fromEntries(Object.keys(tracks).sort().map((k) => [k, tracks[k]]));
  writeFileSync(TRACKS_JSON, `${JSON.stringify(sorted, null, 2)}\n`);
};
const saveRoutes = () => {
  guideRoutes.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(ROUTES_JSON, `${JSON.stringify(guideRoutes, null, 2)}\n`);
};

const removeId = flag('remove');
if (removeId) {
  if (tracks[removeId]) {
    delete tracks[removeId];
    if (!dryRun) saveTracks();
    console.log(`Трек гида убран с маршрута ${removeId}${note}.`);
  } else if (guideRoutes.some((r) => r.id === removeId)) {
    guideRoutes.splice(guideRoutes.findIndex((r) => r.id === removeId), 1);
    if (!dryRun) saveRoutes();
    console.log(`Маршрут ${removeId} от гида убран${note}.`);
  } else {
    fail(`нет ни трека гида, ни маршрута от гида с id ${removeId}`);
  }
  process.exit(0);
}

const VALUE_FLAGS = new Set(['--route', '--guide', '--org', '--date', '--check', '--remove', '--name', '--difficulty', '--id', '--description', '--lang']);
const file = args.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(args[i - 1]));
if (!file) fail('укажите GPX-файл: node scripts/apply-guide-track.mjs <track.gpx>');
const { points: raw, meta } = parseGpx(readFileSync(file, 'utf8'));

const isNew = args.includes('--new') || meta.kind === 'proposal';
// The bot names a check's file <route-id>-<YYYY-MM-DD>.gpx
const fromName = isNew ? null : basename(file).match(/^(.+)-(\d{4}-\d{2}-\d{2})\.gpx$/i);
const guideName = flag('guide') ?? meta.guide;
const guideOrg = flag('org') ?? meta.org;
const walkedOn = flag('date') ?? meta.walkedOn ?? fromName?.[2];
const checkId = flag('check') ?? meta.id;
if (!guideName) fail('не знаю имя гида: добавьте --guide "Имя"');
if (!walkedOn || !/^\d{4}-\d{2}-\d{2}$/.test(walkedOn)) fail('нужна дата похода: --date YYYY-MM-DD');

const atlas = JSON.parse(readFileSync('src/data/atlasRoutes.json', 'utf8'));
const geometries = JSON.parse(readFileSync('src/data/trailGeometries.json', 'utf8'));
const flagshipIds = [...readFileSync('src/data/routes.ts', 'utf8').matchAll(/^\s{4}id: '([^']+)'/gm)].map((m) => m[1]);
const hiddenSource = readFileSync('src/data/hiddenRoutes.ts', 'utf8');

let routeId;
let newRoute = null;
if (isNew) {
  const name = flag('name') ?? meta.name;
  const difficulty = flag('difficulty') ?? meta.difficulty;
  routeId = flag('id') ?? (meta.id ? `guide-${meta.id.slice(0, 8)}` : undefined);
  if (!name || name.trim().length < 3) fail('нужно название маршрута: --name "Название"');
  if (!['easy', 'moderate', 'hard'].includes(difficulty)) fail('нужна сложность: --difficulty easy|moderate|hard');
  if (!routeId || !/^guide-[a-z0-9-]{4,40}$/.test(routeId)) fail('нужен id вида guide-xxxx: --id guide-xxxx');
  if (atlas.some((r) => r.id === routeId) || flagshipIds.includes(routeId)) fail(`id ${routeId} уже занят`);
  newRoute = {
    name: name.trim(),
    lang: flag('lang') ?? meta.lang ?? 'ru',
    difficulty,
    description: (flag('description') ?? meta.description ?? '').trim()
  };
} else {
  routeId = flag('route') ?? meta.route ?? fromName?.[1];
  if (!routeId) fail('не знаю, какой это маршрут: добавьте --route <id>');
  // A route another guide proposed can be checked too: its line is that guide's track.
  const known = atlas.some((r) => r.id === routeId) || flagshipIds.includes(routeId) || guideRoutes.some((r) => r.id === routeId);
  if (!known) fail(`маршрута ${routeId} нет в приложении`);
}

const points = cleanTrack(raw);
if (points.length < 20) fail(`в треке слишком мало точек (${points.length} после очистки, нужно хотя бы 20)`);
const line = points.map((p) => [p[0], p[1]]);
const km = lineLengthKm(line);
if (km < 0.3) fail(`трек слишком короткий (${km.toFixed(2)} км)`);

async function demProfile() {
  const samples = sampleAlong(line, PROFILE_POINTS);
  const lat = samples.map((p) => p[1].toFixed(5)).join(',');
  const lon = samples.map((p) => p[0].toFixed(5)).join(',');
  const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`, {
    headers: { 'User-Agent': 'alatoo-guard-route-audit/1.0' },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`Open-Meteo ответил ${res.status}`);
  const json = await res.json();
  const elev = (json.elevation ?? []).map(Number);
  if (elev.length !== samples.length || elev.some((e) => !Number.isFinite(e))) throw new Error('Open-Meteo вернул неполные высоты');
  return elev.map((e) => Math.round(e));
}

let profile;
let profileSource = 'DEM Open-Meteo';
try {
  profile = await demProfile();
} catch (err) {
  profile = gpxProfile(points, PROFILE_POINTS);
  profileSource = 'высоты из GPX';
  if (!profile) fail(`не удалось получить высоты (${err.message}), а в GPX их нет`);
  console.warn(`Высоты из Open-Meteo недоступны (${err.message}), беру высоты из GPX.`);
}

/** Every route line in the app, for "is this the same as an existing route?" */
function allLines() {
  const out = atlas.map((r) => ({ id: r.id, name: r.name?.ru ?? r.id, line: r.polyline ?? [] }));
  for (const id of flagshipIds) if (geometries[id]) out.push({ id, name: id, line: geometries[id].polyline });
  for (const r of guideRoutes) out.push({ id: r.id, name: r.name?.ru ?? r.id, line: r.polyline });
  return out;
}

const who = `${guideName}${guideOrg ? ` (${guideOrg})` : ''}, ${walkedOn}${checkId ? `, заявка ${checkId}` : ''}`;
const summary = (entry) => {
  console.log(`Гид:      ${who}`);
  console.log(`Точек:    ${raw.length} в GPX → ${points.length} после очистки → ${entry.polyline.length} в маршруте`);
};

if (newRoute) {
  const start = { lat: points[0][1], lon: points[0][0] };
  const nearest = atlas.reduce((best, r) => {
    const d = haversineM([start.lon, start.lat], [r.trailhead.lon, r.trailhead.lat]);
    return d < best.d ? { r, d } : best;
  }, { r: atlas[0], d: Infinity });
  const route = buildNewRoute(points, profile, {
    id: routeId,
    name: newRoute.name,
    lang: newRoute.lang,
    description: newRoute.description,
    difficulty: newRoute.difficulty,
    guideName,
    guideOrg,
    walkedOn,
    regionCode: nearest.r.regionCode,
    region: nearest.r.region
  });
  console.log(`Новый маршрут: ${routeId} «${newRoute.name}» (${newRoute.difficulty})`);
  summary(route);
  console.log(`Длина:    ${route.distanceKm} км, ~${route.estimatedHours} ч`);
  console.log(`Высоты:   ${route.minElevationM}–${route.maxElevationM} м (${profileSource})`);
  console.log(`Регион:   ${route.region.ru} (по ближайшему маршруту ${nearest.r.id}, ${(nearest.d / 1000).toFixed(1)} км от старта)`);
  for (const other of allLines()) {
    if (other.id === routeId || other.line.length < 2) continue;
    const share = shareNear(route.polyline, other.line);
    if (share >= 0.7) {
      console.warn(`Внимание: ${Math.round(share * 100)}% трека идёт по маршруту ${other.id} «${other.name}». Возможно, это не новый маршрут, а трек гида к нему.`);
    }
  }
  const replacing = guideRoutes.findIndex((r) => r.id === routeId);
  if (replacing >= 0) console.log(`Заменяет маршрут ${routeId}, добавленный раньше.`);
  console.log(`Название: ${JSON.stringify(route.name)}. Описание пока на языке гида. Переведите их в src/data/guideRoutes.json.`);
  if (!dryRun) {
    if (replacing >= 0) guideRoutes[replacing] = route;
    else guideRoutes.push(route);
    saveRoutes();
    console.log(`Записано в ${ROUTES_JSON}. Проверьте git diff и запустите npm test.`);
  } else {
    console.log('Пробный запуск: файлы не изменены.');
  }
} else {
  const atlasRoute = atlas.find((r) => r.id === routeId) ?? guideRoutes.find((r) => r.id === routeId);
  const currentLine = atlasRoute?.polyline ?? geometries[routeId]?.polyline ?? [];
  const entry = buildGuideTrackEntry(points, profile, { checkId, guideName, guideOrg, walkedOn });
  const near = currentLine.length > 1 ? shareNear(entry.polyline, currentLine) : null;
  const oldKm = atlasRoute?.distanceKm ?? geometries[routeId]?.distanceKm;
  console.log(`Маршрут:  ${routeId}`);
  summary(entry);
  console.log(`Длина:    ${entry.distanceKm} км${oldKm ? ` (было ${oldKm} км)` : ''}, ~${entry.estimatedHours} ч`);
  console.log(`Высоты:   ${entry.minElevationM}–${entry.maxElevationM} м (${profileSource})`);
  if (near !== null) {
    console.log(`Совпадение со старой линией: ${Math.round(near * 100)}% точек трека в 150 м от неё`);
    if (near < 0.5) console.warn('Внимание: трек сильно расходится со старой линией. Убедитесь, что гид прошёл именно этот маршрут.');
  }
  if (hiddenSource.includes(`'${routeId}'`)) {
    console.log(`Маршрут ${routeId} был скрыт после аудита (src/data/hiddenRoutes.ts); с треком гида он снова появится в приложении.`);
  }
  if (tracks[routeId]) console.log(`Заменяет трек гида ${tracks[routeId].guideName} от ${tracks[routeId].walkedOn}.`);
  if (!dryRun) {
    tracks[routeId] = entry;
    saveTracks();
    console.log(`Записано в ${TRACKS_JSON}. Проверьте git diff и запустите npm test.`);
  } else {
    console.log('Пробный запуск: файлы не изменены.');
  }
}
