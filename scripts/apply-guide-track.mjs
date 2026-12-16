// Puts a guide's GPS track into a route: the app then shows the guide's line instead of the
// approximate one, labelled "Guide's track" with the guide's name and date.
//
//   node scripts/apply-guide-track.mjs <track.gpx> [--dry-run]
//   node scripts/apply-guide-track.mjs <track.gpx> --route <id> --guide "Name" [--org "Org"] --date YYYY-MM-DD
//   node scripts/apply-guide-track.mjs --remove <route-id>
//
// The GPX the bot sends with a guide check already carries the route, guide and date;
// flags override them (needed for a GPX from elsewhere). Publish only tracks from a check you
// approved, after talking to the guide. Elevations come from the Open-Meteo DEM (one request
// of 16 points); without network the GPX's own elevations are used if nearly all points have one.
// Writes src/data/guideTracks.json; review `git diff`, run the tests, then commit.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import {
  PROFILE_POINTS,
  buildGuideTrackEntry,
  cleanTrack,
  gpxProfile,
  lineLengthKm,
  parseGpx,
  sampleAlong,
  shareNear
} from '../src/utils/guideTrackImport.ts';

const TRACKS_JSON = 'src/data/guideTracks.json';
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

const tracks = JSON.parse(readFileSync(TRACKS_JSON, 'utf8'));
const save = () => {
  const sorted = Object.fromEntries(Object.keys(tracks).sort().map((k) => [k, tracks[k]]));
  writeFileSync(TRACKS_JSON, `${JSON.stringify(sorted, null, 2)}\n`);
};

const removeId = flag('remove');
if (removeId) {
  if (!tracks[removeId]) fail(`у маршрута ${removeId} нет трека гида`);
  delete tracks[removeId];
  if (!dryRun) save();
  console.log(`Трек гида убран с маршрута ${removeId}${dryRun ? ' (пробный запуск, файл не изменён)' : ''}.`);
  process.exit(0);
}

const VALUE_FLAGS = new Set(['--route', '--guide', '--org', '--date', '--check', '--remove']);
const file = args.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(args[i - 1]));
if (!file) fail('укажите GPX-файл: node scripts/apply-guide-track.mjs <track.gpx>');
const { points: raw, meta } = parseGpx(readFileSync(file, 'utf8'));

// The bot names the file <route-id>-<YYYY-MM-DD>.gpx
const fromName = basename(file).match(/^(.+)-(\d{4}-\d{2}-\d{2})\.gpx$/i);
const routeId = flag('route') ?? meta.route ?? fromName?.[1];
const guideName = flag('guide') ?? meta.guide;
const guideOrg = flag('org') ?? meta.org;
const walkedOn = flag('date') ?? meta.walkedOn ?? fromName?.[2];
const checkId = flag('check') ?? meta.id;
if (!routeId) fail('не знаю, какой это маршрут: добавьте --route <id>');
if (!guideName) fail('не знаю имя гида: добавьте --guide "Имя"');
if (!walkedOn || !/^\d{4}-\d{2}-\d{2}$/.test(walkedOn)) fail('нужна дата похода: --date YYYY-MM-DD');

// The route's current line: an atlas route, or a flagship route's geometry.
const atlas = JSON.parse(readFileSync('src/data/atlasRoutes.json', 'utf8'));
const geometries = JSON.parse(readFileSync('src/data/trailGeometries.json', 'utf8'));
const flagshipIds = [...readFileSync('src/data/routes.ts', 'utf8').matchAll(/^\s{4}id: '([^']+)'/gm)].map((m) => m[1]);
const atlasRoute = atlas.find((r) => r.id === routeId);
if (!atlasRoute && !flagshipIds.includes(routeId)) fail(`маршрута ${routeId} нет в приложении`);
const currentLine = atlasRoute?.polyline ?? geometries[routeId]?.polyline ?? [];
if (readFileSync('src/data/hiddenRoutes.ts', 'utf8').includes(`'${routeId}'`)) {
  console.warn(`Внимание: маршрут ${routeId} скрыт (src/data/hiddenRoutes.ts). Трек сохранится, но маршрут останется скрытым, пока его не уберут из списка.`);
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

const entry = buildGuideTrackEntry(points, profile, { checkId, guideName, guideOrg, walkedOn });
const near = currentLine.length > 1 ? shareNear(entry.polyline, currentLine) : null;
const oldKm = atlasRoute?.distanceKm ?? geometries[routeId]?.distanceKm;

console.log(`Маршрут:  ${routeId}`);
console.log(`Гид:      ${guideName}${guideOrg ? ` (${guideOrg})` : ''}, ${walkedOn}${checkId ? `, проверка ${checkId}` : ''}`);
console.log(`Точек:    ${raw.length} в GPX → ${points.length} после очистки → ${entry.polyline.length} в маршруте`);
console.log(`Длина:    ${entry.distanceKm} км${oldKm ? ` (было ${oldKm} км)` : ''}, ~${entry.estimatedHours} ч`);
console.log(`Высоты:   ${entry.minElevationM}–${entry.maxElevationM} м (${profileSource})`);
if (near !== null) {
  console.log(`Совпадение со старой линией: ${Math.round(near * 100)}% точек трека в 150 м от неё`);
  if (near < 0.5) console.warn('Внимание: трек сильно расходится со старой линией. Убедитесь, что гид прошёл именно этот маршрут.');
}
if (tracks[routeId]) console.log(`Заменяет трек гида ${tracks[routeId].guideName} от ${tracks[routeId].walkedOn}.`);

if (dryRun) {
  console.log('Пробный запуск: файл не изменён.');
} else {
  tracks[routeId] = entry;
  save();
  console.log(`Записано в ${TRACKS_JSON}. Проверьте git diff и запустите npm test.`);
}
