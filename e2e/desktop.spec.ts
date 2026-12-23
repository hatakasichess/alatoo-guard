import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openApp } from './helpers';

test.use({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

test('on a computer the list stands beside a map of all its routes', async ({ page }) => {
  await openApp(page);
  const map = page.getByRole('region', { name: 'Карта маршрутов из списка' });
  await expect(map.locator('canvas')).toBeVisible();
  const mapBox = (await map.boundingBox())!;
  const listBox = (await page.locator('.route-row').first().boundingBox())!;
  expect(mapBox.x).toBeGreaterThan(listBox.x + listBox.width);
  expect(mapBox.width).toBeGreaterThan(700);

  // Pointing at a route names it on the map
  await page.locator('.route-row').nth(1).hover();
  await expect(map.getByText('Ала-Арча — Хижина Рацека (3369 м)')).toBeVisible();

  // The menu moves from the bottom of the screen into the header
  const menu = (await page.getByRole('navigation', { name: 'Primary' }).boundingBox())!;
  expect(menu.y).toBeLessThan(5);

  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});

test('a phone does not load the map with the list', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 });
  const scripts: string[] = [];
  page.on('request', (r) => scripts.push(r.url()));
  await openApp(page);
  await expect(page.locator('.route-row').first()).toBeVisible();
  await page.waitForTimeout(1500);
  expect(scripts.filter((u) => /maplibre/.test(u))).toEqual([]);
  await expect(page.locator('canvas')).toHaveCount(0);
});
