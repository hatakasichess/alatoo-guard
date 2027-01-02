import type { BrowserContext, Page } from '@playwright/test';

/** On the Ala-Archa — Ak-Sai track, and ~600 m north of it. */
export const ON_TRACK = { latitude: 42.55613, longitude: 74.50075, accuracy: 10 };
export const OFF_TRACK = { latitude: 42.5616, longitude: 74.50075, accuracy: 10 };

/**
 * Fresh app with the safety disclaimer accepted, Russian UI and no network outside localhost
 * (map tiles, weather and the cloud API fail fast, as they would in the mountains).
 */
export async function openApp(page: Page, path = '/', setup?: () => Promise<void>) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.setItem('alatoo_guard_disclaimer_accepted_v1', '1');
    }
  });
  await page.route(
    (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
    (route) => route.abort('internetdisconnected')
  );
  // Mocks registered after the block take precedence (Playwright matches newest routes first)
  await setup?.();
  await page.goto(path);
}

/** Opens a route in the list (its details are hidden until it is tapped) and returns its card. */
export async function openRoute(page: Page, name = 'Ала-Арча — Водопад Ак-Сай') {
  const card = page.locator('article').filter({ has: page.getByRole('heading', { name }) }).first();
  await card.getByRole('button', { expanded: false }).first().click();
  return card;
}

/**
 * 9:00 in Bishkek today, for tests that run into the "time to turn back" banner: after sunset it is
 * the one shown, so they would fail every evening. Call before opening the app.
 */
export async function morning(page: Page) {
  const time = new Date(Date.now() + 6 * 3600_000);
  time.setUTCHours(3, 0, 0, 0);
  await page.clock.install({ time });
}

export async function grantGps(context: BrowserContext, position = ON_TRACK) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(position);
}

export async function startTimer(page: Page, phone = '+996 555 123 456', routeId = 'ala-archa-aksai') {
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await page.locator('#timer-route-select').selectOption(routeId);
  await page.locator('#timer-hiker-input').fill('Тест');
  await page.locator('#timer-contact-input').fill('Друг');
  await page.locator('#timer-channel-input').fill(phone);
  await page.locator('#timer-clothing-input').fill('Красная куртка');
  await page.getByRole('button', { name: 'Вышел в горы — запустить таймер' }).click();
  await page.getByText('Таймер безопасности активен').waitFor();
}
