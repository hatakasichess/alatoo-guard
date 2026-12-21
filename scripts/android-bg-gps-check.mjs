// Background GPS on a real Android system (the emulator in .github/workflows/android-gps-check.yml):
// start "Record trail" in the debug APK, turn the screen off, move the emulator's GPS along a line
// and check that the track kept growing while the screen was off, at the battery saver's pace.
//
//   node scripts/android-bg-gps-check.mjs path/to/app-debug.apk
//
// Needs adb on PATH and one running emulator or device. Exits 1 if the track stalls.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { _android } from '@playwright/test';

const PKG = 'kg.alatooguard.app';
const apk = process.argv[2];
const OFF_MS = 180_000; // screen off for 3 minutes
const ECO_TRACK_MS = 30_000; // App.tsx: a track point every 30 s in battery saver

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8' }).trim();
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
console.log(`Waiting ${SETTLE_MS / 1000} s for Google Play services to settle`);
await sleep(SETTLE_MS);

if (apk) adb('install', '-r', '-g', apk);
for (const perm of [
  'ACCESS_FINE_LOCATION',
  'ACCESS_COARSE_LOCATION',
  'ACCESS_BACKGROUND_LOCATION',
  'POST_NOTIFICATIONS'
]) {
  adb('shell', 'pm', 'grant', PKG, `android.permission.${perm}`);
}

// Walk north from the Ala-Archa trailhead, about 33 m every 2 s (more than the 25 m saver filter).
let lat = 42.5642;
const lon = 74.4832;
const walk = setInterval(() => {
  lat += 0.0003;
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
await page.reload();

await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Карта' }).click();
// The saver's text in the Android app names both paces (src/i18n/translations.ts ecoDescNative).
await page.getByText('GPS не чаще раза в 10 с').waitFor({ timeout: 30_000 });
await page.getByRole('button', { name: 'Писать трек' }).click();
await sleep(20_000);

const readTrack = () =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('alatoo-guard-db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('breadcrumbs', 'readonly').objectStore('breadcrumbs').getAll();
          req.onsuccess = () => resolve(req.result.map((b) => ({ t: b.timestamp, lat: b.lat })));
          req.onerror = () => reject(req.error);
        };
      })
  );

const before = await readTrack();
const pidBefore = appPid();
const offAt = deviceNow();
adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP');
await sleep(5_000);
const screenOff = /mWakefulness=Asleep|Display Power: state=OFF/.test(adb('shell', 'dumpsys', 'power'));
const foreground = /isForeground=true/.test(adb('shell', 'dumpsys', 'activity', 'services', PKG));
await sleep(OFF_MS - 5_000);
const onAt = deviceNow();
adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP');
adb('shell', 'wm', 'dismiss-keyguard');
await sleep(5_000);
clearInterval(walk);

const pidAfter = appPid();
if (pidAfter !== pidBefore) {
  const why = adb('logcat', '-d')
    .split('\n')
    .filter((l) => l.includes(PKG) && /Killing|has died|FATAL|ANR/.test(l))
    .join('\n');
  console.error(`FAILED: the app process was killed while the screen was off (pid ${pidBefore} -> ${pidAfter || 'none'})\n${why}`);
  process.exit(1);
}
const after = await readTrack();
const dark = after.filter((p) => p.t > offAt && p.t <= onAt).sort((a, b) => a.t - b.t);
const gaps = dark.slice(1).map((p, i) => p.t - dark[i].t);
const result = {
  pointsBeforeScreenOff: before.length,
  pointsWhileScreenOff: dark.length,
  expectedAbout: Math.floor(OFF_MS / ECO_TRACK_MS),
  smallestGapS: gaps.length ? Math.round(Math.min(...gaps) / 1000) : null,
  largestGapS: gaps.length ? Math.round(Math.max(...gaps) / 1000) : null,
  movedNorthM: dark.length > 1 ? Math.round((dark.at(-1).lat - dark[0].lat) * 111_000) : 0,
  screenOff,
  foregroundService: foreground
};
console.log(JSON.stringify(result, null, 2));

const failures = [];
if (!screenOff) failures.push('the screen did not turn off');
if (!foreground) failures.push('no foreground location service while the screen was off');
if (dark.length < 4) failures.push(`only ${dark.length} track points in 3 minutes with the screen off`);
if (gaps.length && Math.min(...gaps) < ECO_TRACK_MS - 2_000) failures.push('track points closer than the battery saver allows');
if (gaps.length && Math.max(...gaps) > 75_000) failures.push('a gap of more than 75 s in the track');
if (result.movedNorthM < 300) failures.push('the track did not follow the movement');

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Background GPS, screen off for ${OFF_MS / 60_000} min\n\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\`\n\n` +
      (failures.length ? `**Failed:** ${failures.join('; ')}\n` : 'Passed.\n')
  );
}
await device.close();
if (failures.length) {
  console.error('FAILED:', failures.join('; '));
  process.exit(1);
}
console.log('Background GPS check passed');
