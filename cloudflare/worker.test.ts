import { describe, expect, it, vi } from 'vitest';
import workerDefault, {
  BOT_I18N,
  BOT_PROFILE_SPECS,
  SUPPORTED_LANGS,
  buildLocationReplyMessage,
  buildMainMenuMarkup,
  buildOverdueReplyMarkup,
  buildOverdueTelegramAlert,
  buildStatusSummary,
  buildSubScreenMarkup,
  buildWatchConnectedMessage,
  buildWatchKeyboard,
  buildWelcomeMessage,
  formatDMS,
  normalizeLang,
  parseImageDataUrl,
  parseTelegramHandleInput,
  parseWatchPayload,
  resolveRouteLabel
} from './worker.js';

function assertValidTelegramHtml(html: string, label: string) {
  expect(typeof html, `${label}: html must be string`).toBe('string');
  // Disallow unescaped ampersands (only &amp;, &lt;, &gt;, &quot; permitted)
  const rawAmp = html.replace(/&(amp|lt|gt|quot);/g, '');
  expect(rawAmp, `${label}: unescaped "&" found in "${html}"`).not.toContain('&');

  // Verify every <...> tag is an allowed Telegram HTML tag and properly balanced
  const stack: string[] = [];
  const tagRe = /<([^>]*?)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    const between = html.slice(lastIndex, match.index);
    expect(between, `${label}: raw "<" or ">" outside tags`).not.toMatch(/[<>]/);
    const inside = match[1];
    if (/^\/(b|i|code|a)$/.test(inside)) {
      const tagName = inside.slice(1);
      const popped = stack.pop();
      expect(popped, `${label}: mismatched closing </${tagName}>`).toBe(tagName);
    } else if (/^(b|i|code)$/.test(inside)) {
      stack.push(inside);
    } else if (/^a\s+href="https?:\/\/[^"]+"$/.test(inside)) {
      stack.push('a');
    } else {
      throw new Error(`${label}: unsupported or malformed HTML tag <${inside}>`);
    }
    lastIndex = tagRe.lastIndex;
  }
  const trailing = html.slice(lastIndex);
  expect(trailing, `${label}: trailing raw "<" or ">"`).not.toMatch(/[<>]/);
  expect(stack, `${label}: unclosed HTML tags [${stack.join(', ')}]`).toEqual([]);
}

function assertValidCallbackMarkup(markup: { inline_keyboard: Array<Array<{ callback_data?: string; text: string }>> }, label: string) {
  for (const row of markup.inline_keyboard) {
    for (const btn of row) {
      expect(btn.text.length, `${label}: empty button text`).toBeGreaterThan(0);
      if (btn.callback_data !== undefined) {
        const byteLen = new TextEncoder().encode(btn.callback_data).length;
        expect(byteLen, `${label}: callback_data "${btn.callback_data}" exceeds 64 bytes`).toBeLessThanOrEqual(64);
      }
    }
  }
}

async function signWebhookSecret(botToken: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(botToken), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode('alatoo-tg-webhook-v1'));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 48);
}

function createMockDb(
  initialSubscribers: Record<string, { lang: string; username_lower?: string | null }> = {},
  overdueSessions: Array<Record<string, unknown>> = []
) {
  const subs = new Map<string, { chat_id: string; username_lower: string | null; first_name: string; lang: string }>();
  for (const [chatId, data] of Object.entries(initialSubscribers)) {
    subs.set(chatId, {
      chat_id: chatId,
      username_lower: data.username_lower ?? null,
      first_name: 'Test',
      lang: data.lang
    });
  }
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first() {
          if (sql.includes('SELECT lang FROM telegram_subscribers WHERE chat_id = ?')) {
            const sub = subs.get(String(args[0]));
            return sub ? { lang: sub.lang } : null;
          }
          if (sql.includes('SELECT username_lower FROM telegram_subscribers WHERE chat_id = ?')) {
            const sub = subs.get(String(args[0]));
            return sub ? { username_lower: sub.username_lower } : null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM safety_sessions WHERE status = 'active' AND deadline_at <= ?")) {
            return { results: overdueSessions };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes('INSERT INTO telegram_subscribers')) {
            const [chatId, usernameLower, firstName, lang] = args as [string, string | null, string, string];
            subs.set(String(chatId), {
              chat_id: String(chatId),
              username_lower: usernameLower ?? subs.get(String(chatId))?.username_lower ?? null,
              first_name: firstName || subs.get(String(chatId))?.first_name || '',
              lang
            });
          }
          return { meta: { changes: 1 } };
        }
      };
      return stmt;
    }
  };
}

describe('Telegram bot localization & handle resolution helpers', () => {
  it('normalizes Telegram language codes to ky, ru, or en', () => {
    expect(normalizeLang('ky')).toBe('ky');
    expect(normalizeLang('ky-KG')).toBe('ky');
    expect(normalizeLang('ru')).toBe('ru');
    expect(normalizeLang('kk')).toBe('ru');
    expect(normalizeLang('en-US')).toBe('en');
    expect(normalizeLang('de')).toBe('en');
    expect(normalizeLang('')).toBe('ru');
  });

  it('parses @usernames, bare handles, t.me URLs, and numeric chat IDs while skipping emails', () => {
    expect(parseTelegramHandleInput('@hatakasi')).toEqual({
      kind: 'username',
      usernameLower: 'hatakasi'
    });
    expect(parseTelegramHandleInput('https://t.me/Hatakasi_KG')).toEqual({
      kind: 'username',
      usernameLower: 'hatakasi_kg'
    });
    expect(parseTelegramHandleInput('t.me/azamat_guide?start=1')).toEqual({
      kind: 'username',
      usernameLower: 'azamat_guide'
    });
    expect(parseTelegramHandleInput('6257187085')).toEqual({
      kind: 'chat_id',
      chatId: '6257187085'
    });
    expect(parseTelegramHandleInput('tourist@example.com')).toEqual({
      kind: 'email',
      email: 'tourist@example.com'
    });
  });

  it('parses watch deep-link tokens with or without language suffix', () => {
    expect(parseWatchPayload('/start watch_abc123def456_en')).toEqual({
      token: 'abc123def456',
      lang: 'en'
    });
    expect(parseWatchPayload('/start watch_abc123def456_ky')).toEqual({
      token: 'abc123def456',
      lang: 'ky'
    });
    expect(parseWatchPayload('/start watch_abc123def456')).toEqual({
      token: 'abc123def456',
      lang: null
    });
    expect(parseWatchPayload('/status')).toBeNull();
  });

  it('fixes the broken welcome copy for both @username and no-username accounts in KY/RU/EN', () => {
    const ruWithUser = buildWelcomeMessage({
      lang: 'ru',
      usernameLower: 'hatakasi',
      chatId: '6257187085'
    });
    expect(ruWithUser).toContain('ваш ник в Telegram <code>@hatakasi</code>');
    expect(ruWithUser).not.toContain('ваш @hatakasi');

    const ruWithoutUser = buildWelcomeMessage({
      lang: 'ru',
      usernameLower: null,
      chatId: '6257187085'
    });
    expect(ruWithoutUser).not.toContain('@6257187085');
    expect(ruWithoutUser).toContain('Chat ID <code>6257187085</code>');

    const enWithUser = buildWelcomeMessage({
      lang: 'en',
      usernameLower: 'alice_hiker',
      chatId: '999999'
    });
    expect(enWithUser).toContain('Telegram username <code>@alice_hiker</code>');

    const kyWithoutUser = buildWelcomeMessage({
      lang: 'ky',
      usernameLower: null,
      chatId: '123456'
    });
    expect(kyWithoutUser).not.toContain('@123456');
    expect(kyWithoutUser).toContain('Chat ID <code>123456</code>');
  });

  it('builds trilingual overdue alerts, location DMS replies, and route labels', () => {
    expect(resolveRouteLabel('osm-1234', 'Ала-Көл — Каракол')).toBe('Ала-Көл — Каракол');
    expect(resolveRouteLabel('ala-archa-aksai', '')).toBe('Ала-Арча — Водопад Ак-Сай');

    const row = {
      rescue_token: 'tok123',
      route_id: 'custom-1',
      route_name: 'Ala-Kul Pass Trail',
      hiker_name: 'John',
      clothing_desc: 'Red jacket',
      deadline_at: Date.now() - 10 * 60 * 1000,
      last_lat: 42.317,
      last_lon: 78.545
    };
    const enAlert = buildOverdueTelegramAlert(row, 'https://alatoo-guard.pages.dev', 'en');
    expect(enAlert).toContain('EMERGENCY ALERT');
    expect(enAlert).toContain('Ala-Kul Pass Trail');
    expect(enAlert).toContain('112 (EMERCOM KG)');

    const markup = buildOverdueReplyMarkup(row, 'https://alatoo-guard.pages.dev', 'ky');
    expect(markup.inline_keyboard[0]).toHaveLength(2);
    expect(markup.inline_keyboard[0][0].text).toBe(BOT_I18N.ky.btnRescueCard);

    expect(formatDMS(42.567, 74.482)).toMatch(/42°34'01\.2"N 74°28'55\.2"E/);
    const locReply = buildLocationReplyMessage(42.567, 74.482, 'en', 'https://alatoo-guard.pages.dev');
    expect(locReply.text).toContain('SOS! LOC 42.56700,74.48200 HELP 112');

    const menu = buildMainMenuMarkup('ky', 'https://alatoo-guard.pages.dev');
    expect(menu.inline_keyboard[2]).toEqual([
      { text: expect.any(String), callback_data: 'wd:open' }
    ]);
    expect(menu.inline_keyboard[3]).toEqual([
      { text: BOT_I18N.ky.btnChannel, url: 'https://t.me/alatooguard' }
    ]);
    expect(menu.inline_keyboard[4].map((b) => b.callback_data)).toEqual([
      'lang:ky:home',
      'lang:ru:home',
      'lang:en:home'
    ]);
  });

  it('keeps Telegram BotFather shortDescriptions <= 120 chars and descriptions <= 512 chars', () => {
    for (const [langCode, text] of Object.entries(BOT_PROFILE_SPECS.shortDescriptions)) {
      expect(text.length, `shortDescription for "${langCode}" too long`).toBeLessThanOrEqual(120);
    }
    for (const [langCode, text] of Object.entries(BOT_PROFILE_SPECS.descriptions)) {
      expect(text.length, `description for "${langCode}" too long`).toBeLessThanOrEqual(512);
    }
  });

  it('produces strictly valid Telegram HTML entities across all KY/RU/EN templates and builders', () => {
    const appBaseUrl = 'https://alatoo-guard.pages.dev';
    const sampleSession = {
      rescue_token: '8c5f2f9b-1d24-4a53-9e4d-123456789abc',
      route_id: 'custom-1',
      route_name: 'Ala-Kul <Pass> & Glacier',
      hiker_name: 'John & Timur <Guide>',
      clothing_desc: 'Red jacket & blue tent (<3 kg)',
      status: 'active',
      deadline_at: Date.now() + 3600 * 1000,
      last_lat: 42.317,
      last_lon: 78.545
    };

    for (const lang of SUPPORTED_LANGS) {
      const loc = BOT_I18N[lang];
      assertValidTelegramHtml(loc.chooseLangPrompt, `${lang}.chooseLangPrompt`);
      assertValidTelegramHtml(loc.sosCard, `${lang}.sosCard`);
      assertValidTelegramHtml(loc.helpCard(appBaseUrl), `${lang}.helpCard`);
      assertValidTelegramHtml(loc.statusEmpty, `${lang}.statusEmpty`);
      assertValidTelegramHtml(loc.unknownHint, `${lang}.unknownHint`);
      assertValidTelegramHtml(loc.watchNotFound, `${lang}.watchNotFound`);
      assertValidTelegramHtml(loc.overdueFooter, `${lang}.overdueFooter`);
      assertValidTelegramHtml(loc.overduePhotoCaption('John & Timur <Guide>'), `${lang}.overduePhotoCaption`);
      assertValidTelegramHtml(loc.planOwnHikeInvite(`${appBaseUrl}/?ref=contact`), `${lang}.planOwnHikeInvite`);

      assertValidTelegramHtml(
        buildWelcomeMessage({ lang, usernameLower: 'hatakasi', chatId: '6257187085' }),
        `${lang}.welcomeWithUser`
      );
      assertValidTelegramHtml(
        buildWelcomeMessage({ lang, usernameLower: null, chatId: '6257187085' }),
        `${lang}.welcomeNoUser`
      );
      assertValidTelegramHtml(
        buildWatchConnectedMessage({
          lang,
          session: sampleSession,
          token: sampleSession.rescue_token,
          appBaseUrl
        }),
        `${lang}.watchConnected`
      );
      const overdueAlert = buildOverdueTelegramAlert(sampleSession, appBaseUrl, lang);
      assertValidTelegramHtml(overdueAlert, `${lang}.overdueAlert`);
      expect(overdueAlert).not.toContain('ref=contact');
      assertValidTelegramHtml(
        buildLocationReplyMessage(42.567, 74.482, lang, appBaseUrl).text,
        `${lang}.locationReply`
      );

      const emptyStatus = buildStatusSummary([], lang, appBaseUrl, Date.now());
      assertValidTelegramHtml(emptyStatus.text, `${lang}.emptyStatus`);
      assertValidCallbackMarkup(emptyStatus.markup, `${lang}.emptyStatusMarkup`);

      const filledStatus = buildStatusSummary([sampleSession], lang, appBaseUrl, Date.now(), sampleSession.rescue_token);
      assertValidTelegramHtml(filledStatus.text, `${lang}.filledStatus`);
      assertValidCallbackMarkup(filledStatus.markup, `${lang}.filledStatusMarkup`);

      assertValidCallbackMarkup(buildMainMenuMarkup(lang, appBaseUrl), `${lang}.mainMenu`);
      assertValidCallbackMarkup(buildSubScreenMarkup(lang, 'help', appBaseUrl), `${lang}.subHelp`);
      assertValidCallbackMarkup(buildSubScreenMarkup(lang, 'sos', appBaseUrl), `${lang}.subSos`);
      assertValidCallbackMarkup(
        buildWatchKeyboard(lang, sampleSession.rescue_token, appBaseUrl, true),
        `${lang}.watchKeyboard`
      );
    }
  });

  it('handles How It Works, 112/SOS, Status, and in-place language callbacks via webhook with valid HTML', async () => {
    const botToken = '123456:TEST-TOKEN-VALUE';
    const secretHeader = await signWebhookSecret(botToken);
    const db = createMockDb({ '6257187085': { lang: 'en', username_lower: 'hatakasi' } });
    const apiCalls: Array<{ method: string; body: Record<string, unknown> }> = [];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const urlStr = String(url);
      if (urlStr.startsWith(`https://api.telegram.org/bot${botToken}/`)) {
        const method = urlStr.split('/').pop()!;
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        apiCalls.push({ method, body });
        return new Response(JSON.stringify({ ok: true, result: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    });

    try {
      const sendCallback = async (data: string) => {
        apiCalls.length = 0;
        const waitPromises: Array<Promise<unknown>> = [];
        const req = new Request('https://alatoo-guard-api.hatakasichess.workers.dev/api/telegram/webhook', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Bot-Api-Secret-Token': secretHeader
          },
          body: JSON.stringify({
            callback_query: {
              id: 'cb-1',
              from: { id: 6257187085, username: 'hatakasi', first_name: 'Azamat', language_code: 'en' },
              message: { message_id: 42, chat: { id: 6257187085 } },
              data
            }
          })
        });
        const res = await workerDefault.fetch(
          req,
          { DB: db, TELEGRAM_BOT_TOKEN: botToken, APP_BASE_URL: 'https://alatoo-guard.pages.dev' },
          { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
        );
        expect(res.status).toBe(200);
        await Promise.all(waitPromises);
      };

      // 1. Click "❓ How It Works" in English -> previously broke with <160-char & raw '&'
      await sendCallback('menu:help');
      const helpEdit = apiCalls.find((c) => c.method === 'editMessageText');
      expect(helpEdit).toBeDefined();
      expect(String(helpEdit!.body.text)).toContain('How AlaToo Guard Works');
      expect(String(helpEdit!.body.text)).toContain('&lt;160-char');
      assertValidTelegramHtml(String(helpEdit!.body.text), 'webhook.menu:help');

      // 2. Switch language from Help screen to Kyrgyz -> stays on Help card in Kyrgyz!
      await sendCallback('lang:ky:help');
      const kyHelpEdit = apiCalls.find((c) => c.method === 'editMessageText');
      expect(kyHelpEdit).toBeDefined();
      expect(String(kyHelpEdit!.body.text)).toContain('AlaToo Guard кантип иштейт');
      assertValidTelegramHtml(String(kyHelpEdit!.body.text), 'webhook.lang:ky:help');

      // 3. Click "🆘 112 / GPS Help" in English
      await db.prepare('INSERT INTO telegram_subscribers (chat_id, username_lower, first_name, lang, updated_at) VALUES (?, ?, ?, ?, ?)')
        .bind('6257187085', 'hatakasi', 'Azamat', 'en', Date.now())
        .run();
      await sendCallback('menu:sos');
      const sosEdit = apiCalls.find((c) => c.method === 'editMessageText');
      expect(sosEdit).toBeDefined();
      expect(String(sosEdit!.body.text)).toContain('KYRGYZSTAN MOUNTAIN EMERGENCY (112)');
      assertValidTelegramHtml(String(sosEdit!.body.text), 'webhook.menu:sos');

      // 4. Refresh Status includes live timestamp & statusRefreshedToast
      await sendCallback('menu:status');
      const statusCb = apiCalls.find((c) => c.method === 'answerCallbackQuery');
      const statusEdit = apiCalls.find((c) => c.method === 'editMessageText');
      expect(statusCb?.body.text).toBe(BOT_I18N.en.statusRefreshedToast);
      expect(String(statusEdit?.body.text)).toContain(BOT_I18N.en.updatedAtLabel);
      assertValidTelegramHtml(String(statusEdit!.body.text), 'webhook.menu:status');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('decodes base64 photo data URLs and sends sendPhoto + sendLocation during overdue check', async () => {
    // Minimal 1x1 JPEG base64 payload
    const samplePhoto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAA==';
    const parsed = parseImageDataUrl(samplePhoto);
    expect(parsed).not.toBeNull();
    expect(parsed?.mimeType).toBe('image/jpeg');
    expect(parsed?.filename).toBe('hiker-gear.jpg');
    expect(parsed?.bytes.byteLength).toBeGreaterThan(10);
    expect(parseImageDataUrl('https://example.com/photo.jpg')).toBeNull();
    expect(parseImageDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();

    const botToken = '123456:TEST-PHOTO-TOKEN';
    const db = createMockDb(
      { '6257187085': { lang: 'ru', username_lower: 'hatakasi' } },
      [
        {
          id: 'sess-photo-1',
          rescue_token: 'resctok999',
          route_id: 'custom-gpx-1',
          route_name: 'Ущелье Чычкан (GPX)',
          lang: 'ru',
          hiker_name: 'Азамат',
          contact_channel: '@hatakasi',
          telegram_chat_id: '6257187085',
          clothing_desc: 'Оранжевая куртка',
          photo_data_url: samplePhoto,
          status: 'active',
          deadline_at: Date.now() - 60000,
          last_lat: 42.12345,
          last_lon: 72.98765
        }
      ]
    );

    const methodsCalled: string[] = [];
    let photoCaption = '';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const urlStr = String(url);
      if (urlStr.startsWith(`https://api.telegram.org/bot${botToken}/`)) {
        const method = urlStr.split('/').pop()!;
        methodsCalled.push(method);
        if (method === 'sendPhoto' && init?.body instanceof FormData) {
          photoCaption = String(init.body.get('caption') ?? '');
          const uploadedFile = init.body.get('photo');
          expect(uploadedFile).toBeTruthy();
        }
        return new Response(JSON.stringify({ ok: true, result: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      throw new Error(`Unexpected fetch URL: ${urlStr}`);
    });

    try {
      const waitPromises: Array<Promise<unknown>> = [];
      await workerDefault.scheduled(
        {} as unknown,
        { DB: db, TELEGRAM_BOT_TOKEN: botToken, APP_BASE_URL: 'https://alatoo-guard.pages.dev' },
        { waitUntil: (p: Promise<unknown>) => waitPromises.push(p) }
      );
      await Promise.all(waitPromises);

      expect(methodsCalled).toEqual(['sendMessage', 'sendPhoto', 'sendLocation']);
      expect(photoCaption).toContain('Азамат');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('client error reports', () => {
  it('keeps only known, length-capped string fields', async () => {
    const { parseClientErrorReport } = await import('./worker.js');
    expect(parseClientErrorReport(null)).toBeNull();
    expect(parseClientErrorReport({ message: '   ' })).toBeNull();
    const report = parseClientErrorReport({ message: 'x'.repeat(500), platform: 'android', extra: 'drop me', lang: 42 });
    expect(report.message).toHaveLength(300);
    expect(report.platform).toBe('android');
    expect(report.lang).toBe('');
    expect(report).not.toHaveProperty('extra');
  });

  it('builds a valid Telegram HTML alert with escaped text', async () => {
    const { buildClientErrorAlert, parseClientErrorReport } = await import('./worker.js');
    const html = buildClientErrorAlert(
      parseClientErrorReport({
        message: 'TypeError: a < b && c',
        stack: 'TypeError: a < b\n    at App (index-abc.js:1:2)',
        platform: 'web',
        version: 'de526ad',
        lang: 'ru',
        screen: '#/route/ala-archa-aksai',
        ua: 'Mozilla/5.0'
      })
    );
    assertValidTelegramHtml(html, 'client error alert');
    expect(html).toContain('a &lt; b &amp;&amp; c');
    expect(html).toContain('версия de526ad');
  });

  it('answers 400 to a non-report', async () => {
    const res = await workerDefault.fetch(
      new Request('https://api.test/api/client-errors', { method: 'POST', body: 'nope' }),
      {} as never,
      { waitUntil: () => undefined } as never
    );
    expect(res.status).toBe(400);
  });
});
