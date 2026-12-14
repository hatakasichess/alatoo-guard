// Checks that the links people follow still open: the README, the docs, the privacy policy and
// the fixed links in the app (Telegram bot and channel, Instagram, APK download).
// Run: node scripts/check-links.mjs   (exits with 1 when a link is broken)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf-8');

function walk(dir, exts, out = []) {
  for (const name of readdirSync(new URL(dir, ROOT))) {
    const rel = join(dir, name).replace(/\\/g, '/');
    if (statSync(new URL(rel, ROOT)).isDirectory()) walk(rel, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(rel);
  }
  return out;
}

const files = ['README.md', 'public/privacy.html', ...walk('docs', ['.md']), ...walk('src', ['.tsx'])];
const links = new Map();
for (const file of files) {
  const text = read(file);
  for (const m of text.matchAll(/https:\/\/[^\s"'`)<>\]]+/g)) {
    const url = m[0].replace(/[.,;:]+$/, '');
    // Templates, local and example addresses, and API endpoints are not pages to open.
    if (/\$\{|localhost|example\.|workers\.dev|api\.|tile|\{[a-z]\}/i.test(url)) continue;
    if (!links.has(url)) links.set(url, file);
  }
}

// These sites often answer robots with "too many requests" or a login wall; that is not a broken link.
const SOFT_FAIL_HOSTS = ['instagram.com', 'www.instagram.com'];

async function check(url) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(20_000),
        headers: { 'User-Agent': 'Mozilla/5.0 (link check; AlaToo Guard)' }
      });
      // t.me answers 200 even for a name that does not exist; then its title is "Telegram: Contact @name".
      if (res.status < 400 && new URL(url).hostname === 't.me') {
        const title = (await res.text()).match(/og:title" content="([^"]*)"/)?.[1] ?? '';
        if (/^Telegram: Contact @/.test(title)) return { ok: false, status: 'no such Telegram account' };
        return { ok: true, status: res.status };
      }
      await res.body?.cancel();
      if (res.status < 400) return { ok: true, status: res.status };
      if (attempt === 2) return { ok: false, status: res.status };
    } catch (err) {
      if (attempt === 2) return { ok: false, status: err instanceof Error ? err.name : 'error' };
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return { ok: false, status: 'unknown' };
}

let broken = 0;
for (const [url, file] of links) {
  const { ok, status } = await check(url);
  const soft = !ok && SOFT_FAIL_HOSTS.includes(new URL(url).hostname);
  if (ok) console.log(`ok    ${status}  ${url}`);
  else if (soft) console.log(`::warning file=${file}::${url} answered ${status} (often blocks robots, check by hand)`);
  else {
    console.log(`::error file=${file}::${url} answered ${status}`);
    broken++;
  }
}
console.log(`\n${links.size} links checked, ${broken} broken.`);
process.exit(broken > 0 ? 1 : 0);
