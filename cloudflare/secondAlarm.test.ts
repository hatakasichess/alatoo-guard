import { describe, expect, it } from 'vitest';
import { beforeNextUpdate, cron, forget, HOUR, MIN, pass, patchTimer, says, setNow, sql, startTimer, START, taps, tg, to, setUpWorker, watch, api } from './testHarness';

const ALARM = 'ТРЕВОГА!';
const REPEAT = 'Тревога всё ещё активна';
const ACK = 'ack:rescue-token-1';
const repeatNumbers = (id: number) => to(id, REPEAT).map((m) => m.text.match(/повтор (\d) из 3/)?.[1]);

/** Late by a minute: the first alarm goes out to everyone watching. */
async function firstAlarm(...contacts: number[]) {
  await startTimer();
  for (const id of contacts) await watch(id);
  setNow(START + HOUR + MIN);
  forget();
  await cron();
}
/** "+1 hour" in the app after the alarm; returns the new deadline. */
async function extend() {
  const deadlineAt = Date.now() + HOUR;
  await patchTimer({ status: 'active', deadlineAt });
  return deadlineAt;
}
async function lateAgain(deadline: number) {
  setNow(deadline + MIN);
  forget();
  await cron();
}

setUpWorker();

describe('the alarm after an extended deadline', () => {
  it('is repeated although a contact answered the first one', async () => {
    await firstAlarm(501, 502);
    await taps(501, ACK, 'Гульнара');
    await lateAgain(await extend());
    expect(to(501, ALARM)).toHaveLength(1);
    expect(to(502, ALARM)).toHaveLength(1);
    await pass(4 * HOUR);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
    expect(repeatNumbers(502)).toEqual(['1', '2', '3']);
  });

  it('gets its own three repeats when the first alarm used up all of them', async () => {
    await firstAlarm(501);
    await pass(3 * HOUR);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
    await lateAgain(await extend());
    await pass(3 * HOUR);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
  });

  it('starts counting 30 minutes from itself, not from the first alarm', async () => {
    await firstAlarm(501);
    await lateAgain(await extend());
    expect(to(501, REPEAT)).toHaveLength(0);
    await pass(28 * MIN);
    expect(to(501, REPEAT)).toHaveLength(0);
    await pass(4 * MIN);
    expect(repeatNumbers(501)).toEqual(['1']);
  });

  it('can be answered: the others are told and the repeats stop', async () => {
    await firstAlarm(501, 502);
    await taps(501, ACK, 'Гульнара');
    await lateAgain(await extend());
    forget();
    await taps(502, ACK, 'Азамат');
    expect(to(501, 'в курсе тревоги').map((m) => m.text).join()).toContain('Азамат');
    expect(to(502, 'Повторов тревоги больше не будет')).toHaveLength(1);
    await pass(3 * HOUR);
    expect(to(501, REPEAT)).toHaveLength(0);
    forget();
    await taps(501, ACK, 'Гульнара');
    expect(tg.toasts.join()).toContain('Уже в курсе: Азамат');
  });

  it('works the same way the third time', async () => {
    await firstAlarm(501);
    await taps(501, ACK);
    await lateAgain(await extend());
    await taps(501, ACK);
    await lateAgain(await extend());
    expect(to(501, ALARM)).toHaveLength(1);
    await pass(3 * HOUR);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
  });
});

describe('Telegram fails at the second deadline', () => {
  it('delivers the alarm itself, once, when Telegram is back', async () => {
    await firstAlarm(501);
    const deadline = await extend();
    tg.fail = () => 502;
    await lateAgain(deadline);
    await pass(44 * MIN);
    expect(tg.sent).toHaveLength(0);

    tg.fail = () => null;
    await pass(20 * MIN);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(to(501, ALARM)[0].markup).toContain(ACK);
    expect(to(501, REPEAT)).toHaveLength(0); // a "still active" message before the alarm makes no sense
    await pass(3 * HOUR);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
  });

  it('tries again only for the contact who did not get it', async () => {
    await firstAlarm(501, 502);
    const deadline = await extend();
    tg.fail = (id) => (id === '502' ? 502 : null);
    await lateAgain(deadline);
    await pass(10 * MIN);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(to(502)).toHaveLength(0);
    tg.fail = () => null;
    await pass(10 * MIN);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(to(502, ALARM)).toHaveLength(1);
  });

  it('tells the hiker once their contacts have got it, as after the first alarm', async () => {
    await startTimer();
    await watch(501);
    const { code } = await api('POST', '/api/sessions/sess-1/hiker-link');
    await says(777, `/start hk_${code}_ru`);
    setNow(START + HOUR + MIN);
    await cron();
    expect(to(777, 'близким отправлена тревога')).toHaveLength(1);

    const deadline = await extend();
    tg.fail = () => 502;
    await lateAgain(deadline);
    tg.fail = () => null;
    await pass(10 * MIN);
    expect(to(777, 'близким отправлена тревога')).toHaveLength(1);
  });
});

describe('a position from the phone at the same moment as another change', () => {
  it('a position that arrives while the cron sends the alarm does not raise it again', async () => {
    await startTimer();
    await watch(501);
    setNow(START + HOUR + MIN);
    forget();
    beforeNextUpdate(cron);
    await patchTimer({ lastLat: 42.55, lastLon: 74.5 });
    expect(to(501, ALARM)).toHaveLength(1);
    await taps(501, ACK);
    await pass(3 * HOUR);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(to(501, REPEAT)).toHaveLength(0);
    expect(sql('SELECT status, last_lat FROM safety_sessions')).toEqual([{ status: 'overdue', last_lat: 42.55 }]);
  });

  it('a position that crosses "I am back" does not start the timer again', async () => {
    await startTimer();
    await watch(501);
    const { code } = await api('POST', '/api/sessions/sess-1/hiker-link');
    await says(777, `/start hk_${code}_ru`);
    setNow(START + 50 * MIN);
    beforeNextUpdate(() => taps(777, `hk_in:${code}`));
    await patchTimer({ lastLat: 42.55, lastLon: 74.5 });
    expect(sql('SELECT status FROM safety_sessions')).toEqual([{ status: 'checked_in' }]);
    await pass(2 * HOUR);
    expect(to(501, ALARM)).toHaveLength(0);
  });
});

describe('one alarm at a time', () => {
  it('a late delivery to one contact does not undo the answer of another', async () => {
    await startTimer();
    await watch(501);
    await watch(502);
    setNow(START + HOUR + MIN);
    tg.fail = (id) => (id === '502' ? 502 : null);
    forget();
    await cron();
    await taps(501, ACK, 'Гульнара');
    tg.fail = () => null;
    await pass(3 * HOUR);
    expect(to(502, ALARM)).toHaveLength(1);
    expect(to(501, REPEAT)).toHaveLength(0);
    expect(to(502, REPEAT)).toHaveLength(0);
  });

  it('a late delivery to one contact does not restart the repeats of another', async () => {
    await startTimer();
    await watch(501);
    await watch(502);
    setNow(START + HOUR + MIN);
    tg.fail = (id) => (id === '502' ? 502 : null);
    forget();
    await cron();
    await pass(70 * MIN);
    expect(repeatNumbers(501)).toEqual(['1', '2']);
    tg.fail = () => null;
    await pass(4 * HOUR);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
  });

  it('a position sent by the phone during the alarm does not undo the answer', async () => {
    await firstAlarm(501);
    await taps(501, ACK);
    await patchTimer({ lastLat: 42.55, lastLon: 74.5 });
    await pass(3 * HOUR);
    expect(to(501, REPEAT)).toHaveLength(0);
  });

  it('extending before the deadline gives one alarm with three repeats', async () => {
    await startTimer();
    await watch(501);
    setNow(START + 50 * MIN);
    await lateAgain(await extend());
    await pass(4 * HOUR);
    expect(to(501, ALARM)).toHaveLength(1);
    expect(repeatNumbers(501)).toEqual(['1', '2', '3']);
  });

  it('the log of sent alarms keeps the first one', async () => {
    await firstAlarm(501);
    await lateAgain(await extend());
    expect(sql("SELECT recipient, status, created_at FROM rescue_alerts WHERE channel = 'telegram' ORDER BY created_at")).toEqual([
      { recipient: '501', status: 'sent', created_at: START + HOUR + MIN },
      { recipient: '501', status: 'sent', created_at: START + 2 * HOUR + 2 * MIN }
    ]);
  });
});
