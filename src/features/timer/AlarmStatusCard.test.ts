import { describe, expect, it } from 'vitest';
import { alarmReach } from './AlarmStatusCard';
import { looksLikePhone } from './TimerView';

describe('who gets the alarm', () => {
  const base = { syncedToCloud: true, telegramLinked: false, contactPhoneOrTg: '+996 555 123 456' };
  it('offline until the server has the timer, then Telegram, email or nobody', () => {
    expect(alarmReach({ ...base, syncedToCloud: false, telegramLinked: true }, true)).toBe('offline');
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
