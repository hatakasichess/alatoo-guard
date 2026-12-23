// Background GPS on a real Android system (the emulator in .github/workflows/android-gps-check.yml):
// start "Record trail" in the debug APK, turn the screen off, move the emulator's GPS along a line
// and check the track keeps growing at the battery saver's pace through three phases, the screen
// staying off all along:
//   1. screen off;
//   2. Doze: unplugged and forced into deep idle, as a phone lying still in a backpack;
//   3. Google Play services killed and restarted (they update themselves now and then), which
//      also restarts the fused location the GPS plugin relies on.
// The walk leaves the chosen route once the screen is off, so the off-trail warning must reach the
// notification shade while it is off (@capacitor/local-notifications).
// Then the app itself is killed, as Android does to save memory or battery, and opened again a
// few minutes later: the same track must go on and the app must say how long it was not written.
//
//   node scripts/android-bg-gps-check.mjs path/to/app-debug.apk
//
// Build that APK with VITE_NO_STATS=1, or every run counts as a hike in the statistics; the check
// refuses to go on when the app sends them.
//
// Needs adb on PATH and one running emulator (rootable: a google_apis image). Exits 1 if the
// track stalls or the app is killed.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { _android } from '@playwright/test';

const PKG = 'kg.alatooguard.app';
const apk = process.argv[2];
const PHASE_MS = 180_000; // each phase lasts 3 minutes
const KILLED_MS = 150_000; // the app stays dead longer than the 2 min break worth a notice (trackResume.ts)
const ECO_TRACK_MS = 30_000; // App.tsx: a track point every 30 s in battery saver

// logcat and dumpsys print more than the default 1 MB
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const appPid = () => {
  try {
    return adb('shell', 'pidof', PKG);
  } catch {
    return '';
  }
};
const deviceNow = () => Number(adb('shell', 'date', '+%s%3N'));

// A fresh emulator updates Google Play services a minute after boot and restarts them; Android
// then kills every app using them (the GPS plugin uses fused location). Let that pass first.
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 150_000);
adb('root');
adb('wait-for-device');
console.log(`Waiting ${SETTLE_MS / 1000} s for Google Play services to settle`);
await sleep(SETTLE_MS);

if (apk) adb('install', '-r', '-g', apk);
for (const perm of [
  'ACCESS_FINE_LOCATION',
  'ACCESS_COARSE_LOCATION',
  'POST_NOTIFICATIONS'
]) {
  adb('shell', 'pm', 'grant', PKG, `android.permission.${perm}`);
}

// About 33 m every 2 s (more than the 25 m saver filter): back and forth at the Ala-Archa trailhead,
// where the chosen route starts, then north, away from the route, once the screen is off.
let lat = 42.5617;
const lon = 74.48316;
let leaving = false;
let step = 0;
const walk = setInterval(() => {
  step++;
  lat += leaving || step % 2 ? 0.0003 : -0.0003;
  try {
    adb('emu', 'geo', 'fix', String(lon), lat.toFixed(6));
  } catch (e) {
    console.warn('geo fix failed:', e.message);
  }
}, 2000);

adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
adb('shell', 'wm', 'dismiss-keyguard');
adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);

const [device] = await _android.devices();
const webview = await device.webView({ pkg: PKG }, { timeout: 90_000 });
const page = await webview.page();
await page.evaluate(() => {
  localStorage.setItem('alatoo_guard_disclaimer_accepted_v1', '1');
  localStorage.setItem('alatoo_battery_hint_dismissed_v1', '1');
  localStorage.setItem('alatoo_guard_lang', 'ru');
});
// The app counts itself as soon as it opens: an APK built without VITE_NO_STATS=1 would add this
// phone and its "hike" to the real statistics.
let statsSent = false;
page.on('request', (r) => {
  if (r.url().includes('/api/ping')) statsSent = true;
});
await page.evaluate(() => localStorage.removeItem('alatoo_guard_ping_day'));
await page.reload();
await sleep(5_000);
if (statsSent) {
  console.error('FAILED: this APK sends usage statistics; build it with VITE_NO_STATS=1');
  process.exit(1);
}

const tab = (name) => page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name });
await tab('Карта').click();
// The phone's Back button returns to the previous tab (MainActivity.java), it does not close the app.
adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
await page.locator('nav button[aria-current="page"]').filter({ hasText: 'Маршруты' }).waitFor({ timeout: 15_000 });
await tab('Карта').click();
// The saver's text in the Android app names both paces (src/i18n/translations.ts ecoDescNative).
await page.getByText('GPS не чаще раза в 10 с').waitFor({ timeout: 30_000 });
await page.getByRole('button', { name: 'Писать трек' }).click();
await sleep(20_000);

const readTrack = (p = page) =>
  p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('alatoo-guard-db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('breadcrumbs', 'readonly').objectStore('breadcrumbs').getAll();
          req.onsuccess = () => resolve(req.result.map((b) => ({ t: b.timestamp, lat: b.lat, s: b.sessionId })));
          req.onerror = () => reject(req.error);
        };
      })
  );

const hasOffTrailNotice = () =>
  adb('shell', 'dumpsys', 'notification', '--noredact')
    .split('NotificationRecord(')
    .some((n) => n.includes(`pkg=${PKG}`) && n.includes('Вы сошли с тропы'));
const before = await readTrack();
const noticeOnTrail = hasOffTrailNotice();
const pidBefore = appPid();
const shell = (...args) => adb('shell', ...args);
const phases = [];
const phase = async (name, start) => {
  const from = deviceNow();
  const notes = (await start?.()) ?? {};
  await sleep(PHASE_MS);
  phases.push({ name, from, to: deviceNow(), ...notes });
};

shell('input', 'keyevent', 'KEYCODE_SLEEP');
await phase('screen off', async () => {
  await sleep(5_000);
  leaving = true;
  return {
    screenOff: /mWakefulness=Asleep|Display Power: state=OFF/.test(shell('dumpsys', 'power')),
    foregroundService: /isForeground=true/.test(shell('dumpsys', 'activity', 'services', PKG))
  };
});
// Still asleep: the walk has been more than 100 m off the route for a while by now.
const offTrailNotice = hasOffTrailNotice();
await phase('Doze', async () => {
  shell('dumpsys', 'battery', 'unplug');
  shell('dumpsys', 'deviceidle', 'force-idle');
  return { deepIdle: shell('dumpsys', 'deviceidle', 'get', 'deep') };
});
shell('dumpsys', 'deviceidle', 'unforce');
shell('dumpsys', 'battery', 'reset');
await phase('Play services restarted', async () => {
  const killed = [];
  for (const proc of ['com.google.android.gms.persistent', 'com.google.android.gms']) {
    let pid = '';
    try {
      pid = shell('pidof', proc);
    } catch {
      continue;
    }
    shell('kill', '-9', ...pid.split(/\s+/));
    killed.push(proc);
  }
  return { killed: killed.join(', ') || 'none found' };
});

shell('input', 'keyevent', 'KEYCODE_WAKEUP');
shell('wm', 'dismiss-keyguard');
await sleep(5_000);

const pidAfter = appPid();
if (pidAfter !== pidBefore) {
  const why = adb('logcat', '-d')
    .split('\n')
    .filter((l) => l.includes(PKG) && /Killing|has died|FATAL|ANR/.test(l))
    .join('\n');
  const msg = `the app process was killed while the screen was off (pid ${pidBefore} -> ${pidAfter || 'none'})`;
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `**Failed:** ${msg}\n\n\`\`\`\n${why}\n\`\`\`\n`);
  console.error(`FAILED: ${msg}\n${why}`);
  process.exit(1);
}

const after = (await readTrack()).sort((a, b) => a.t - b.t);
const failures = [];
const report = { pointsBeforeScreenOff: before.length, offTrailNotice, phases: [] };
for (const ph of phases) {
  const pts = after.filter((p) => p.t > ph.from && p.t <= ph.to);
  const gaps = pts.slice(1).map((p, i) => p.t - pts[i].t);
  const row = {
    ...ph,
    points: pts.length,
    expectedAbout: Math.floor(PHASE_MS / ECO_TRACK_MS),
    smallestGapS: gaps.length ? Math.round(Math.min(...gaps) / 1000) : null,
    largestGapS: gaps.length ? Math.round(Math.max(...gaps) / 1000) : null,
    movedNorthM: pts.length > 1 ? Math.round((pts.at(-1).lat - pts[0].lat) * 111_000) : 0
  };
  delete row.from;
  delete row.to;
  report.phases.push(row);
  if (pts.length < 4) failures.push(`${ph.name}: only ${pts.length} track points in 3 minutes`);
  if (gaps.length && Math.min(...gaps) < ECO_TRACK_MS - 2_000) failures.push(`${ph.name}: points closer than the battery saver allows`);
  if (gaps.length && Math.max(...gaps) > 75_000) failures.push(`${ph.name}: a gap of ${row.largestGapS} s in the track`);
  if (row.movedNorthM < 300) failures.push(`${ph.name}: the track did not follow the movement`);
}
const first = phases[0];
if (!first.screenOff) failures.push('the screen did not turn off');
if (noticeOnTrail) failures.push('an off-trail notification while still on the trail');
if (!offTrailNotice) failures.push('no off-trail notification while the screen was off');
if (!first.foregroundService) failures.push('no foreground location service while the screen was off');

// Killed by the system mid-recording, opened again by the hiker.
const trackId = await page.evaluate(() => JSON.parse(localStorage.getItem('alatoo_guard_tracking') ?? 'null')?.sessionId);
shell('kill', '-9', pidAfter);
const killedAt = deviceNow();
await sleep(KILLED_MS);
shell('am', 'start', '-n', `${PKG}/.MainActivity`);
const relaunchedAt = deviceNow();
let page2 = null;
for (let i = 0; i < 60 && !page2; i++) {
  const pid = appPid();
  const view = pid && (await device.webViews()).find((v) => v.pkg() === PKG && String(v.pid()) === pid);
  if (view) page2 = await view.page();
  else await sleep(1_000);
}
const restart = { trackIdKept: false, pointsAfterReopen: 0, notice: '', foregroundService: false };
if (!page2) {
  failures.push('the app did not open again after it was killed');
} else {
  await sleep(60_000);
  restart.trackIdKept =
    (await page2.evaluate(() => JSON.parse(localStorage.getItem('alatoo_guard_tracking') ?? 'null')?.sessionId)) === trackId;
  const track = await readTrack(page2);
  restart.pointsWhileKilled = track.filter((p) => p.t > killedAt && p.t <= relaunchedAt).length;
  restart.pointsAfterReopen = track.filter((p) => p.t > relaunchedAt && p.s === trackId).length;
  const notice = page2.getByRole('alert').filter({ hasText: 'Запись трека продолжена' });
  restart.notice = (await notice.count()) ? (await notice.innerText()).replace(/\s+/g, ' ') : '';
  restart.foregroundService = /isForeground=true/.test(shell('dumpsys', 'activity', 'services', PKG));
  if (!trackId || !restart.trackIdKept) failures.push('after the app was killed the track was not resumed');
  if (restart.pointsAfterReopen < 1) failures.push('no track points after the app was opened again');
  if (!restart.notice) failures.push('no notice about the break in the track');
  if (!restart.foregroundService) failures.push('no foreground location service after the app was opened again');
}
report.killedAndReopened = restart;
clearInterval(walk);
console.log(JSON.stringify(report, null, 2));

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Background GPS, screen off: 3 phases of ${PHASE_MS / 60_000} min, then the app killed and reopened\n\n\`\`\`json\n${JSON.stringify(report, null, 2)}\n\`\`\`\n\n` +
      (failures.length ? `**Failed:** ${failures.join('; ')}\n` : 'Passed.\n')
  );
}
await device.close();
if (failures.length) {
  console.error('FAILED:', failures.join('; '));
  process.exit(1);
}
console.log('Background GPS check passed');
