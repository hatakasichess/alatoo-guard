import { describe, expect, it } from 'vitest';
import { alarmReach } from './AlarmStatusCard';
import { defaultDeadlineMs, isNightDeadline, looksLikePhone, timerPatchFromRemote } from './TimerView';
import type { SafetyTimerRecord } from '../../db/database';

describe('who gets the alarm', () => {
  const base = { syncedToCloud: true, telegramLinked: false, contactPhoneOrTg: '+996 555 123 456' };
  it('offline until the server has the timer, then Telegram, email or nobody', () => {
    expect(alarmReach({ ...base, syncedToCloud: false, telegramLinked: true }, true)).toBe('offline');
    expect(alarmReach({ ...base, syncedToCloud: false, serverRefused: true }, true)).toBe('server_down');
    expect(alarmReach({ ...base, telegramLinked: true }, false)).toBe('telegram');
    expect(alarmReach({ ...base, contactPhoneOrTg: ' mom@example.kg ' }, true)).toBe('email');
    expect(alarmReach({ ...base, contactPhoneOrTg: 'mom@example.kg' }, false)).toBe('nobody');
    expect(alarmReach(base, true)).toBe('nobody');
    expect(alarmReach({ ...base, contactPhoneOrTg: '@aidana' }, true)).toBe('nobody');
  });

  it('recognises phone numbers in the contact field', () => {
    expect(looksLikePhone('+996 555 123 456')).toBe(true);
    expect(looksLikePhone('0(555) 12-34-56')).toBe(true);
    expect(looksLikePhone('@aidana')).toBe(false);
    expect(looksLikePhone('mom@example.kg')).toBe(false);
    expect(looksLikePhone('555')).toBe(false);
    expect(looksLikePhone('')).toBe(false);
  });
});

describe('syncing the timer from the server', () => {
  const local = { id: 't', status: 'active', deadlineAt: 1000, telegramLinked: true, watchers: 1 } as SafetyTimerRecord;
  const remote = { telegramLinked: true, watchers: 1, hikerLinked: false, status: 'active' as const, deadlineAt: 1000 };

  it('nothing changed: no update', () => {
    expect(timerPatchFromRemote(local, remote)).toBeNull();
    // An older server without the new fields
    expect(timerPatchFromRemote(local, { telegramLinked: true, status: 'active', deadlineAt: 1000 })).toBeNull();
  });

  it('picks up more contacts, the hiker link, Telegram check-ins and extensions', () => {
    expect(timerPatchFromRemote(local, { ...remote, watchers: 2 })).toMatchObject({ watchers: 2 });
    expect(timerPatchFromRemote(local, { ...remote, hikerLinked: true })).toMatchObject({ hikerLinked: true });
    expect(timerPatchFromRemote(local, { ...remote, status: 'checked_in' })).toMatchObject({ status: 'checked_in' });
    expect(timerPatchFromRemote(local, { ...remote, deadlineAt: 4600 })).toMatchObject({ deadlineAt: 4600, status: 'active' });
    // A shorter deadline on the server (an old request arriving late) does not shorten the local one.
    expect(timerPatchFromRemote(local, { ...remote, deadlineAt: 500 })).toBeNull();
    // The server says "overdue" on its own once the time passes: the app already knows.
    expect(timerPatchFromRemote(local, { ...remote, status: 'overdue' })).toBeNull();
  });
});

describe('night deadline', () => {
  it('00:00 to 05:59 Bishkek time counts as night', () => {
    const bishkek = (h: number, m = 0) => Date.UTC(2026, 11, 15, h - 6, m);
    expect(isNightDeadline(bishkek(0))).toBe(true);
    expect(isNightDeadline(bishkek(5, 59))).toBe(true);
    expect(isNightDeadline(bishkek(6))).toBe(false);
    expect(isNightDeadline(bishkek(23, 59))).toBe(false);
    expect(isNightDeadline(Number.NaN)).toBe(false);
  });
});

describe('suggested return time', () => {
  const bishkek = (day: number, h: number, m = 0) => Date.UTC(2026, 11, day, h - 6, m);
  it('is 5 hours ahead in the daytime, rounded to 5 minutes', () => {
    expect(defaultDeadlineMs(bishkek(19, 9, 2))).toBe(bishkek(19, 14, 5));
  });
  it('moves to 23:30 rather than suggest a night deadline', () => {
    expect(defaultDeadlineMs(bishkek(19, 19, 40))).toBe(bishkek(19, 23, 30));
    expect(isNightDeadline(defaultDeadlineMs(bishkek(19, 20, 0)))).toBe(false);
  });
  it('keeps 5 hours when the evening is too close', () => {
    expect(defaultDeadlineMs(bishkek(19, 22, 0))).toBe(bishkek(20, 3, 0));
  });
});
