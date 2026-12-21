// What a first visit downloads before the first screen, after `npm run build`: the files index.html
// loads at once (its script, the module preloads and the stylesheet), measured gzipped as they
// travel. Fails if they outgrow the budget, so the first screen does not get slower unnoticed on a
// phone with 3G in the mountains. The atlas, the map and the other tabs load after the first screen.
//
//   node scripts/check-first-load.mjs [dist]
import { readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// Gzipped KB. The build of December 2026 has 218 KB of script and 12 KB of styles.
const BUDGET = { js: 240, css: 15 };

const dist = process.argv[2] ?? 'dist';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(js|css))"/g)].map((m) => ({ path: m[1], kind: m[2] }));
const kb = (n) => Math.round(n / 102.4) / 10;
const rows = files.map((f) => ({ ...f, gz: kb(gzipSync(readFileSync(join(dist, f.path)), { level: 9 }).length) }));
const total = (kind) => Math.round(rows.filter((r) => r.kind === kind).reduce((a, r) => a + r.gz, 0) * 10) / 10;
const failures = [];
for (const kind of ['js', 'css']) {
  if (total(kind) > BUDGET[kind]) failures.push(`${kind} ${total(kind)} KB > ${BUDGET[kind]} KB`);
}
if (!html.includes('id="boot-shell"') || !html.includes('href="tel:112"')) failures.push('the loading screen with 112 is gone from index.html');
if (/atlas-routes|atlas-tracks|maplibre/.test(rows.map((r) => r.path).join(' '))) failures.push('the atlas or the map is in the first load again');

const lines = [
  ...rows.map((r) => `${String(r.gz).padStart(7)} KB  ${r.path}`),
  `first load: script ${total('js')} KB (budget ${BUDGET.js}), styles ${total('css')} KB (budget ${BUDGET.css}), gzipped`
];
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### First load\n\n\`\`\`\n${lines.join('\n')}\n\`\`\`\n${failures.length ? `**Over budget:** ${failures.join('; ')}\n` : ''}`);
}
if (failures.length) {
  console.error('FAILED:', failures.join('; '));
  process.exit(1);
}
