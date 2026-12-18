// Run by the "Guide tracks" workflow (.github/workflows/guide-tracks.yml). Fetches the approved
// guide checks that carry a track and the approved new routes from the worker
// (GET /api/guide-tracks with GUIDE_TRACKS_TOKEN) and opens one pull request for each that is
// not in the app yet, made by scripts/apply-guide-track.mjs. A closed pull request is never
// reopened: closing it is how the moderator turns a track down.
// Needs git, the gh CLI (GH_TOKEN) and Node 22.18+ (it imports a .ts file).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGpx } from '../cloudflare/routeChecks.js';

const API = process.env.GUIDE_TRACKS_URL ?? 'https://alatoo-guard-api.hatakasichess.workers.dev/api/guide-tracks';
const TOKEN = process.env.GUIDE_TRACKS_TOKEN ?? '';
const BASE = process.env.BASE_BRANCH ?? 'main';
const DRY = process.argv.includes('--dry-run');

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
const notice = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::notice::${msg}` : msg);

if (!TOKEN) {
  notice('GUIDE_TRACKS_TOKEN is not set: nothing to do. See docs/CONTRIBUTING_ROUTES.md.');
  process.exit(0);
}

const res = await fetch(API, { headers: { Authorization: `Bearer ${TOKEN}` }, signal: AbortSignal.timeout(30000) });
if (res.status === 404) {
  notice('The worker has no GUIDE_TRACKS_TOKEN yet (deploy the worker after adding the secret).');
  process.exit(0);
}
if (!res.ok) throw new Error(`guide-tracks feed answered ${res.status}`);
const feed = await res.json();

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const appliedChecks = new Set(Object.values(readJson('src/data/guideTracks.json')).map((t) => t.checkId).filter(Boolean));
const appliedRoutes = new Set(readJson('src/data/guideRoutes.json').map((r) => r.id));

const items = [
  ...(feed.checks ?? [])
    .filter((c) => !appliedChecks.has(c.id))
    .map((c) => ({
      id: c.id,
      kind: 'check',
      title: `Трек гида: ${c.routeName || c.routeId} (${c.guideName}, ${c.walkedOn})`,
      gpx: buildGpx(`${c.routeName || c.routeId} — ${c.guideName}, ${c.walkedOn}`, c.track, {
        id: c.id,
        route: c.routeId,
        guide: c.guideName,
        org: c.guideOrg,
        walkedOn: c.walkedOn,
        verdict: c.verdict
      }),
      routeId: c.routeId
    })),
  ...(feed.proposals ?? [])
    .filter((p) => !appliedRoutes.has(`guide-${p.id.slice(0, 8)}`))
    .map((p) => ({
      id: p.id,
      kind: 'proposal',
      title: `Новый маршрут от гида: ${p.routeName} (${p.guideName}, ${p.walkedOn})`,
      gpx: buildGpx(`${p.routeName} — ${p.guideName}, ${p.walkedOn}`, p.track, {
        kind: 'proposal',
        id: p.id,
        name: p.routeName,
        lang: p.lang,
        difficulty: p.difficulty,
        description: p.description,
        guide: p.guideName,
        org: p.guideOrg,
        walkedOn: p.walkedOn
      }),
      routeId: `guide-${p.id.slice(0, 8)}`,
      lang: p.lang
    }))
];

console.log(`Approved with a track: ${feed.checks?.length ?? 0} checks, ${feed.proposals?.length ?? 0} new routes; not in the app yet: ${items.length}.`);

/**
 * The new line (green, with its start) and, for a check, the old one (grey), as GeoJSON. GitHub
 * draws a ```geojson block in the pull request as a map but ignores the colours, so the body shows
 * each line on its own map; the geojson.io link shows both, in colour.
 */
function lineMap(item) {
  const r5 = (line) => line.map(([lon, lat]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]);
  const line = (name, coords, stroke, width) => ({
    type: 'Feature',
    properties: { name, stroke, 'stroke-width': width, 'stroke-opacity': 0.9 },
    geometry: { type: 'LineString', coordinates: r5(coords) }
  });
  const features = [];
  let fresh = null;
  if (item.kind === 'check') {
    const atlas =
      readJson('src/data/atlasRoutes.json').find((r) => r.id === item.routeId) ??
      readJson('src/data/guideRoutes.json').find((r) => r.id === item.routeId);
    const old = atlas?.polyline ?? readJson('src/data/trailGeometries.json')[item.routeId]?.polyline;
    if (old?.length > 1) features.push(line('Было в приложении', old, '#888888', 3));
    fresh = readJson('src/data/guideTracks.json')[item.routeId]?.polyline;
  } else {
    fresh = readJson('src/data/guideRoutes.json').find((x) => x.id === item.routeId)?.polyline;
  }
  if (!(fresh?.length > 1)) return null;
  features.push(line('Трек гида', fresh, '#10b981', 4));
  features.push({
    type: 'Feature',
    properties: { name: 'Старт', 'marker-color': '#10b981', 'marker-symbol': 's' },
    geometry: { type: 'Point', coordinates: r5([fresh[0]])[0] }
  });
  return { type: 'FeatureCollection', features };
}

const geojsonBlock = (features) => ['```geojson', JSON.stringify({ type: 'FeatureCollection', features }), '```'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GitHub holds the pull request's own CI run "waiting for approval", because the workflow bot has
 * never contributed to the repository. Approve that run, so the checks show on the pull request;
 * if GitHub refuses, run CI on the branch by hand instead.
 */
async function startCi(branch) {
  for (let i = 0; i < 12; i++) {
    await sleep(5000);
    const runs = JSON.parse(
      run('gh', ['run', 'list', '--branch', branch, '--event', 'pull_request', '--workflow', 'ci.yml', '--json', 'databaseId,status,conclusion'])
    );
    if (runs.length === 0) continue;
    const pending = runs.find((r) => r.conclusion === 'action_required');
    if (!pending) return `CI started on the pull request (run ${runs[0].databaseId}).`;
    const approved = spawnSync('gh', ['api', '-X', 'POST', `repos/{owner}/{repo}/actions/runs/${pending.databaseId}/approve`], { encoding: 'utf8' });
    if (approved.status === 0) return `approved the pull request's CI run ${pending.databaseId}.`;
    console.log(`Could not approve run ${pending.databaseId}: ${(approved.stderr || approved.stdout).trim()}`);
    break;
  }
  spawnSync('gh', ['workflow', 'run', 'ci.yml', '--ref', branch], { encoding: 'utf8' });
  return 'started CI on the branch by hand.';
}

const dir = mkdtempSync(join(tmpdir(), 'guide-tracks-'));
let opened = 0;
for (const item of items) {
  const branch = `guide-track/${item.id}`;
  const existing = JSON.parse(run('gh', ['pr', 'list', '--state', 'all', '--head', branch, '--json', 'number,state']));
  if (existing.length > 0) {
    console.log(`${item.id}: PR #${existing[0].number} already ${existing[0].state.toLowerCase()}, skipping.`);
    continue;
  }
  run('git', ['checkout', '-q', '-B', branch, `origin/${BASE}`]);
  const gpxPath = join(dir, `${item.id}.gpx`);
  writeFileSync(gpxPath, item.gpx);
  const applied = spawnSync(process.execPath, ['scripts/apply-guide-track.mjs', gpxPath], { encoding: 'utf8' });
  const output = `${applied.stdout ?? ''}${applied.stderr ?? ''}`.trim();
  if (applied.status !== 0) {
    console.log(`${item.id}: the script refused the track:\n${output}`);
    run('git', ['checkout', '-q', '-f', BASE]);
    continue;
  }
  const tests = spawnSync('npx', ['vitest', 'run', 'src/data/guideTracks.test.ts'], { encoding: 'utf8', shell: process.platform === 'win32' });
  if (tests.status !== 0) {
    console.log(`${item.id}: the data tests fail with this track, no PR:\n${tests.stdout}${tests.stderr}`);
    run('git', ['checkout', '-q', '-f', BASE]);
    continue;
  }
  const map = lineMap(item);
  const link = map ? `https://geojson.io/#data=data:application/json,${encodeURIComponent(JSON.stringify(map))}` : null;
  const body = [
    item.kind === 'check'
      ? 'Гид прошёл маршрут с записью трека, проверку одобрили в боте. Этот PR заменяет примерную линию маршрута треком гида.'
      : 'Гид предложил новый маршрут, его одобрили в боте. Этот PR добавляет маршрут с треком гида как линией.',
    '',
    '```',
    output,
    '```',
    '',
    ...(map
      ? [
          item.kind === 'check' ? 'Трек гида (станет линией маршрута):' : 'Линия маршрута (трек гида):',
          '',
          ...geojsonBlock(map.features.filter((f) => f.properties.name !== 'Было в приложении')),
          ...(map.features.some((f) => f.properties.name === 'Было в приложении')
            ? ['', 'Сейчас в приложении:', '', ...geojsonBlock(map.features.filter((f) => f.properties.name === 'Было в приложении'))]
            : []),
          '',
          item.kind === 'check'
            ? `[Обе линии на одной карте, в цвете: зелёная — трек гида, серая — сейчас в приложении](${link})`
            : `[Открыть на большой карте](${link})`
        ]
      : []),
    '',
    'Перед слиянием:',
    '- [ ] линия идёт по тропе, а не через реку или обрыв; старт не у кого-то дома',
    ...(item.kind === 'proposal'
      ? [
          '- [ ] название и описание переведены на все три языка в `src/data/guideRoutes.json` (английское название сейчас транслитерация)',
          '- [ ] это не дубль существующего маршрута (см. предупреждения выше)'
        ]
      : ['- [ ] если трек сильно расходится со старой линией, гид прошёл именно этот маршрут']),
    '',
    'Закрыть PR без слияния — значит отказаться от этого трека: бот больше не будет его предлагать.'
  ].join('\n');

  if (DRY) {
    console.log(`--- would open: ${item.title}\n${body}\n`);
    run('git', ['checkout', '-q', '-f', BASE]);
    continue;
  }
  run('git', ['add', 'src/data/guideTracks.json', 'src/data/guideRoutes.json']);
  run('git', [
    '-c', 'user.name=github-actions[bot]',
    '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
    'commit', '-q', '-m', item.title
  ]);
  run('git', ['push', '-q', '-f', 'origin', branch]);
  const url = run('gh', ['pr', 'create', '--base', BASE, '--head', branch, '--title', item.title, '--body', body]);
  console.log(`${item.id}: opened ${url}`);
  console.log(`${item.id}: ${await startCi(branch)}`);
  opened++;
  run('git', ['checkout', '-q', '-f', BASE]);
}
console.log(`Opened ${opened} pull request(s).`);
