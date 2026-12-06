import { describe, expect, it } from 'vitest';
import {
  BOT_I18N,
  BOT_PROFILE_SPECS,
  buildLocationReplyMessage,
  buildMainMenuMarkup,
  buildOverdueReplyMarkup,
  buildOverdueTelegramAlert,
  buildWelcomeMessage,
  formatDMS,
  normalizeLang,
  parseTelegramHandleInput,
  parseWatchPayload,
  resolveRouteLabel
} from './worker.js';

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
    expect(menu.inline_keyboard[2].map((b) => b.callback_data)).toEqual(['lang:ky', 'lang:ru', 'lang:en']);
  });

  it('keeps Telegram BotFather shortDescriptions <= 120 chars and descriptions <= 512 chars', () => {
    for (const [langCode, text] of Object.entries(BOT_PROFILE_SPECS.shortDescriptions)) {
      expect(text.length, `shortDescription for "${langCode}" too long`).toBeLessThanOrEqual(120);
    }
    for (const [langCode, text] of Object.entries(BOT_PROFILE_SPECS.descriptions)) {
      expect(text.length, `description for "${langCode}" too long`).toBeLessThanOrEqual(512);
    }
  });
});
