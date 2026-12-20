import { expect, test, type Page } from '@playwright/test';
import { ON_TRACK, grantGps, openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

/** Open-Meteo answer for 3 days; tomorrow has an afternoon thunderstorm. */
async function mockWeather(page: Page) {
  const days = ['2026-07-10', '2026-07-11', '2026-07-12'];
  const hourlyTimes = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: { temperature_2m: 9.2, wind_speed_10m: 14, weather_code: 2 },
        daily: {
          time: days,
          temperature_2m_min: [2.1, 3.4, 1.2],
          temperature_2m_max: [14.2, 15.8, 12.6],
          precipitation_probability_max: [10, 70, 20],
          sunrise: days.map((d) => `${d}T05:20`),
          sunset: days.map((d) => `${d}T20:35`),
          weather_code: [2, 95, 3],
          wind_speed_10m_max: [15, 28, 12]
        },
        hourly: {
          time: hourlyTimes,
          weather_code: hourlyTimes.map((t) => (t.startsWith('2026-07-11T14') ? 95 : 2)),
          cape: hourlyTimes.map(() => 0),
          precipitation_probability: hourlyTimes.map(() => 10)
        }
      }
    })
  );
}

test('plan for tomorrow shows the forecast and when to set off', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-10T03:00:00Z') }); // 09:00 in Bishkek
  await openApp(page, '/', () => mockWeather(page));
  const plan = page.locator('details').filter({ hasText: 'План на завтра' }).first();
  await plan.locator('summary').click();
  await expect(plan).toContainText('16° / 3°C');
  await expect(plan).toContainText('05:20 – 20:35');
  await expect(plan).toContainText('Выходите на рассвете (05:20), чтобы до грозы спуститься ниже гребней.');
  await expect(plan).toContainText('Ожидается гроза с 14:00');

  await plan.getByRole('tab', { name: 'Послезавтра' }).click();
  // 20:35 − 30 min − 4.5 h = 15:35 → 15:30
  await expect(plan).toContainText('Выходите не позже 15:30');
});

test('map shows the way back to the start of the route', async ({ page, context }) => {
  await grantGps(context, ON_TRACK);
  await openApp(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByText(/Назад к старту · к началу маршрута/)).toBeVisible();
  await expect(page.getByText('напрямик по склону опасно', { exact: false })).toBeVisible();
});

test.describe('iPhone in the Instagram browser', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0'
  });

  test('asks to open the site in a real browser, once', async ({ page }) => {
    await openApp(page);
    const hint = page.getByRole('note').filter({ hasText: 'Откройте в браузере' });
    await expect(hint).toBeVisible();
    await hint.getByRole('button').click();
    await expect(hint).toBeHidden();
    await page.reload();
    await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
    await expect(page.getByRole('note').filter({ hasText: 'Откройте в браузере' })).toHaveCount(0);
  });
});

test('a recorded track can be shared as a GPX file from the map', async ({ page, context }) => {
  await grantGps(context);
  await page.addInitScript(() => {
    const w = window as unknown as { __shared?: { name: string; type: string; text: string }[] };
    w.__shared = [];
    Object.defineProperty(navigator, 'canShare', { value: (d: { files?: File[] }) => Boolean(d.files?.length) });
    Object.defineProperty(navigator, 'share', {
      value: async (d: { files: File[] }) => {
        for (const f of d.files) w.__shared!.push({ name: f.name, type: f.type, text: await f.text() });
      }
    });
  });
  await openApp(page);
  // Two recorded points, as the app stores them while a track is being written.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('alatoo-guard-db');
        req.onsuccess = () => {
          const tx = req.result.transaction('breadcrumbs', 'readwrite');
          const store = tx.objectStore('breadcrumbs');
          const t0 = Date.UTC(2026, 11, 15, 4);
          store.add({ sessionId: 'e2e', timestamp: t0, lat: 42.556, lon: 74.5, alt: 2200, accuracy: 8 });
          store.add({ sessionId: 'e2e', timestamp: t0 + 600_000, lat: 42.55, lon: 74.505, alt: 2350, accuracy: 8 });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      })
  );
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Карта' }).click();
  await page.getByRole('button', { name: 'Поделиться треком' }).click();
  const shared = await page.waitForFunction(() => (window as unknown as { __shared: unknown[] }).__shared[0]);
  const file = (await shared.jsonValue()) as { name: string; type: string; text: string };
  expect(file.name).toBe('alatoo-ala-archa-aksai-2026-12-15.gpx');
  expect(file.type).toBe('application/gpx+xml');
  expect(file.text).toContain('<trkpt lat="42.556000" lon="74.500000">');
  expect(file.text).toContain('Ала-Арча — Водопад Ак-Сай');
});

test('readiness checks GPS, refreshes weather and opens the timer for this route', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page, '/', () => mockWeather(page));
  const list = page.locator('details').filter({ hasText: 'Готовность к походу' }).first();
  await list.locator('summary').click();
  await expect(list).toContainText('Погода · 0 мин назад');
  await list.getByText('Проверить', { exact: true }).click();
  await expect(list).toContainText('GPS определил позицию');
  const response = page.waitForResponse(r => r.url().includes('api.open-meteo.com'));
  await list.getByText('Обновить', { exact: true }).click();
  await response;
  await expect(list).toContainText('Таймер не установлен');
  await list.getByText('Таймер', { exact: true }).click();
  await expect(page.locator('#timer-route-select')).toHaveValue('ala-archa-aksai');
});

test('area estimate and partial downloads are available without a forecast', async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const original = window.fetch;
    let fail = true;
    window.fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://tiles.openfreemap.org/planet') {
        return Response.json({ tiles: [url + '/{z}/{x}/{y}.pbf'] });
      }
      if (/^https:\/\/(tiles\.openfreemap|tile\.opentopomap)\.org/.test(url)) {
        if (fail && url.includes('/fonts/')) {
          fail = false;
          return new Response(null, { status: 503 });
        }
        return new Response('tile');
      }
      return original(input, init);
    };
  });
  await page.getByRole('tab', { name: /Талас/ }).click();
  await expect(page.getByText(/Всего маршрутов: \d+ · около \d+ тайлов/)).toBeVisible();
  await page.getByRole('button', { name: 'Скачать все', exact: true }).click();
  await expect(page.getByText('Карта загружена не полностью.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true }).first()).toBeVisible();
  const list = page.locator('details').filter({ hasText: 'Готовность к походу' }).first();
  await list.locator('summary').click();
  await expect(list).toContainText(/Офлайн-карта · [1-9]\d?%/);
  await list.getByText('Продолжить').click();
  await expect(list).toContainText('Офлайн-карта · 100%');
  await page.getByRole('button', { name: 'Продолжить', exact: true }).first().click();
  await expect(page.getByText(/Все маршруты региона готовы оффлайн/)).toBeVisible();
});
