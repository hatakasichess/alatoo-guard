// Google Play phone screenshots (1080x1920) from the real app, see docs/play/listing.md.
// Run `npm run build` and `npx vite preview --port 4173` first (another port: set PREVIEW_URL), then for each language:
//   node scripts/play-screenshots.mjs docs/play/screenshots/ru ru
// Map tiles come from OpenFreeMap (a few dozen tiles per run); everything else is mocked.
// The weather is an illustrative July forecast: the real one depends on the day of the run.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, lang] = process.argv.slice(2);
if (!out || !['ru', 'ky', 'en'].includes(lang)) throw new Error('usage: node scripts/play-screenshots.mjs <dir> <ru|ky|en>');
mkdirSync(out, { recursive: true });
const API = 'https://alatoo-guard-api.hatakasichess.workers.dev';
const BASE = process.env.PREVIEW_URL ?? 'http://localhost:4173/';
const T = (k) => ({ ru: { map: 'Карта', timer: 'Таймер', start: 'Вышел в горы — запустить таймер' }, ky: { map: 'Карта', timer: 'Таймер' }, en: { map: 'Map', timer: 'Timer' } })[lang][k];
const NOW = new Date('2027-07-12T08:30:00+06:00');
const b = await chromium.launch({ channel: 'chrome' });
const ctx = await b.newContext({
  viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  permissions: ['geolocation'], geolocation: { latitude: 42.5565, longitude: 74.4896, accuracy: 8 },
  timezoneId: 'Asia/Bishkek', serviceWorkers: 'block'
});
await ctx.addInitScript((l) => {
  localStorage.setItem('alatoo_guard_disclaimer_accepted_v1', '1');
  localStorage.setItem('alatoo_guard_lang', l);
}, lang);
const page = await ctx.newPage();
await page.clock.setFixedTime(NOW);
const json = (o) => ({ contentType: 'application/json', body: JSON.stringify(o) });
await page.route((u) => !['localhost', '127.0.0.1', 'tiles.openfreemap.org'].includes(u.hostname), (r) => r.abort());
await page.route(`${API}/api/config`, (r) => r.fulfill(json({ ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot', emailAlerts: false })));
await page.route(`${API}/api/sessions`, (r) => r.fulfill(json({ ok: true, telegramLinked: true })));
await page.route(`${API}/api/sessions/*/hiker-link`, (r) => r.fulfill(json({ ok: true, code: '0123456789abcdef01234567' })));
await page.route(`${API}/api/rescue/*`, (r) => r.fulfill(json({ ok: true, session: { telegramLinked: true, watchers: 2, hikerLinked: true, status: 'active', deadlineAt: 0 } })));
await page.route(`${API}/api/reports*`, (r) => r.fulfill(json({ ok: true, reports: [] })));
// Illustrative July weather (the real forecast in December would show -18 °C)
const days = ['2027-07-12', '2027-07-13', '2027-07-14'];
const hours = []; for (const d of days) for (let h = 0; h < 24; h++) hours.push(`${d}T${String(h).padStart(2, '0')}:00`);
await page.route('https://api.open-meteo.com/**', (r) => r.fulfill(json({
  current: { temperature_2m: 11.4, wind_speed_10m: 9.6, weather_code: 1 },
  daily: { time: days, temperature_2m_max: [14.2, 13.1, 12.5], temperature_2m_min: [3.8, 4.4, 2.9], precipitation_probability_max: [10, 25, 40],
    sunrise: days.map((d) => `${d}T05:31`), sunset: days.map((d) => `${d}T20:36`), weather_code: [1, 2, 3], wind_speed_10m_max: [14, 18, 22] },
  hourly: { time: hours, weather_code: hours.map(() => 1), cape: hours.map(() => 40), precipitation_probability: hours.map(() => 5) }
})));
const navBtn = (name) => page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name, exact: true });
const shot = async (n) => { await page.waitForTimeout(700); await page.screenshot({ path: `${out}/${n}.png` }); };

await page.goto(BASE);
await page.waitForTimeout(1500);
const card = page.locator('article').first();
await card.getByRole('button').first().click();
await page.waitForTimeout(1500);
const scrollToText = async (re, offset) => {
  const el = page.getByText(re).first();
  await el.evaluate((e, off) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - off), offset);
};
// 2. Route details: stats, elevation profile, weather
await card.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 70));
await shot('2-route');
// 3. Further down: weather, turn-back time, day plan
await scrollToText(/°C/, 260);
await shot('3-weather');
// 1. Map with the route
await navBtn(T('map')).click();
await page.waitForTimeout(6000);
await page.getByRole('button', { name: lang === 'en' ? 'Fit Route' : lang === 'ky' ? 'Маршрут' : 'Весь маршрут', exact: true }).first().click().catch(() => {});
await page.waitForTimeout(2500);
await shot('1-map');
// 4. Timer running, contacts connected
await navBtn(T('timer')).click();
await page.locator('#timer-route-select').selectOption('ala-archa-aksai');
await page.locator('#timer-hiker-input').fill(lang === 'en' ? 'Aibek' : 'Айбек');
await page.locator('#timer-contact-input').fill(lang === 'en' ? 'Gulnara (sister)' : lang === 'ky' ? 'Гүлнара (эжеси)' : 'Гульнара (сестра)');
await page.locator('#timer-channel-input').fill('@gulnara_kg');
await page.locator('#timer-deadline-input').fill('2027-07-12T18:00');
await page.locator('#timer-clothing-input').fill(lang === 'en' ? 'Red jacket, blue backpack' : lang === 'ky' ? 'Кызыл куртка, көк рюкзак' : 'Красная куртка, синий рюкзак');
await page.locator('form button[type=submit]').click();
await page.waitForTimeout(17000); // one poll: contacts connected
await page.evaluate(() => window.scrollTo(0, 0));
await shot('4-timer');
// 5. SOS, in a fresh page without the fixed clock (the GPS fix carries the real time)
await ctx.close();
const ctx2 = await b.newContext({
  viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  permissions: ['geolocation'], geolocation: { latitude: 42.5565, longitude: 74.4896, accuracy: 8 },
  timezoneId: 'Asia/Bishkek', serviceWorkers: 'block'
});
await ctx2.addInitScript((l) => {
  localStorage.setItem('alatoo_guard_disclaimer_accepted_v1', '1');
  localStorage.setItem('alatoo_guard_lang', l);
}, lang);
const page2 = await ctx2.newPage();
await page2.route((u) => !['localhost', '127.0.0.1'].includes(u.hostname), (r) => r.abort());
await page2.goto(BASE);
await page2.waitForTimeout(2500);
const sos = page2.getByRole('button', { name: /SOS/ }).first();
await sos.hover();
await page2.mouse.down();
await page2.waitForTimeout(2400);
await page2.mouse.up();
await page2.waitForTimeout(3000);
await page2.screenshot({ path: `${out}/5-sos.png` });
await b.close();
