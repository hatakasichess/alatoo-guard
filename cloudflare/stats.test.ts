import { describe, expect, it } from 'vitest';
import { COUNT_KEYS, FLOOD_ALERT_AT, buildWeeklySummary, bumpCount, lastSummaryTime, maybeSendFloodAlert, maybeSendWeeklySummary } from './stats.js';
import { fakeD1 } from './testD1';

const MON_0900 = Date.UTC(2026, 11, 14, 3); // Monday 14.12, 09:00 Bishkek

describe('weekly summary', () => {
  it('is due every Monday at 09:00 Bishkek time', () => {
    expect(lastSummaryTime(MON_0900)).toBe(MON_0900);
    expect(lastSummaryTime(MON_0900 - 60_000)).toBe(MON_0900 - 7 * 24 * 3600_000);
    expect(lastSummaryTime(MON_0900 + 3 * 24 * 3600_000)).toBe(MON_0900);
  });

  it('counts last week only, skips the first run after deploy and sends once', async () => {
    const db = fakeD1({ schema: true });
    const env = { DB: db, TELEGRAM_BOT_TOKEN: 't', ADMIN_CHAT_ID: '1' };
    const sent: string[] = [];
    const send = async (_chat: string, html: string) => {
      sent.push(html);
      return true;
    };

    // Deployed on Wednesday 09.12: the first run only marks the time.
    expect(await maybeSendWeeklySummary(env, MON_0900 - 5 * 24 * 3600_000, send)).toBe(false);
    for (let i = 0; i < 3; i++) await bumpCount(db, 'timer_started', MON_0900 - 2 * 24 * 3600_000);
    await bumpCount(db, 'alarm_sent', MON_0900 - 24 * 3600_000);
    await bumpCount(db, 'alarm_no_recipient', MON_0900 - 24 * 3600_000);
    await bumpCount(db, 'timer_started', MON_0900 + 3600_000); // this week: not in the summary
    db.sqlite.exec("INSERT INTO community_reports (id, route_id, type, lat, lon, title, created_at) VALUES ('r1', 'x', 'water', 42, 74, 'Родник', 0)");

    expect(await maybeSendWeeklySummary(env, MON_0900 - 60_000, send)).toBe(false);
    expect(await maybeSendWeeklySummary(env, MON_0900 + 2 * 60_000, send)).toBe(true);
    expect(await maybeSendWeeklySummary(env, MON_0900 + 4 * 60_000, send)).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('неделя 07.12–13.12');
    expect(sent[0]).toContain('запущено 3');
    expect(sent[0]).toContain('отправлено 1, не доставлено 1 (нет получателя 1, ошибка Telegram 0)');
    expect(sent[0]).toContain('ждут проверки сейчас 1');
  });

  it('does nothing without an admin chat, and the text is valid Telegram HTML', async () => {
    const db = fakeD1({ schema: true });
    expect(await maybeSendWeeklySummary({ DB: db, TELEGRAM_BOT_TOKEN: 't' }, MON_0900, async () => true)).toBe(false);
    expect(COUNT_KEYS).toContain('digest_subscribed');
    expect(COUNT_KEYS).toContain('digest_sent');
    const text = buildWeeklySummary(
      '2026-12-07',
      '2026-12-13',
      { digest_subscribed: 4, digest_sent: 12 },
      { pendingReports: 0, botUsers: 2, activeTimers: 0 }
    );
    expect(text.replace(/<\/?b>/g, '')).not.toMatch(/[<>&]/);
    expect(text).toContain('не доставлено 0');
    expect(text).toContain('Дайджест на выходные: подписок 4, отправлено 12');
  });
});

describe('flood alert', () => {
  it('tells the owner once many senders hit the limits, again at each doubling, and anew the next day', async () => {
    const db = fakeD1({ schema: true });
    const env = { DB: db, TELEGRAM_BOT_TOKEN: 't', ADMIN_CHAT_ID: '1' };
    const sent: string[] = [];
    const send = async (_chat: string, html: string) => {
      sent.push(html);
      return true;
    };
    const blocked = async (n: number, at: number) => {
      for (let i = 0; i < n; i++) await bumpCount(db, 'rate_limited', at);
    };

    await blocked(FLOOD_ALERT_AT - 1, MON_0900);
    expect(await maybeSendFloodAlert(env, MON_0900, send)).toBe(false);
    await blocked(1, MON_0900);
    expect(await maybeSendFloodAlert(env, MON_0900, send)).toBe(true);
    expect(await maybeSendFloodAlert(env, MON_0900 + 120_000, send)).toBe(false);
    expect(sent[0]).toContain(`упёрлись ${FLOOD_ALERT_AT} адресов`);

    await blocked(FLOOD_ALERT_AT, MON_0900);
    expect(await maybeSendFloodAlert(env, MON_0900 + 240_000, send)).toBe(true);
    expect(sent[1]).toContain(`упёрлись ${2 * FLOOD_ALERT_AT} адресов`);

    const nextDay = MON_0900 + 24 * 3600_000;
    await blocked(FLOOD_ALERT_AT, nextDay);
    expect(await maybeSendFloodAlert(env, nextDay, send)).toBe(true);
    expect(sent).toHaveLength(3);

    expect(await maybeSendFloodAlert({ DB: db }, nextDay, send)).toBe(false);
  });
});
