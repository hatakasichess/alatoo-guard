import { expect, test } from '@playwright/test';
import { OFF_TRACK, ON_TRACK, grantGps, openApp, startTimer } from './helpers';

test.use({ serviceWorkers: 'block' });

test('routes list opens and a route can be selected', async ({ page }) => {
  await openApp(page);
  await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
});

test('holding SOS opens the emergency screen with 112 and an SMS with coordinates', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  const sos = page.getByRole('button', { name: /SOS/ }).first();
  await sos.hover();
  await page.mouse.down();
  await page.waitForTimeout(2400);
  await page.mouse.up();
  await expect(page.locator('a[href="tel:112"]').first()).toBeVisible();
  const sms = page.locator('a[href^="sms:"]').first();
  await expect(sms).toBeVisible();
  await expect(sms).toHaveAttribute('href', /42\.556/);
});

test('timer: starts, survives a reload and offers "I\'m here" to the contact by SMS', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await startTimer(page);

  await page.reload();
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await expect(page.getByText('Таймер безопасности активен')).toBeVisible();

  await expect(page.getByText('Я тут, всё в порядке')).toBeVisible();
  const sms = page.getByRole('link', { name: 'SMS', exact: true });
  await expect(sms).toHaveAttribute('href', /^sms:\+996555123456\?body=/);
  await expect(sms).toHaveAttribute('href', /42\.556/);
  await expect(sms).toHaveAttribute('href', /maps\.google\.com/);
});

test('off-trail alert shows on any tab while the timer runs and clears back on the trail', async ({ page, context }) => {
  await grantGps(context, ON_TRACK);
  await openApp(page);
  await startTimer(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Памятка' }).click();

  // Two fixes away from the track are needed (one bad GPS reading must not alarm)
  await context.setGeolocation(OFF_TRACK);
  await page.waitForTimeout(1500);
  await context.setGeolocation({ ...OFF_TRACK, latitude: OFF_TRACK.latitude + 0.0002 });
  const banner = page.getByRole('alert').filter({ hasText: 'сошли с тропы' });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/До трека \d+ м/);

  await context.setGeolocation(ON_TRACK);
  await expect(banner).toBeHidden();
});

test('medical card: filled in on the timer tab, kept after reload, shown in SOS and tagged in the SMS', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();

  const card = page.getByRole('region', { name: 'Медицинская карточка' });
  await card.getByRole('button', { name: 'Заполнить' }).click();
  await card.getByLabel('Группа крови').selectOption('B+');
  await card.getByLabel('Аллергии').fill('пенициллин');
  await card.getByLabel('Постоянные лекарства').fill('инсулин');
  await card.getByRole('button', { name: 'Сохранить' }).click();
  await expect(card).toContainText('B (III) Rh+');
  await expect(card).toContainText('пенициллин');

  await page.reload();
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await expect(page.getByRole('region', { name: 'Медицинская карточка' })).toContainText('инсулин');

  const sos = page.getByRole('button', { name: /SOS/ }).first();
  await sos.hover();
  await page.mouse.down();
  await page.waitForTimeout(2400);
  await page.mouse.up();
  const sosCard = page.getByRole('dialog', { name: /SOS/ }).getByRole('region', { name: 'Медицинская карточка' });
  await expect(sosCard).toContainText('B (III) Rh+');
  await expect(sosCard).toContainText('пенициллин');
  await expect(page.locator('a[href^="sms:"]').first()).toHaveAttribute('href', /MED%3AB%2B%2FALLERGY%2FRX|MED:B\+\/ALLERGY\/RX/);
});
