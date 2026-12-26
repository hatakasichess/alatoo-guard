import { describe, expect, it } from 'vitest';
import { api, cron, forget, HOUR, MIN, pass, patchTimer, says, setNow, startTimer, START, taps, tg, to, setUpWorker, watch } from './testHarness';

const TITLES = { checked_in: 'Всё в порядке!', cancelled: 'Таймер отменён' };
const endNotices = (id: number) => [...to(id, TITLES.checked_in), ...to(id, TITLES.cancelled)];

async function connectHiker() {
  const { code } = await api('POST', '/api/sessions/sess-1/hiker-link');
  await says(777, `/start hk_${code}_ru`);
  return String(code);
}
/** The alarm went out to the contacts, then Telegram went down. */
async function alarmThenOutage(...contacts: number[]) {
  await startTimer();
  for (const id of contacts) await watch(id);
  setNow(START + HOUR + MIN);
  await cron();
  tg.fail = () => 502;
  setNow(START + HOUR + 10 * MIN);
}
async function telegramIsBack() {
  tg.fail = () => null;
  forget();
}

setUpWorker();

describe("the hiker's reminder", () => {
  it('comes after a short outage, once, and says how much time is really left', async () => {
    await startTimer();
    const code = await connectHiker();
    tg.fail = () => 502;
    setNow(START + 31 * MIN);
    await cron();
    await pass(10 * MIN);
    await telegramIsBack();
    await pass(12 * MIN); // first run at 09:43, 17 minutes before the deadline
    const reminders = to(777, 'До срока');
    expect(reminders).toHaveLength(1);
    expect(reminders[0].text).toMatch(/До срока 17 минут/);
    expect(reminders[0].text).toContain('10:00');
    expect(reminders[0].markup).toContain(`hk_ext:${code}`);
  });

  it.each([
    ['ru', '⏰ <b>До срока 30 минут.</b> Если не отметитесь до 10:00, близким уйдёт тревога.', /17 минут[^а-я]/],
    ['ky', '⏰ <b>Мөөнөткө 30 мүнөт калды.</b> 10:00 чейин белги бербесеңиз, жакындарыңызга тревога кетет.', /17 мүнөт/],
    ['en', '⏰ <b>30 minutes to your deadline.</b> If you do not check in by 10:00, your contacts get an alarm.', /17 minutes/]
  ])('%s: the usual text on time, the real number of minutes when late', async (lang, usual, late) => {
    await startTimer({ lang });
    await connectHiker();
    forget();
    setNow(START + 31 * MIN);
    await cron();
    expect(to(777).map((m) => m.text)).toEqual([usual]);

    // The next deadline, with Telegram down for its first 12 minutes.
    const deadlineAt = START + 3 * HOUR;
    await patchTimer({ status: 'active', deadlineAt });
    tg.fail = () => 502;
    setNow(deadlineAt - 29 * MIN);
    await cron();
    await pass(10 * MIN);
    await telegramIsBack();
    await pass(2 * MIN);
    expect(to(777)).toHaveLength(1);
    expect(to(777)[0].text).toMatch(late);
    expect(to(777)[0].text).toContain('12:00');
  });

  it('is not sent after the deadline', async () => {
    await startTimer();
    await connectHiker();
    tg.fail = () => 502;
    setNow(START + 31 * MIN);
    await cron();
    await pass(28 * MIN);
    await telegramIsBack();
    await pass(HOUR);
    expect(to(777, 'До срока')).toHaveLength(0);
  });

  it('is sent once by two cron runs at the same moment', async () => {
    await startTimer();
    await connectHiker();
    forget();
    setNow(START + 31 * MIN);
    await cron(2);
    await pass(10 * MIN);
    expect(to(777, 'До срока')).toHaveLength(1);
    expect(to(777, 'До срока')[0].text).toContain('До срока 30 минут');
  });

  it('is tried once when the hiker has blocked the bot', async () => {
    await startTimer();
    await connectHiker();
    tg.fail = () => 403;
    forget();
    setNow(START + 31 * MIN);
    await cron();
    await pass(20 * MIN);
    expect(tg.attempts).toEqual(['777']);
  });
});

describe('"I am back" and "cancelled" for the contacts', () => {
  it.each(['checked_in', 'cancelled'] as const)('%s in the app reaches every contact once after an outage', async (status) => {
    await alarmThenOutage(501, 502);
    await patchTimer({ status });
    await pass(20 * MIN);
    await telegramIsBack();
    await pass(HOUR);
    for (const id of [501, 502]) {
      expect(endNotices(id)).toHaveLength(1);
      expect(endNotices(id)[0].text).toContain(TITLES[status]);
      expect(endNotices(id)[0].text).toContain('Айбек Тестов');
      expect(endNotices(id)[0].text).toContain('Ала-Арча');
    }
  });

  it('works for the "I am back" button in the bot too', async () => {
    await startTimer();
    await watch(501);
    const code = await connectHiker();
    setNow(START + HOUR + MIN);
    await cron();
    tg.fail = (id) => (id === '501' ? 502 : null);
    await taps(777, `hk_in:${code}`);
    await telegramIsBack();
    await pass(20 * MIN);
    expect(endNotices(501)).toHaveLength(1);
  });

  it('is sent again only to the contact who missed it', async () => {
    await alarmThenOutage(501, 502);
    tg.fail = (id) => (id === '502' ? 502 : null);
    forget();
    await patchTimer({ status: 'checked_in' });
    expect(endNotices(501)).toHaveLength(1);
    await pass(10 * MIN);
    tg.fail = () => null;
    await pass(20 * MIN);
    expect(endNotices(501)).toHaveLength(1);
    expect(endNotices(502)).toHaveLength(1);
  });

  it('is sent once by two cron runs at the same moment', async () => {
    await alarmThenOutage(501);
    await patchTimer({ status: 'checked_in' });
    await telegramIsBack();
    setNow(Date.now() + 2 * MIN);
    await cron(2);
    await pass(10 * MIN);
    expect(endNotices(501)).toHaveLength(1);
  });

  it('is still delivered after 5 hours', async () => {
    await alarmThenOutage(501);
    await patchTimer({ status: 'checked_in' });
    await pass(5 * HOUR);
    await telegramIsBack();
    await pass(10 * MIN);
    expect(endNotices(501)).toHaveLength(1);
  });

  it('is dropped after 6 hours', async () => {
    await alarmThenOutage(501);
    await patchTimer({ status: 'checked_in' });
    await pass(8 * HOUR);
    await telegramIsBack();
    await pass(HOUR);
    expect(tg.sent).toHaveLength(0);
  });

  it('is dropped when the hiker has started the timer again', async () => {
    await alarmThenOutage(501);
    await patchTimer({ status: 'checked_in' });
    await patchTimer({ status: 'active', deadlineAt: Date.now() + 3 * HOUR });
    await telegramIsBack();
    await pass(HOUR);
    expect(endNotices(501)).toHaveLength(0);
  });

  it("keeps the organizer's surname from people who joined with the group link", async () => {
    await startTimer({ groupSize: 4, groupToken: 'group-token-1' });
    await says(601, '/start watch_group-token-1_ru');
    tg.fail = () => 502;
    await patchTimer({ status: 'cancelled' });
    await telegramIsBack();
    await pass(20 * MIN);
    expect(endNotices(601)).toHaveLength(1);
    expect(endNotices(601)[0].text + endNotices(601)[0].markup).not.toMatch(/Тестов|rescue/);
  });

  it('is not tried again for a contact who has blocked the bot', async () => {
    await alarmThenOutage(501);
    tg.fail = () => 403;
    forget();
    await patchTimer({ status: 'checked_in' });
    await pass(HOUR);
    expect(tg.attempts).toEqual(['501']);
  });

  it('is sent once when Telegram works', async () => {
    await startTimer();
    await watch(501);
    forget();
    await patchTimer({ status: 'checked_in' });
    await patchTimer({ status: 'checked_in' });
    await pass(HOUR);
    expect(endNotices(501)).toHaveLength(1);
  });
});
