import { expect, test } from '@playwright/test';
import { OFF_TRACK, ON_TRACK, grantGps, morning, openApp, openRoute, startTimer } from './helpers';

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

test('no trail on the map: the app says so and does not call the hiker back to the dashed line', async ({ page, context }) => {
  // Kel-Suu: past 40.7010 the line runs straight over the lake. This is ~250 m beside it.
  const beside = { latitude: 40.68, longitude: 76.392, accuracy: 10 };
  await morning(page);
  await grantGps(context, beside);
  await openApp(page, '/#/route/naryn-kelsuu');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Маршруты' }).click();
  await openRoute(page, 'Кок-Кыя — Озеро Кёль-Суу (3514 м)');
  await expect(page.getByText(/Пунктир: на \d+\.\d км тропы на карте нет/)).toBeVisible();

  await startTimer(page, undefined, 'naryn-kelsuu');
  await context.setGeolocation({ ...beside, latitude: beside.latitude + 0.0002 });
  await expect(page.getByText('Здесь на карте нет тропы')).toBeVisible();
  await page.waitForTimeout(1500);
  await context.setGeolocation({ ...beside, latitude: beside.latitude + 0.0004 });
  await page.waitForTimeout(1000);
  await expect(page.getByText('сошли с тропы')).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Карта' }).click();
  await expect(page.getByText('Здесь на карте нет тропы')).toHaveCount(1);
  await expect(page.getByText('сошли с тропы')).toHaveCount(0);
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

test('SOS battery block: time left, low-battery hint and the saver switch', async ({ page, context }) => {
  await grantGps(context);
  await page.addInitScript(() => {
    const battery = Object.assign(new EventTarget(), { level: 0.25, charging: false, dischargingTime: 2 * 3600 + 20 * 60 });
    Object.defineProperty(navigator, 'getBattery', { value: () => Promise.resolve(battery) });
  });
  await openApp(page);
  const sosBtn = page.getByRole('button', { name: /SOS/ }).first();
  await sosBtn.hover();
  await page.mouse.down();
  await page.waitForTimeout(2400);
  await page.mouse.up();

  const block = page.getByRole('region', { name: 'Заряд батареи' });
  await expect(block).toContainText('25%');
  await expect(block).toContainText('При таком расходе хватит примерно на 2 ч 20 мин');
  await expect(block).toContainText('Заряда мало');

  const saver = block.getByRole('button', { name: 'Включить экономию заряда' });
  await saver.click();
  await expect(block.getByRole('button', { name: 'Экономия заряда: включена' })).toHaveAttribute('aria-pressed', 'true');
  await expect(block).not.toContainText('Заряда мало');
  await expect(page.getByText('Экран не гаснет')).toBeHidden();
});

test('atlas route tracks load after start: the off-trail alert works on an atlas route too', async ({ page, context }) => {
  // Atlas tracks ship in their own file in production builds; this route's track is only there.
  const atlas = (await import('../src/data/atlasRoutes.json', { with: { type: 'json' } })).default as {
    id: string;
    polyline: [number, number][];
  }[];
  const route = atlas.find((r) => r.id === 'karakol-alakul-ak-suu-pass') ?? atlas.find((r) => r.polyline.length > 50)!;
  const [lon, lat] = route.polyline[Math.floor(route.polyline.length / 2)];
  const onTrack = { latitude: lat, longitude: lon, accuracy: 10 };

  const tracksRequest = page.waitForRequest(/atlas-tracks/, { timeout: 10_000 }).catch(() => null);
  await grantGps(context, onTrack);
  await openApp(page);
  // Dev builds keep tracks inline, so the file request only happens against the production build.
  expect(await tracksRequest).not.toBeNull();

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await page.locator('#timer-route-select').selectOption(route.id);
  await page.locator('#timer-hiker-input').fill('Тест');
  await page.locator('#timer-contact-input').fill('Друг');
  await page.locator('#timer-channel-input').fill('+996 555 123 456');
  await page.locator('#timer-clothing-input').fill('Красная куртка');
  await page.getByRole('button', { name: 'Вышел в горы — запустить таймер' }).click();
  await page.getByText('Таймер безопасности активен').waitFor();

  const banner = page.getByRole('alert').filter({ hasText: 'сошли с тропы' });
  await page.waitForTimeout(1500);
  await expect(banner).toBeHidden();
  await context.setGeolocation({ ...onTrack, latitude: lat + 0.0055 });
  await page.waitForTimeout(1500);
  await context.setGeolocation({ ...onTrack, latitude: lat + 0.0057 });
  await expect(banner).toBeVisible();
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });

  test('the running timer says GPS is recorded only while the app is on screen', async ({ page, context }) => {
    await grantGps(context);
    await openApp(page);
    await startTimer(page);
    const hint = page.getByRole('note').filter({ hasText: 'Держите приложение открытым на экране' });
    await expect(hint).toBeVisible();
    await expect(hint).toContainText('На iPhone GPS записывается, только пока приложение открыто');
    await expect(hint.getByRole('link')).toHaveCount(0);
  });
});

test.describe('in a browser on Android', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });

  test('the running timer offers the Android app for recording with the screen off', async ({ page, context }) => {
    await grantGps(context);
    await openApp(page);
    await startTimer(page);
    const hint = page.getByRole('note').filter({ hasText: 'Держите приложение открытым на экране' });
    await expect(hint).toContainText('В браузере GPS останавливается');
    await expect(hint.getByRole('link', { name: 'Для записи при выключенном экране установите приложение для Android' })).toHaveAttribute(
      'href',
      /latest-apk\/alatoo-guard\.apk$/
    );
  });
});

test('timer says nobody gets the alarm until the contact connects the bot, then offers a test message', async ({ page, context }) => {
  test.setTimeout(90_000); // waits for three 15-second polls
  let linked = false;
  let tests = 0;
  let remote: Record<string, unknown> = {};
  const api = 'https://alatoo-guard-api.hatakasichess.workers.dev';
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await grantGps(context);
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/config`, (r) =>
      r.fulfill(json({ ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot', emailAlerts: false }))
    );
    await page.route(`${api}/api/sessions`, (r) => r.fulfill(json({ ok: true, telegramLinked: false })));
    await page.route(`${api}/api/rescue/*`, (r) =>
      r.fulfill(json({ ok: true, session: { telegramLinked: linked, watchers: linked ? 1 : 0, hikerLinked: false, status: 'active', deadlineAt: 0, ...remote } }))
    );
    await page.route(`${api}/api/sessions/*/hiker-link`, (r) => r.fulfill(json({ ok: true, code: '0123456789abcdef01234567' })));
    await page.route(`${api}/api/sessions/*/test-alert`, (r) => {
      tests++;
      return r.fulfill(tests === 1 ? json({ ok: true, delivered: true }) : json({ ok: false, error: 'rate_limited' }, 429));
    });
  });

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await page.locator('#timer-channel-input').fill('+996 555 123 456');
  await expect(page.getByText('По номеру телефона сервер тревогу не отправит')).toBeVisible();
  await startTimer(page);

  const warning = page.getByRole('alert').filter({ hasText: 'Тревогу сейчас получить некому' });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('@AlaTooGuardBot');
  await expect(warning.getByRole('link', { name: 'Отправить ссылку в Telegram' })).toHaveAttribute(
    'href',
    /t\.me\/share\/url\?url=https%3A%2F%2Ft\.me%2FAlaTooGuardBot%3Fstart%3Dwatch_/
  );

  // The contact taps Start: the app notices within one poll (every 15 s).
  linked = true;
  await expect(page.getByText('Telegram близкого подключён')).toBeVisible({ timeout: 20_000 });
  await expect(warning).toBeHidden();

  await page.getByRole('button', { name: 'Проверить связь' }).click();
  await expect(page.getByText('Проверочное сообщение отправлено')).toBeVisible();
  await page.getByRole('button', { name: 'Проверить связь' }).click();
  await expect(page.getByText('Проверку можно отправить 3 раза в час.')).toBeVisible();

  // One contact so far: the link can go to one more person.
  await expect(page.getByText('Подключено близких: 1 из 3')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Отправить ссылку ещё одному' })).toBeVisible();

  // The hiker's own reminder link carries the code from the server and the app language.
  await expect(page.getByRole('link', { name: 'Напоминать мне в Telegram' })).toHaveAttribute(
    'href',
    'https://t.me/AlaTooGuardBot?start=hk_0123456789abcdef01234567_ru'
  );

  // Three contacts and the hiker connected: no more invites, a short note instead of the button.
  remote = { watchers: 3, hikerLinked: true };
  await expect(page.getByText('Подключено близких: 3 из 3')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('link', { name: 'Отправить ссылку ещё одному' })).toHaveCount(0);
  await expect(page.getByText('Бот напомнит вам за 30 минут до срока')).toBeVisible();

  // "I am back" pressed in Telegram closes the timer in the app too.
  remote = { watchers: 3, hikerLinked: true, status: 'checked_in' };
  await expect(page.getByText('Таймер безопасности активен')).toBeHidden({ timeout: 20_000 });
});

test('without internet the timer says it is not on the server yet', async ({ page, context }) => {
  await grantGps(context);
  await openApp(page);
  await startTimer(page);
  await expect(page.getByRole('status').filter({ hasText: 'Таймер ещё не на сервере' })).toBeVisible();
});

test.describe('in Bishkek time', () => {
  test.use({ timezoneId: 'Asia/Bishkek' });

  test('a night deadline gets a warning that contacts may be asleep', async ({ page }) => {
    await openApp(page);
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
    const deadline = page.locator('#timer-deadline-input');
    await deadline.fill('2026-12-20T03:30');
    await expect(page.getByText('Ночной срок: когда придёт тревога')).toBeVisible();
    await expect(deadline).toHaveAttribute('aria-describedby', 'timer-night-hint');
    await deadline.fill('2026-12-20T19:00');
    await expect(page.getByText('Ночной срок')).toHaveCount(0);
  });
});

test('the guides tab shows the app version and the privacy policy link', async ({ page }) => {
  await openApp(page);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Памятка' }).click();
  await expect(page.getByText(/AlaToo Guard · Версия \S+/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Политика конфиденциальности' })).toHaveAttribute('href', '/privacy.html');
  // The website updates itself: no "new version" banner outside the Android app.
  await expect(page.getByText('Вышла новая версия приложения')).toHaveCount(0);
});

test('timer warns loudly when the server refuses it, and clears once the server takes it', async ({ page, context }) => {
  const api = 'https://alatoo-guard-api.hatakasichess.workers.dev';
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  let serverUp = false;
  await grantGps(context);
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/config`, (r) =>
      r.fulfill(json({ ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot', emailAlerts: false }))
    );
    // Out of the daily quota: Cloudflare answers with an error page, not JSON.
    await page.route(`${api}/api/sessions`, (r) =>
      serverUp ? r.fulfill(json({ ok: true, telegramLinked: true })) : r.fulfill({ status: 429, contentType: 'text/html', body: '<h1>Error 1027</h1>' })
    );
    await page.route(`${api}/api/rescue/*`, (r) => r.fulfill(json({ ok: true, session: { telegramLinked: true, watchers: 1, status: 'active', deadlineAt: 0 } })));
  });

  await page.getByRole('navigation', { name: 'Primary' }).getByRole('button', { name: 'Таймер' }).click();
  await page.locator('#timer-channel-input').fill('+996 555 123 456');
  await startTimer(page);

  const warning = page.getByRole('alert').filter({ hasText: 'Сервер тревоги не отвечает' });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('112');

  // The server is back: the next GPS update sends the timer and the warning goes away.
  serverUp = true;
  await context.setGeolocation({ ...ON_TRACK, latitude: ON_TRACK.latitude + 0.0004 });
  await expect(page.getByText('Telegram близкого подключён')).toBeVisible({ timeout: 20_000 });
  await expect(warning).toBeHidden();
});

test('timer with a @username contact says the bot sent an invitation, until the contact accepts', async ({ page, context }) => {
  test.setTimeout(60_000); // waits for one 15-second poll
  const api = 'https://alatoo-guard-api.hatakasichess.workers.dev';
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  let accepted = false;
  let sentContact = '';
  await grantGps(context);
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/config`, (r) =>
      r.fulfill(json({ ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot', emailAlerts: false }))
    );
    // The server never links a contact by @username straight away: it sends an invitation.
    await page.route(`${api}/api/sessions`, (r) => {
      sentContact = (r.request().postDataJSON() as { contactChannel?: string }).contactChannel ?? '';
      return r.fulfill(json({ ok: true, telegramLinked: false, invited: true }));
    });
    await page.route(`${api}/api/rescue/*`, (r) =>
      r.fulfill(json({ ok: true, session: { telegramLinked: accepted, watchers: accepted ? 1 : 0, status: 'active', deadlineAt: 0 } }))
    );
  });

  await startTimer(page, '@friend_tg');
  await expect.poll(() => sentContact).toBe('@friend_tg');

  const invited = page.getByText('Бот отправил близкому приглашение в Telegram');
  await expect(invited).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Тревогу сейчас получить некому' })).toBeVisible();

  // The contact taps "Yes, I am the contact": the next poll shows them connected.
  accepted = true;
  await expect(page.getByText('Telegram близкого подключён')).toBeVisible({ timeout: 20_000 });
  await expect(invited).toBeHidden();
});

test('"I am back" pressed with no connection is sent once the phone is online, with a warning until then', async ({ page, context }) => {
  const api = 'https://alatoo-guard-api.hatakasichess.workers.dev';
  const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  const patches: Record<string, unknown>[] = [];
  await grantGps(context);
  await openApp(page, '/', async () => {
    await page.route(`${api}/api/config`, (r) =>
      r.fulfill(json({ ok: true, cloudEnabled: true, telegramConfigured: true, botUsername: 'AlaTooGuardBot', emailAlerts: false }))
    );
    await page.route(`${api}/api/sessions`, (r) => r.fulfill(json({ ok: true, telegramLinked: true })));
    await page.route(`${api}/api/sessions/*`, (r) => {
      patches.push(r.request().postDataJSON() as Record<string, unknown>);
      return r.fulfill(json({ ok: true }));
    });
    await page.route(`${api}/api/rescue/*`, (r) => r.fulfill(json({ ok: true, session: { telegramLinked: true, watchers: 1, status: 'active', deadlineAt: 0 } })));
  });
  await startTimer(page, '@friend');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Я СПУСТИЛСЯ — ВСЁ В ПОРЯДКЕ' }).click();
  const warning = page.getByRole('alert').filter({ hasText: 'Близкие ещё не знают об этом' });
  await expect(warning).toBeVisible();
  expect(patches.filter((p) => p.status)).toHaveLength(0);

  // Still pending when the timer screen opens again: the change is kept in the phone's database.
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await nav.getByRole('button', { name: 'Маршруты' }).click();
  await expect(warning).toBeHidden();
  await nav.getByRole('button', { name: 'Таймер' }).click();
  await expect(warning).toBeVisible();

  await context.setOffline(false);
  await expect(warning).toBeHidden({ timeout: 10_000 });
  expect(patches.filter((p) => p.status)).toEqual([{ status: 'checked_in' }]);
});
