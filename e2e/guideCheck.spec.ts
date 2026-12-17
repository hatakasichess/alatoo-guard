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

test('a guide suggests a new route with the recorded track', async ({ page }) => {
  const PROPOSAL_ID = 'ab12cd34-0000-4000-8000-000000000001';
  let approved = false;
  let sent: Record<string, unknown> | null = null;
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/route-proposals`, async (r) => {
      sent = r.request().postDataJSON();
      return r.fulfill({ json: { ok: true, id: PROPOSAL_ID, status: 'pending' } });
    });
    await page.route(`${api}/api/submission-status`, (r) =>
      r.fulfill({ json: { ok: true, statuses: { [PROPOSAL_ID]: { kind: 'proposal', status: approved ? 'approved' : 'pending', decidedAt: approved ? 1 : null } } } })
    );
  });

  // Without a recorded track the route cannot be drawn, so it cannot be sent.
  await page.getByRole('button', { name: 'Я гид — предложить новый маршрут' }).click();
  let dialog = page.getByRole('dialog', { name: 'Новый маршрут от гида' });
  await expect(dialog.getByText('Записанного трека нет', { exact: false })).toBeVisible();
  await dialog.getByLabel('Название маршрута').fill('Ущелье Тест-Суу — водопад');
  await dialog.getByRole('button', { name: 'Средний' }).click();
  await dialog.getByLabel('Ваше имя').fill('Айгуль');
  await dialog.getByLabel(/Телефон или Telegram/).fill('@aigul_guide');
  await dialog.getByLabel(/записанный трек будут показаны/).check();
  await expect(dialog.getByRole('button', { name: 'Отправить маршрут' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Закрыть' }).click();

  // A track recorded on the Map tab (25 points).
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('alatoo-guard-db');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('breadcrumbs', 'readwrite');
          const store = tx.objectStore('breadcrumbs');
          for (let i = 0; i < 25; i++) {
            store.add({ sessionId: 's1', timestamp: 1_700_000_000_000 + i * 30_000, lat: 42.5 + i * 0.0005, lon: 74.5 + i * 0.001, alt: 2000 + i * 10, accuracy: 8 });
          }
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      })
  );

  await page.getByRole('button', { name: 'Я гид — предложить новый маршрут' }).click();
  dialog = page.getByRole('dialog', { name: 'Новый маршрут от гида' });
  await expect(dialog.getByText('Будет отправлен записанный трек: 25 точек', { exact: false })).toBeVisible();
  await dialog.getByLabel('Название маршрута').fill('Ущелье Тест-Суу — водопад');
  await dialog.getByRole('button', { name: 'Средний' }).click();
  await dialog.getByLabel('Ваше имя').fill('Айгуль');
  await dialog.getByLabel(/Телефон или Telegram/).fill('@aigul_guide');
  await dialog.getByLabel('Описание').fill('Тропа вдоль реки');
  await dialog.getByLabel(/записанный трек будут показаны/).check();
  await dialog.getByRole('button', { name: 'Отправить маршрут' }).click();
  await expect(dialog.getByText('Маршрут отправлен модератору', { exact: false })).toBeVisible();
  expect(sent).toMatchObject({
    routeName: 'Ущелье Тест-Суу — водопад',
    lang: 'ru',
    difficulty: 'moderate',
    description: 'Тропа вдоль реки',
    guideName: 'Айгуль',
    guideContact: '@aigul_guide',
    consent: true
  });
  expect((sent as unknown as { track: unknown[] }).track).toHaveLength(25);

  // The guide sees it under "My submissions", and later what became of it.
  await dialog.getByRole('button', { name: 'Закрыть' }).first().click();
  const mine = page.getByRole('region', { name: 'Мои заявки' });
  await expect(mine.getByText('Ущелье Тест-Суу — водопад')).toBeVisible();
  await expect(mine.getByText('На проверке у модератора')).toBeVisible();
  approved = true;
  await mine.getByRole('button', { name: 'Обновить' }).click();
  await expect(mine.getByText('Принят. Появится в приложении', { exact: false })).toBeVisible();
});
