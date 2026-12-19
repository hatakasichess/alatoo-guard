import { db, type SafetyTimerRecord, type TimerCloudChange } from '../db/database';
import { patchCloudSession } from './cloudSync';

/**
 * "I am back", "+1 hour" and cancel must reach the server, or the contact gets an alarm for a
 * hiker who is safe (or none at the new deadline). The change is saved as pending first, so it
 * survives the app being closed, and sent again whenever the phone is online.
 */
export async function sendTimerChange(timer: SafetyTimerRecord, change: TimerCloudChange): Promise<boolean> {
  // Never reached the server: the first upload carries the current state instead.
  if (!timer.syncedToCloud || !timer.editSecret) return true;
  await db.transaction('rw', db.safetyTimers, async () => {
    const fresh = await db.safetyTimers.get(timer.id);
    await db.safetyTimers.update(timer.id, { cloudPending: mergeTimerChange(fresh?.cloudPending, change) });
  });
  return flushTimerChange(timer.id);
}

export function mergeTimerChange(pending: TimerCloudChange | undefined, change: TimerCloudChange): TimerCloudChange {
  return { ...pending, ...change };
}

async function flushTimerChange(id: string): Promise<boolean> {
  const timer = await db.safetyTimers.get(id);
  if (!timer?.cloudPending) return true;
  if (!timer.editSecret) {
    await db.safetyTimers.update(id, { cloudPending: undefined });
    return true;
  }
  const sent = timer.cloudPending;
  if (!(await patchCloudSession(id, timer.editSecret, sent))) return false;
  // Clear only what was sent: a change made in the meantime stays pending.
  await db.transaction('rw', db.safetyTimers, async () => {
    const now = await db.safetyTimers.get(id);
    if (now && JSON.stringify(now.cloudPending) === JSON.stringify(sent)) {
      await db.safetyTimers.update(id, { cloudPending: undefined });
    }
  });
  return true;
}

/** Fired on window after pending changes reached the server, so the timer screen can update. */
export const TIMERS_CHANGED_EVENT = 'alatoo:timers-changed';

/** Sends every pending change; true if any was delivered. */
export async function flushPendingTimerChanges(): Promise<boolean> {
  if (!navigator.onLine) return false;
  const pending = (await db.safetyTimers.toArray()).filter((t) => t.cloudPending);
  let delivered = false;
  for (const timer of pending) {
    if (await flushTimerChange(timer.id)) delivered = true;
  }
  if (delivered) window.dispatchEvent(new Event(TIMERS_CHANGED_EVENT));
  return delivered;
}
