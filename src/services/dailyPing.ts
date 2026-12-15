import { Capacitor } from '@capacitor/core';
import { API_BASE_URL } from './cloudSync';

/**
 * Tells the AlaToo Guard server, at most once a day per device, that the app was opened: only the
 * platform (web, android, ios) and the interface language. No device id, location or anything
 * else, so the server can only add one to "Android opens today". This is how the owner knows how
 * many people use the app at all, for reports to partners and grants.
 */

const STORAGE_KEY = 'alatoo_guard_ping_day';
const BISHKEK_OFFSET_MS = 6 * 3600 * 1000;

export function bishkekDay(nowMs: number): string {
  return new Date(nowMs + BISHKEK_OFFSET_MS).toISOString().slice(0, 10);
}

let inFlight = false;

export function sendDailyPing(nowMs = Date.now()): void {
  try {
    if (import.meta.env.DEV || inFlight || !navigator.onLine) return;
    if (['localhost', '127.0.0.1'].includes(window.location.hostname) && !Capacitor.isNativePlatform()) return;
    const day = bishkekDay(nowMs);
    if (localStorage.getItem(STORAGE_KEY) === day) return;
    inFlight = true;
    const lang = (localStorage.getItem('alatoo_guard_lang') ?? 'ru').slice(0, 2);
    void fetch(`${API_BASE_URL}/api/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: Capacitor.getPlatform(), lang })
    })
      .then((res) => {
        if (res.ok) localStorage.setItem(STORAGE_KEY, day);
      })
      .catch(() => {
        // offline or server down: try again next time the app opens or comes online
      })
      .finally(() => {
        inFlight = false;
      });
  } catch {
    inFlight = false;
  }
}

/** Pings now, when the phone gets internet back and when the app returns to the screen. */
export function installDailyPing(): void {
  sendDailyPing();
  window.addEventListener('online', () => sendDailyPing());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sendDailyPing();
  });
}
