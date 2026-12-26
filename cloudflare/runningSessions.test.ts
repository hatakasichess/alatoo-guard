import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cron, forget, HOUR, MIN, pass, patchTimer, setNow, sql, startTimer, START, to, setUpWorker, watch } from './testHarness';

// Sessions whose first alarm was sent by the version before the change, in the database it left behind.
setUpWorker(readFileSync(new URL('./testdata/schema-2026-12-26.sql', import.meta.url), 'utf-8'));

const FIRED = START + HOUR + MIN;
const repeatNumbers = () => to(501, 'Тревога всё ещё активна').map((m) => m.text.match(/повтор (\d) из 3/)?.[1]);

async function alarmBeforeTheUpdate(followup: { repeats: number; lastSentAt: number; ackedBy?: string }) {
  await startTimer();
  await watch(501);
  sql(`UPDATE safety_sessions SET status = 'overdue', alert_sent_at = ${FIRED}`);
  sql(`INSERT INTO rescue_alerts (id, session_id, channel, recipient, status, created_at)
       VALUES ('old', 'sess-1', 'telegram', '501', 'sent', ${FIRED})`);
  const by = followup.ackedBy ? `'${followup.ackedBy}', 'Гульнара', ${followup.lastSentAt + MIN}` : 'NULL, NULL, NULL';
  sql(`INSERT INTO alarm_followups (session_id, repeats, last_sent_at, acked_by, acked_name, acked_at)
       VALUES ('sess-1', ${followup.repeats}, ${followup.lastSentAt}, ${by})`);
  forget();
}

describe('sessions already running in production', () => {
  it('a second alarm has its own repeats', async () => {
    await alarmBeforeTheUpdate({ repeats: 0, lastSentAt: FIRED, ackedBy: '501' });
    setNow(FIRED + 10 * MIN);
    await patchTimer({ status: 'active', deadlineAt: FIRED + HOUR });
    setNow(FIRED + HOUR + MIN);
    forget();
    await cron();
    expect(to(501, 'ТРЕВОГА!')).toHaveLength(1);
    await pass(3 * HOUR);
    expect(repeatNumbers()).toEqual(['1', '2', '3']);
  });

  it('an alarm in progress goes on from where it was', async () => {
    await alarmBeforeTheUpdate({ repeats: 1, lastSentAt: FIRED + 30 * MIN });
    setNow(FIRED + 32 * MIN);
    await pass(3 * HOUR);
    expect(to(501, 'ТРЕВОГА!')).toHaveLength(0);
    expect(repeatNumbers()).toEqual(['2', '3']);
  });
});
