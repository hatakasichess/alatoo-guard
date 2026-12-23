import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { grantGps, openApp, openRoute } from './helpers';

test.use({ serviceWorkers: 'block' });

async function violations(page: Page, include?: string) {
  let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (include) axe = axe.include(include);
  const result = await axe.analyze();
  return result.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n').slice(1, 2).join(' ')}`)
  }));
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });

test('routes tab has no accessibility violations', async ({ page }) => {
  await openApp(page);
  await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
  expect(await violations(page)).toEqual([]);

  await page.getByRole('button', { name: 'Фильтры' }).click();
  await openRoute(page);
  expect(await violations(page)).toEqual([]);
});

test('map tab has no accessibility violations', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByText(/Точек в следе/)).toBeVisible();
  expect(await violations(page)).toEqual([]);
});

test('timer tab, with the medical card open, has no accessibility violations', async ({ page }) => {
  await openApp(page);
  await nav(page).getByRole('button', { name: 'Таймер' }).click();
  await page.getByRole('region', { name: 'Медицинская карточка' }).getByRole('button', { name: 'Заполнить' }).click();
  expect(await violations(page)).toEqual([]);
});

test('guides tab has no accessibility violations', async ({ page }) => {
  await openApp(page);
  await nav(page).getByRole('button', { name: 'Памятка' }).click();
  await page.waitForTimeout(500);
  expect(await violations(page)).toEqual([]);
});

test('SOS screen has no accessibility violations', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  const sos = page.locator('header button[aria-label*="SOS"]');
  await sos.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(2300);
  await page.keyboard.up('Enter');
  await expect(page.getByRole('dialog', { name: /SOS/ })).toBeVisible();
  expect(await violations(page, '[role=dialog]')).toEqual([]);
});

test('first-run screens have no accessibility violations', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  const notice = page.getByRole('dialog').first();
  await expect(notice).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // The safety notice comes next, and only it lets people in.
  await notice.getByRole('button', { name: 'Дальше' }).click();
  const warning = page.getByRole('dialog', { name: 'Важное предупреждение о безопасности' });
  await expect(warning.getByRole('heading')).toBeFocused();
  expect(await violations(page, '[role=dialog]')).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('alatoo_guard_disclaimer_accepted_v1'))).toBeNull();
  await warning.getByRole('button', { name: 'Понимаю, продолжить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(nav(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the first screen says what the app does and lets a visitor pick the language', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  const intro = page.getByRole('dialog', { name: 'Сходите в горы и вернитесь' });
  await expect(intro.getByRole('heading', { level: 3 })).toHaveText(['Карта без связи', 'Таймер «Я вернулся»', 'Кнопка SOS']);
  await intro.getByRole('button', { name: 'ENG' }).click();
  await page.getByRole('dialog', { name: 'Go to the mountains and come back' }).getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('dialog', { name: 'Important Safety Disclaimer' })).toBeVisible();
});

test('the light theme is remembered, readable on every tab, and leaves the SOS screen dark', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await page.getByRole('button', { name: 'Светлая тема' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Фильтры' }).click();
  await openRoute(page);
  expect(await violations(page)).toEqual([]);
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByText(/Точек в следе/)).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await nav(page).getByRole('button', { name: 'Таймер' }).click();
  await page.getByRole('region', { name: 'Медицинская карточка' }).getByRole('button', { name: 'Заполнить' }).click();
  expect(await violations(page)).toEqual([]);
  await nav(page).getByRole('button', { name: 'Памятка' }).click();
  await expect(page.getByRole('group', { name: 'Вид приложения' }).getByRole('button', { name: 'Светлая тема' })).toHaveAttribute('aria-pressed', 'true');
  expect(await violations(page)).toEqual([]);

  await page.locator('header button[aria-label*="SOS"]').focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(2300);
  await page.keyboard.up('Enter');
  const sos = page.getByRole('dialog', { name: /SOS/ });
  await expect(sos).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await expect(sos).toHaveCSS('color', 'rgb(255, 255, 255)');
  expect(await violations(page, '[role=dialog]')).toEqual([]);
});

test('a static route page has no accessibility violations', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
  await page.goto('/route/ala-archa-aksai/');
  await expect(page.getByRole('img', { name: /Карта маршрута/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // It follows the theme chosen in the app.
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const dark = await background();
  await page.evaluate(() => localStorage.setItem('alatoo_guard_theme', 'light'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await background()).not.toBe(dark);
  expect(await violations(page)).toEqual([]);
});
