import { expect, test, type Page } from '@playwright/test';
import { grantGps, openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

// A summer morning, so no turn-back-before-dark banner takes the place of the notice.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-07-10T03:00:00Z'));
});

const nav = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const pointsLogged = (page: Page) => page.getByText('Точек в следе').locator('span');

/** What Android does to the app in the background: the app is gone some minutes, nothing is written. */
async function closedFor(page: Page, minutes: number) {
  await page.evaluate(async (shiftMs) => {
    const key = 'alatoo_guard_tracking';
    const state = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...state, startedAt: state.startedAt - shiftMs }));
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('alatoo-guard-db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('breadcrumbs', 'readwrite');
      const store = tx.objectStore('breadcrumbs');
      store.openCursor().onsuccess = (e) => {
        const cursor = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (!cursor) return;
        cursor.update({ ...cursor.value, timestamp: cursor.value.timestamp - shiftMs });
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, minutes * 60_000);
}

test('a track being recorded goes on after the app is closed, and the break is shown', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await page.getByRole('button', { name: 'Писать трек' }).click();
  await expect(pointsLogged(page)).toHaveText('1');

  await closedFor(page, 7);
  await page.reload();

  // Recording goes on by itself, on any tab, in the same track
  const notice = page.getByRole('alert').filter({ hasText: 'Запись трека продолжена' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/С \d\d:\d\d до \d\d:\d\d приложение было закрыто/);
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByRole('button', { name: 'Стоп трек' })).toBeVisible();
  await expect(pointsLogged(page)).toHaveText('2');

  // A quick reload goes on without a notice
  await page.reload();
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByRole('button', { name: 'Стоп трек' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Запись трека продолжена' })).toHaveCount(0);

  // Stopped means stopped: the next start does not record
  await page.getByRole('button', { name: 'Стоп трек' }).click();
  await page.reload();
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByRole('button', { name: 'Писать трек' })).toBeVisible();
});

test('a track left from a hike long ago is not resumed', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await page.getByRole('button', { name: 'Писать трек' }).click();
  await expect(pointsLogged(page)).toHaveText('1');

  await closedFor(page, 13 * 60);
  await page.reload();
  await nav(page).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByRole('button', { name: 'Писать трек' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Запись трека продолжена' })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('alatoo_guard_tracking'))).toBeNull();
});
