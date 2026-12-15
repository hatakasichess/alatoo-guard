import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

const api = 'https://alatoo-guard-api.hatakasichess.workers.dev';

test('a guide sends a route check, and an approved check marks the route as checked', async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/route-checks`, async (r) => {
      if (r.request().method() === 'POST') {
        sent = r.request().postDataJSON();
        return r.fulfill({ json: { ok: true, id: 'c2', status: 'pending' } });
      }
      return r.fulfill({
        json: {
          ok: true,
          checks: [
            {
              id: 'c1',
              routeId: 'ala-archa-aksai',
              guideName: 'Бакыт Асанов',
              guideOrg: 'Альпклуб',
              walkedOn: '2026-12-10',
              verdict: 'matches',
              note: 'Тропа чистая'
            }
          ]
        }
      });
    });
  });

  const card = page.locator('article', { hasText: 'Ала-Арча — Водопад Ак-Сай' }).first();
  await expect(card.getByText('Проверен гидом', { exact: true })).toBeVisible();
  await expect(card.getByText('Гид Бакыт Асанов (Альпклуб) прошёл маршрут 10.12.2026')).toBeVisible();
  await expect(card.getByText('На местности никто не проверял', { exact: false })).toHaveCount(0);

  await card.getByRole('button', { name: 'Я гид — проверить маршрут' }).click();
  const dialog = page.getByRole('dialog', { name: 'Проверка маршрута гидом' });
  await dialog.getByLabel('Ваше имя').fill('Айгуль');
  await dialog.getByLabel(/Телефон или Telegram/).fill('@aigul_guide');
  await dialog.getByRole('button', { name: 'Отличается от тропы' }).click();
  await dialog.getByLabel('Что важно знать').fill('Мост снесло, брод выше по течению');
  const send = dialog.getByRole('button', { name: 'Отправить на проверку' });
  await expect(send).toBeDisabled();
  await dialog.getByLabel(/моё имя и организация будут показаны/).check();
  await send.click();
  await expect(dialog.getByText('Спасибо! Проверка отправлена модератору.', { exact: false })).toBeVisible();
  expect(sent).toMatchObject({
    routeId: 'ala-archa-aksai',
    guideName: 'Айгуль',
    guideContact: '@aigul_guide',
    verdict: 'differs',
    note: 'Мост снесло, брод выше по течению',
    consent: true
  });
});
