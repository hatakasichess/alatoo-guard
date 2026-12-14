import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { grantGps, openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

/** Real touch input through Chrome DevTools, like a finger on a phone. */
async function touch(page: Page): Promise<CDPSession> {
  return page.context().newCDPSession(page);
}

async function swipe(cdp: CDPSession, from: { x: number; y: number }, dx: number, dy: number) {
  let { x, y } = from;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 0; i < 10; i++) {
    x += dx / 10;
    y += dy / 10;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function holdSosWithFinger(page: Page, cdp: CDPSession) {
  // The SOS screen opens under the finger, right where "Exit SOS" is: lifting the finger must not close it.
  const box = (await page.locator('header button[aria-label*="SOS"]').boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  await page.waitForTimeout(2600);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(500);
  const sos = page.getByRole('dialog', { name: /SOS/ });
  await expect(sos).toBeVisible();

  // A new tap on Exit still closes it.
  const exit = (await sos.getByRole('button', { name: 'Выйти из SOS' }).boundingBox())!;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: exit.x + 10, y: exit.y + 10 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(sos).toBeHidden();
}

test('holding SOS with a finger keeps the SOS screen open, at the top and after scrolling', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
  const cdp = await touch(page);

  await holdSosWithFinger(page, cdp);

  await swipe(cdp, { x: 200, y: 650 }, 0, -400);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await holdSosWithFinger(page, cdp);
});

test('swiping the region chips sideways does not move them up or down', async ({ page }) => {
  await openApp(page);
  const row = page.getByRole('tablist').first();
  await expect(row).toBeVisible();
  const box = (await row.boundingBox())!;
  const cdp = await touch(page);

  await swipe(cdp, { x: box.x + box.width - 40, y: box.y + box.height / 2 }, -200, 20);
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
  expect(await row.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await row.evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
});
