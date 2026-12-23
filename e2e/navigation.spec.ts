import { expect, test, type Page } from '@playwright/test';
import { openApp, startTimer } from './helpers';

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name });
const openTab = (page: Page) => page.locator('nav button[aria-current="page"]');

test('Back returns to the previous tab with the search, the open route and the half-filled form in place', async ({ page }) => {
  await openApp(page);
  await page.getByPlaceholder(/Поиск/).fill('алакуль');
  const row = page.locator('.route-row').first();
  await expect(row).toContainText('Ала-Куль');
  await row.click();

  await tab(page, 'Таймер').click();
  await page.locator('#timer-hiker-input').fill('Тест');
  await page.locator('#timer-clothing-input').fill('Красная куртка');
  await tab(page, 'Памятка').click();
  await expect(page).toHaveTitle(/Памятка/);

  await page.goBack();
  await expect(openTab(page)).toHaveText('Таймер');
  await expect(page.locator('#timer-hiker-input')).toHaveValue('Тест');
  await expect(page.locator('#timer-clothing-input')).toHaveValue('Красная куртка');

  await page.goBack();
  await expect(openTab(page)).toHaveText('Маршруты');
  await expect(page.getByPlaceholder(/Поиск/)).toHaveValue('алакуль');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
});

test('a route link opens the map, and Back from another tab returns to it', async ({ page }) => {
  await openApp(page, '/#/route/ala-archa-aksai');
  await expect(openTab(page)).toHaveText('Карта');
  await tab(page, 'Маршруты').click();
  await page.goBack();
  await expect(openTab(page)).toHaveText('Карта');
  expect(new URL(page.url()).hash).toBe('#/route/ala-archa-aksai');
});

test('the rescue page opens over a tab, and Back closes it', async ({ page }) => {
  await openApp(page);
  await startTimer(page);
  await page.evaluate(() => {
    window.location.hash = '#/rescue/no-such-token';
  });
  await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0);
  await page.goBack();
  await expect(openTab(page)).toHaveText('Таймер');
  await expect(page.getByText('Таймер безопасности активен')).toBeVisible();
});

test('the SOS button stays on the screen when the phone uses very large text', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openApp(page);
  const sos = page.locator('header').getByRole('button', { name: /SOS/ });
  for (const lang of ['Русский', 'Кыргызча']) {
    await page.locator('header').getByRole('button', { name: lang === 'Русский' ? 'РУС' : 'КЫР' }).click();
    for (const size of ['100%', '150%', '200%']) {
      await page.evaluate((s) => {
        document.documentElement.style.fontSize = s;
      }, size);
      const box = (await sos.boundingBox())!;
      expect(box.x, `${lang} ${size}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${lang} ${size}`).toBeLessThanOrEqual(360);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${lang} ${size}`).toBeLessThanOrEqual(360);
    }
  }
});

test('on a phone the map tab shows the map and the record button together', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await openApp(page);
  await tab(page, 'Карта').click();
  const record = (await page.getByRole('button', { name: 'Писать трек' }).boundingBox())!;
  const nav = (await page.getByRole('navigation', { name: 'Primary' }).boundingBox())!;
  const map = (await page.locator('.maplibregl-map').boundingBox())!;
  expect(record.y + record.height).toBeLessThanOrEqual(nav.y);
  expect(map.height).toBeGreaterThan(839 / 2);
  await expect(page.getByRole('button', { name: 'Приблизить' })).toBeVisible();
});

test('the first Tab stop skips to the content without touching the address', async ({ page }) => {
  await openApp(page, '/#/route/ala-archa-aksai');
  await expect(openTab(page)).toHaveText('Карта');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Перейти к содержимому' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  expect(new URL(page.url()).hash).toBe('#/route/ala-archa-aksai');
});

test('the running timer fits a narrow phone, long rescue link included', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openApp(page);
  await startTimer(page);
  await expect(page.locator('pre')).toContainText('#/rescue/');
  // Fonts differ from phone to phone: the wider letters stand in for a wider font.
  await page.addStyleTag({ content: 'body { letter-spacing: 0.06em }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
