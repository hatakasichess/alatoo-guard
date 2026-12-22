import { afterEach, describe, expect, it, vi } from 'vitest';

const schedule = vi.fn(async () => ({ notifications: [] }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { schedule } }));

import { sendSafetyAlert } from './alerts';

afterEach(() => schedule.mockClear());

describe('safety alerts in the Android app', () => {
  it('are shown at once and never ask for the exact alarm permission', async () => {
    await sendSafetyAlert({ tag: 'alatoo-off-trail', title: 'Вы сошли с тропы', body: 'До трека 200 м' });
    expect(schedule).toHaveBeenCalledTimes(1);
    const [{ notifications }] = schedule.mock.calls[0] as unknown as [{ notifications: Record<string, unknown>[] }];
    // true (the plugin's default) opens a settings screen instead of the notification
    expect(notifications[0].isExactNotification).toBe(false);
    expect(notifications[0].schedule).toBeUndefined();
    expect(notifications[0].title).toBe('Вы сошли с тропы');
  });
});
