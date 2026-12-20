import { expect, test, type Page } from '@playwright/test';
import { openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

const TOKEN = 'e2e0rescue0token1';

const session = {
  id: 'sess-e2e',
  token: TOKEN,
  routeId: 'ala-archa-aksai',
  hikerName: 'Айбек Тестов',
  contactName: 'Друг',
  clothingDesc: 'Красная куртка',
  photoDataUrl: null,
  status: 'alarm',
  deadlineAt: Date.now() - 60 * 60 * 1000,
  createdAt: Date.now() - 6 * 60 * 60 * 1000,
  lastLat: 42.556,
  lastLon: 74.5,
  lastAlt: 2500,
  lastUpdatedAt: Date.now() - 30 * 60 * 1000,
  telegramLinked: true
};

/** Answers /api/rescue/* with whatever `reply()` says at the moment of each request. */
async function openRescue(page: Page, reply: () => 'found' | 'missing' | 'down') {
  await openApp(page, `/#/rescue/${TOKEN}`, async () => {
    await page.route('**/api/rescue/**', (route) => {
      const r = reply();
      if (r === 'down') return route.abort('internetdisconnected');
      if (r === 'missing') {
        return route.fulfill({ status: 404, json: { ok: false, error: 'Not found or expired' } });
      }
      return route.fulfill({ json: { ok: true, session } });
    });
  });
}

test('rescue page: a closed or wrong link explains it and offers 112', async ({ page }) => {
  await openRescue(page, () => 'missing');
  await expect(page.getByText('Карточка тревоги не найдена')).toBeVisible();
  await expect(page.getByText('скопирована не полностью')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Позвонить 112' })).toHaveAttribute('href', 'tel:112');
});

test('rescue page: no connection is not shown as "not found"', async ({ page }) => {
  await openRescue(page, () => 'down');
  await expect(page.getByText('Нет связи с сервером.')).toBeVisible();
  await expect(page.getByText('Карточка тревоги не найдена')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Позвонить 112' })).toBeVisible();
});

test('rescue page: an alert on screen stays when the connection drops', async ({ page }) => {
  await page.clock.install();
  let state: 'found' | 'down' = 'found';
  await openRescue(page, () => state);
  await expect(page.getByText('Айбек Тестов')).toBeVisible();

  state = 'down';
  await page.clock.fastForward(16_000);
  await expect(page.getByText('показаны последние полученные данные')).toBeVisible();
  await expect(page.getByText('Айбек Тестов')).toBeVisible();
  await expect(page.getByText('Карточка тревоги не найдена')).toHaveCount(0);

  state = 'found';
  await page.clock.fastForward(16_000);
  await expect(page.getByText('показаны последние полученные данные')).toBeHidden();
});

test('rescue page: with no GPS from the phone it shows the route start, labelled as such', async ({ page }) => {
  await openApp(page, `/#/rescue/${TOKEN}`, async () => {
    await page.route('**/api/rescue/**', (route) =>
      route.fulfill({ json: { ok: true, session: { ...session, groupSize: 7, lastLat: null, lastLon: null, lastAlt: null } } })
    );
  });
  await expect(page.getByText('Человек в группе: 7')).toBeVisible();
  await expect(page.getByText('Телефон не передал координаты GPS. Начало маршрута:')).toBeVisible();
  await expect(page.getByText('Последние координаты')).toHaveCount(0);
});

test('rescue page: invites contact to plan their own hike ONLY when checked_in or cancelled', async ({ page }) => {
  for (const status of ['checked_in', 'cancelled'] as const) {
    const token = `${TOKEN}-${status}`;
    await openApp(page, `/#/rescue/${token}`, async () => {
      await page.route(`**/api/rescue/${token}`, (route) =>
        route.fulfill({ json: { ok: true, session: { ...session, token, status } } })
      );
    });
    await expect(page.getByText('Спланируйте свой поход')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Открыть AlaToo Guard' })).toHaveAttribute(
      'href',
      /\/\?ref=contact$/
    );
  }

  for (const status of ['overdue', 'active'] as const) {
    const token = `${TOKEN}-${status}`;
    await openApp(page, `/#/rescue/${token}`, async () => {
      await page.route(`**/api/rescue/${token}`, (route) =>
        route.fulfill({
          json: {
            ok: true,
            session: {
              ...session,
              token,
              status,
              deadlineAt: status === 'active' ? Date.now() + 3600_000 : Date.now() - 3600_000
            }
          }
        })
      );
    });
    await expect(page.getByText('Айбек Тестов')).toBeVisible();
    await expect(page.getByText('Спланируйте свой поход')).toHaveCount(0);
    await expect(page.locator('a[href*="ref=contact"]')).toHaveCount(0);
  }
});
