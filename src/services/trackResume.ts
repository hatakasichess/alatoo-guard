// Track recording survives the app being closed. Android can kill the app in the background
// (battery savers, low memory, a Play services restart), and a reload of the page does the same
// on the web: recording used to stop without a word. The recording is kept on the device, and
// the next start carries on with the same track and says how long it was not written.

const KEY = 'alatoo_guard_tracking';

/** A track older than this is not resumed: the hike is surely over. */
export const RESUME_WINDOW_MS = 12 * 3600 * 1000;
/** A break shorter than this is not worth a notice (a quick reload, a short GPS pause). */
export const GAP_NOTICE_MS = 2 * 60 * 1000;

export interface TrackingState {
  sessionId: string;
  startedAt: number;
}

export interface TrackGap {
  from: number;
  to: number;
}

export type ResumeDecision =
  | { resume: false }
  | { resume: true; sessionId: string; gap: TrackGap | null };

export function saveTrackingState(state: TrackingState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage blocked: the track is still recorded, only not resumed
  }
}

export function clearTrackingState(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked
  }
}

export function readTrackingState(): TrackingState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrackingState>;
    if (typeof parsed.sessionId !== 'string' || !parsed.sessionId) return null;
    if (typeof parsed.startedAt !== 'number' || !Number.isFinite(parsed.startedAt)) return null;
    return { sessionId: parsed.sessionId, startedAt: parsed.startedAt };
  } catch {
    return null;
  }
}

/**
 * Whether to carry on with a track that was being recorded when the app closed.
 * `lastPointAt` is the time of the track's last saved point, if it has any.
 */
export function decideResume(
  state: TrackingState | null,
  lastPointAt: number | null,
  nowMs: number
): ResumeDecision {
  if (!state) return { resume: false };
  const lastActivity = Math.max(state.startedAt, lastPointAt ?? 0);
  if (nowMs - lastActivity > RESUME_WINDOW_MS) return { resume: false };
  const gap = nowMs - lastActivity >= GAP_NOTICE_MS ? { from: lastActivity, to: nowMs } : null;
  return { resume: true, sessionId: state.sessionId, gap };
}
