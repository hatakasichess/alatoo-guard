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

test('first-run safety notice has no accessibility violations', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  const notice = page.getByRole('dialog').first();
  await expect(notice).toBeVisible();
  expect(await violations(page)).toEqual([]);

  // Then three short cards: offline map, the timer, SOS. Focus moves to each card's heading.
  await notice.getByRole('button').first().click();
  for (const [title, step] of [
    ['Скачайте карту заранее', '1 из 3'],
    ['Таймер «Я вернулся»', '2 из 3'],
    ['SOS — удерживайте 2 секунды', '3 из 3']
  ]) {
    const card = page.getByRole('dialog', { name: title });
    await expect(card).toContainText(step);
    await expect(card.getByRole('heading', { name: title })).toBeFocused();
    expect(await violations(page, '[role=dialog]')).toEqual([]);
    await card.getByRole('button', { name: step === '3 из 3' ? 'Начать' : 'Дальше' }).click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('alatoo_guard_disclaimer_accepted_v1'))).toBe('1');
});

test('the intro can be skipped after the safety notice', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort('internetdisconnected'));
  await page.goto('/');
  await page.getByRole('dialog').first().getByRole('button').first().click();
  await page.getByRole('button', { name: 'Пропустить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a static route page has no accessibility violations', async ({ page }) => {
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
  await page.goto('/route/ala-archa-aksai/');
  await expect(page.getByRole('img', { name: /Карта маршрута/ })).toBeVisible();
  expect(await violations(page)).toEqual([]);
});
