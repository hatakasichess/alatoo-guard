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

export type AppEvent =
  | { event: 'track_started' }
  | { event: 'track_resumed' }
  | { event: 'ref'; ref: 'contact' | 'digest' | 'page' };
const REFS = ['contact', 'digest', 'page'] as const;

/**
 * Counts an event the same way, at most once a day per device: a GPS track started (a real hike)
 * or the app opened from a link that says where it came from (?ref=). Nothing else is sent.
 */
export function sendAppEvent(ev: AppEvent, nowMs = Date.now()): void {
  try {
    if (import.meta.env.DEV) return;
    if (['localhost', '127.0.0.1'].includes(window.location.hostname) && !Capacitor.isNativePlatform()) return;
    const key = `alatoo_guard_event_${ev.event === 'ref' ? `ref_${ev.ref}` : ev.event}`;
    const day = bishkekDay(nowMs);
    if (localStorage.getItem(key) === day) return;
    localStorage.setItem(key, day);
    // Hikes usually start with no signal: keep the event and send it once the phone is online.
    if (!navigator.onLine) {
      const pending = readPending();
      if (!pending.some((p) => JSON.stringify(p) === JSON.stringify(ev))) {
        localStorage.setItem(PENDING_KEY, JSON.stringify([...pending, ev]));
      }
      return;
    }
    postEvent(ev);
  } catch {
    // storage blocked: skip
  }
}

const PENDING_KEY = 'alatoo_guard_events_pending';

function readPending(): AppEvent[] {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as AppEvent[]) : [];
  } catch {
    return [];
  }
}

function flushPendingEvents(): void {
  if (!navigator.onLine) return;
  const pending = readPending();
  if (pending.length === 0) return;
  localStorage.removeItem(PENDING_KEY);
  for (const ev of pending) postEvent(ev);
}

function postEvent(ev: AppEvent): void {
  try {
    void fetch(`${API_BASE_URL}/api/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: Capacitor.getPlatform(), ...ev })
    }).catch(() => {
      // lost: these numbers are a rough guide, not worth a retry
    });
  } catch {
    // fetch unavailable: skip
  }
}

/** ?ref=contact|digest|page on the opening link: counted once, then removed from the address. */
export function readOpeningRef(url: URL): (typeof REFS)[number] | null {
  const ref = url.searchParams.get('ref');
  return REFS.find((r) => r === ref) ?? null;
}

/** Pings now, when the phone gets internet back and when the app returns to the screen. */
export function installDailyPing(): void {
  sendDailyPing();
  const url = new URL(window.location.href);
  const ref = readOpeningRef(url);
  if (ref) {
    sendAppEvent({ event: 'ref', ref });
    url.searchParams.delete('ref');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }
  flushPendingEvents();
  window.addEventListener('online', () => {
    sendDailyPing();
    flushPendingEvents();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sendDailyPing();
      flushPendingEvents();
    }
  });
}
