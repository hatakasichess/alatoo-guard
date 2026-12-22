import { Capacitor } from '@capacitor/core';

/**
 * Safety alerts that must reach the user even when the screen is off or another app is open:
 * vibration plus a system notification.
 * - Android app: @capacitor/local-notifications (the background GPS service keeps JS running).
 * - Browser: the service worker's showNotification (works on Android Chrome, where
 *   `new Notification()` throws), falling back to `new Notification()` on desktop.
 */

const isNative = () => Capacitor.isNativePlatform();

let nativeIdCounter = Math.floor(Date.now() / 1000) % 100000;

/** Asks for notification permission. Call it from a user action (e.g. "Start track"). */
export async function requestAlertPermission(): Promise<boolean> {
  try {
    if (isNative()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return true;
      const asked = await LocalNotifications.requestPermissions();
      return asked.display === 'granted';
    }
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export interface SafetyAlert {
  /** Same tag replaces the previous notification instead of stacking up. */
  tag: string;
  title: string;
  body: string;
  vibrate?: number[];
}

export async function sendSafetyAlert(alert: SafetyAlert): Promise<void> {
  if ('vibrate' in navigator) {
    try {
      navigator.vibrate(alert.vibrate ?? [300, 120, 300, 120, 300]);
    } catch {
      // vibration blocked (no user gesture yet): the notification still goes out
    }
  }

  try {
    if (isNative()) {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      nativeIdCounter = (nativeIdCounter + 1) % 2147483647;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nativeIdCounter,
            title: alert.title,
            body: alert.body,
            group: alert.tag,
            // Shown at once, so no alarm is needed. Left at its default (true), the plugin opens the
            // "Alarms & reminders" settings on Android 12+ and shows no notification at all.
            isExactNotification: false
          }
        ]
      });
      return;
    }

    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (registration) {
      await registration.showNotification(alert.title, {
        body: alert.body,
        tag: alert.tag,
        icon: '/pwa-192x192.png',
        badge: '/favicon-32x32.png'
      });
      return;
    }
    new Notification(alert.title, { body: alert.body, tag: alert.tag, icon: '/pwa-192x192.png' });
  } catch {
    // restricted context: the in-app banner and vibration still warn the user
  }
}
