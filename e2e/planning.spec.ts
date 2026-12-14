import { expect, test, type Page } from '@playwright/test';
import { ON_TRACK, grantGps, openApp } from './helpers';

test.use({ serviceWorkers: 'block' });

/** Open-Meteo answer for 3 days; tomorrow has an afternoon thunderstorm. */
async function mockWeather(page: Page) {
  const days = ['2026-07-10', '2026-07-11', '2026-07-12'];
  const hourlyTimes = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: { temperature_2m: 9.2, wind_speed_10m: 14, weather_code: 2 },
        daily: {
          time: days,
          temperature_2m_min: [2.1, 3.4, 1.2],
          temperature_2m_max: [14.2, 15.8, 12.6],
          precipitation_probability_max: [10, 70, 20],
          sunrise: days.map((d) => `${d}T05:20`),
          sunset: days.map((d) => `${d}T20:35`),
          weather_code: [2, 95, 3],
          wind_speed_10m_max: [15, 28, 12]
        },
        hourly: {
          time: hourlyTimes,
          weather_code: hourlyTimes.map((t) => (t.startsWith('2026-07-11T14') ? 95 : 2)),
          cape: hourlyTimes.map(() => 0),
          precipitation_probability: hourlyTimes.map(() => 10)
        }
      }
    })
  );
}

test('plan for tomorrow shows the forecast and when to set off', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-07-10T03:00:00Z') }); // 09:00 in Bishkek
  await openApp(page, '/', () => mockWeather(page));
  const plan = page.locator('details').filter({ hasText: 'План на завтра' }).first();
  await plan.locator('summary').click();
  await expect(plan).toContainText('16° / 3°C');
  await expect(plan).toContainText('05:20 – 20:35');
  await expect(plan).toContainText('Выходите на рассвете (05:20), чтобы до грозы спуститься ниже гребней.');
  await expect(plan).toContainText('Ожидается гроза с 14:00');

  await plan.getByRole('tab', { name: 'Послезавтра' }).click();
  // 20:35 − 30 min − 4.5 h = 15:35 → 15:30
  await expect(plan).toContainText('Выходите не позже 15:30');
});

test('map shows the way back to the start of the route', async ({ page, context }) => {
  await grantGps(context, ON_TRACK);
  await openApp(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByText(/Назад к старту · к началу маршрута/)).toBeVisible();
  await expect(page.getByText('напрямик по склону опасно', { exact: false })).toBeVisible();
});

test.describe('iPhone in the Instagram browser', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0'
  });

  test('asks to open the site in a real browser, once', async ({ page }) => {
    await openApp(page);
    const hint = page.getByRole('note').filter({ hasText: 'Откройте в браузере' });
    await expect(hint).toBeVisible();
    await hint.getByRole('button').click();
    await expect(hint).toBeHidden();
    await page.reload();
    await expect(page.getByText('Ала-Арча — Водопад Ак-Сай').first()).toBeVisible();
    await expect(page.getByRole('note').filter({ hasText: 'Откройте в браузере' })).toHaveCount(0);
  });
});
