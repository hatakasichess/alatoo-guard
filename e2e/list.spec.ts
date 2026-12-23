import { expect, test } from '@playwright/test';
import { openApp, openRoute } from './helpers';

test.use({ serviceWorkers: 'block' });

test('several routes fit on a phone screen, and details open on tap, one route at a time', async ({ page }) => {
  let forecasts = 0;
  await openApp(page, '/', () =>
    page.route('https://api.open-meteo.com/**', (route) => {
      forecasts++;
      return route.abort();
    })
  );
  const rows = page.locator('.route-row');
  await expect(rows.nth(3)).toBeInViewport();
  await expect(page.getByText('тчк')).toHaveCount(0);
  expect(forecasts).toBe(0); // the forecast is asked for only when a route is open

  const card = await openRoute(page);
  await expect(card.getByRole('button', { name: 'Открыть на карте' })).toBeVisible();
  await expect.poll(() => forecasts).toBeGreaterThan(0);

  await rows.nth(1).click();
  await expect(page.locator('.route-row[aria-expanded="true"]')).toHaveCount(1);
  await expect(rows.nth(1)).toHaveAttribute('aria-expanded', 'true');
  await expect(rows.nth(1)).toBeInViewport();
});

test('filters are behind one button that shows how many are set', async ({ page }) => {
  await openApp(page);
  const button = page.getByRole('button', { name: /^Фильтры/ });
  await expect(page.getByRole('group', { name: 'Сложность' })).toHaveCount(0);
  await button.click();
  await page.getByRole('group', { name: 'Сложность' }).getByRole('button', { name: 'Лёгкий' }).click();
  await page.getByRole('group', { name: 'Тип похода' }).getByRole('button', { name: 'Водопады' }).click();
  await page.getByRole('button', { name: /^Показать маршруты: \d+$/ }).click();
  await expect(button).toHaveText('Фильтры2');
  for (const row of await page.locator('.route-row').all()) await expect(row).toContainText('Лёгкий');

  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(button).toHaveText('Фильтры');
});
