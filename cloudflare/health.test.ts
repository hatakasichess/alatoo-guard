import { describe, expect, it } from 'vitest';
import { assessHealth, CRON_STALE_MS } from './health.js';

const NOW = Date.UTC(2026, 11, 15, 9);
const goodCron = { at: NOW - 60_000, ok: 1, error: null };
const goodWebhook = { url: 'https://example.workers.dev/api/telegram/webhook', pending_update_count: 0 };

describe('health verdict', () => {
  it('is fine when the cron ran recently, the database answers and the webhook works', () => {
    const h = assessHealth({ nowMs: NOW, cron: goodCron, dbOk: true, botConfigured: true, webhook: goodWebhook });
    expect(h).toMatchObject({ ok: true, problems: [], cron: { lastRunAgeSec: 60, lastRunOk: true } });
  });

  it('flags a stale, failed or missing cron run', () => {
    const base = { nowMs: NOW, dbOk: true, botConfigured: false, webhook: null };
    expect(assessHealth({ ...base, cron: { ...goodCron, at: NOW - CRON_STALE_MS - 1 } }).problems).toEqual(['cron_stale']);
    expect(assessHealth({ ...base, cron: { ...goodCron, ok: 0, error: 'D1 down' } }).problems).toEqual(['cron_failed']);
    expect(assessHealth({ ...base, cron: null }).problems).toEqual(['cron_never_ran']);
    expect(assessHealth({ ...base, cron: null, dbOk: false }).problems).toContain('database_unavailable');
  });

  it('flags Telegram problems only when a bot is configured', () => {
    const base = { nowMs: NOW, cron: goodCron, dbOk: true, botConfigured: true };
    expect(assessHealth({ ...base, webhook: null }).problems).toEqual(['telegram_unreachable']);
    expect(assessHealth({ ...base, webhook: { url: '' } }).problems).toEqual(['telegram_webhook_missing']);
    const recentError = { ...goodWebhook, last_error_date: NOW / 1000 - 120, last_error_message: 'Wrong response: 500' };
    expect(assessHealth({ ...base, webhook: recentError }).problems).toEqual(['telegram_webhook_errors']);
    const oldError = { ...recentError, last_error_date: NOW / 1000 - 3 * 3600 };
    expect(assessHealth({ ...base, webhook: oldError }).ok).toBe(true);
    expect(assessHealth({ ...base, botConfigured: false, webhook: null }).telegram).toBeNull();
  });
});
