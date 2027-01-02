import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ON_TRACK, grantGps, openApp, startTimer } from './helpers';

test.use({ serviceWorkers: 'block' });

// Some devices give no WebGL (old phones, a blocked or crashed graphics driver). MapLibre throws
// then, and that used to replace the whole app, with the timer and SOS, by the error screen.
async function openWithoutWebGl(page: Page, path = '/') {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await openApp(page, path);
  return errors;
}

async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('without WebGL the map tab draws the trail, and the timer and SOS still work', async ({ page, context }) => {
  await grantGps(context, ON_TRACK);
  const errors = await openWithoutWebGl(page, '/#/route/ala-archa-aksai');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await nav.getByRole('button', { name: 'Карта' }).click();

  await expect(page.getByText('Карта на этом устройстве не открылась')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Схема тропы' })).toBeVisible();
  await expect(page.getByTestId('sketch-user')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Вид карты' })).toHaveCount(0);
  await expectAccessible(page);

  await expect(page.getByRole('button', { name: /SOS/ }).first()).toBeVisible();
  await startTimer(page);
  await nav.getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByRole('img', { name: 'Схема тропы' })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('without WebGL the list of routes opens, with a note in place of its map', async ({ page }) => {
    const errors = await openWithoutWebGl(page);
    await expect(page.getByText('Карта на этом устройстве не открылась')).toBeVisible();
    await expect(page.locator('.route-row').first()).toBeVisible();
    await page.locator('.route-row').first().click();
    await expect(page.locator('.route-row').first()).toHaveAttribute('aria-expanded', 'true');
    await expectAccessible(page);
    expect(errors).toEqual([]);
  });
});
