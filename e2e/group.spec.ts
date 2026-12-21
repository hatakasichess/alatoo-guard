import { expect, test } from '@playwright/test';
import { openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

test('organizer shares a limited group view and a participant shares the watch link', async ({ page }) => {
  let token = '';
  let rescueToken = '';
  let size = 0;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ url }: { url: string }) => sessionStorage.setItem('shared', url)
    });
  });
  await openApp(page, '/', async () => {
    await page.route('**/api/config', r => r.fulfill({ json: {
      ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot'
    } }));
    await page.route('**/api/sessions', r => {
      const body = r.request().postDataJSON();
      token = body.groupToken;
      rescueToken = body.rescueToken;
      size = body.groupSize;
      return r.fulfill({ json: { ok: true, telegramLinked: false } });
    });
  });
  await page.getByRole('navigation').getByRole('button', { name: 'Таймер' }).click();
  const input = page.getByLabel('Человек в группе');
  await expect(input).toHaveValue('1');
  await input.fill('7');
  await page.locator('#timer-hiker-input').fill('Айбек Тестов');
  await page.locator('#timer-contact-input').fill('Друг');
  await page.locator('#timer-clothing-input').fill('Красная куртка');
  await page.getByRole('button', { name: 'Вышел в горы — запустить таймер' }).click();
  await page.getByRole('button', { name: 'Пригласить группу' }).click();
  expect(size).toBe(7);
  const shared = () => page.evaluate(() => sessionStorage.getItem('shared'));
  const invite = await shared();
  expect(token).toMatch(/^[0-9a-f]{16}$/);
  expect(token).not.toBe(rescueToken);
  expect(invite).toContain(`/?ref=group&lang=ru#/group/${token}`);
  expect(invite).not.toContain(rescueToken);

  let rescueRequests = 0;
  await page.route('**/api/rescue/**', r => {
    rescueRequests++;
    return r.abort();
  });
  await page.route(`**/api/group/${token}`, r => r.fulfill({ json: { ok: true, session: {
    routeId: 'ala-archa-aksai', organizer: 'Айбек', deadlineAt: Date.now() + 3600000, status: 'active',
    photoDataUrl: 'private', clothingDesc: 'Красная куртка', lastLat: 42.556
  } } }));
  await page.goto(invite!);
  await expect(page.getByText('Айбек', { exact: true })).toBeVisible();
  await expect(page.getByText('Активен', { exact: true })).toBeVisible();
  await expect(page.getByText(/UTC\+6/)).toBeVisible();
  await expect(page.getByText(/Тестов|Красная куртка|42\.556/)).toHaveCount(0);
  await expect(page.locator('main img')).toHaveCount(0);
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const url = String(input);
      if (url === 'https://tiles.openfreemap.org/planet') {
        return Response.json({ tiles: [url + '/{z}/{x}/{y}.pbf'] });
      }
      if (/^https:\/\/(tiles\.openfreemap|tile\.opentopomap)\.org/.test(url)) return new Response('tile');
      return original(input, init);
    };
  });
  await page.getByRole('button', { name: 'Скачать оффлайн' }).click();
  await expect(page.getByRole('button', { name: 'Готово оффлайн' })).toBeDisabled();
  await page.getByRole('button', { name: 'Пусть мои близкие тоже получат тревогу' }).click();
  expect(await shared()).toBe(`https://t.me/AlaTooGuardBot?start=watch_${token}_ru&ref=group`);
  expect(rescueRequests).toBe(0);
  await page.getByRole('link', { name: /Водопад Ак-Сай/ }).click();
  await expect(page).toHaveURL(/#\/route\/ala-archa-aksai$/);
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
});
