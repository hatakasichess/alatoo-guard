import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

test('the app starts with no network once it has been opened', async ({ page, context }) => {
  await openApp(page);
  await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.active) throw new Error('no active service worker');
  });
  // Wait until the service worker controls the page, so the reload below is served from it
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
});

test('with the app installed, links to route pages still open the pages, not the app', async ({ page }) => {
  await openApp(page);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  for (const [path, lang] of [
    ['/ky/route/ala-archa-aksai/', 'ky'],
    ['/route/ala-archa-aksai/', 'ru'],
    ['/en/route/ala-archa-aksai/', 'en'],
    ['/ky/routes/', 'ky']
  ] as const) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('h1')).toBeVisible();
  }
});

test.describe('static route pages', () => {
  test.use({ serviceWorkers: 'block' });

  test('Kyrgyz page links to its Russian twin and opens the app in Kyrgyz', async ({ page }) => {
    await page.route((url) => url.hostname !== 'localhost', (route) => route.abort());
    const res = await page.goto('/ky/route/ala-archa-aksai/');
    expect(res?.status()).toBe(200);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ky');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://alatoo-guard.pages.dev/og/ky/ala-archa-aksai.png'
    );
    await expect(page.getByRole('link', { name: 'Русский' })).toHaveAttribute('href', '/route/ala-archa-aksai/');

    const img = await page.request.get('/og/ky/ala-archa-aksai.png');
    expect(img.headers()['content-type']).toContain('image/png');

    await page.evaluate(() => localStorage.setItem('alatoo_guard_disclaimer_accepted_v1', '1'));
    await page.getByRole('link', { name: 'Маршрутту картадан ачуу' }).click();
    await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Маршруттар' })).toBeVisible();
  });
});

test('the atlas, kept out of the first load, still opens by link with its map styled', async ({ page }) => {
  // Before the app's script runs, the page already shows 112
  const html = await (await page.request.get('/')).text();
  expect(html).toContain('href="tel:112"');

  await openApp(page, '/#/route/kegeti-waterfall-easy');
  // The route arrives with the atlas, after the first screen; the map waits for it
  await expect(page.locator('select:has(option[value="kegeti-waterfall-easy"])').first()).toHaveValue('kegeti-waterfall-easy');
  const zoom = page.locator('.maplibregl-ctrl-group').first();
  await expect(zoom).toBeVisible();
  // The app's dark controls win over MapLibre's own styles, now loaded with the map
  await expect(zoom).toHaveCSS('background-color', 'rgba(16, 21, 28, 0.9)');
});
