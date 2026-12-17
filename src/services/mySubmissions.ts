import { useEffect, useState } from 'react';
import { API_BASE_URL } from './cloudSync';

/**
 * The guide's own checks and new routes, kept only on this phone, so they can see what became of
 * them: the server erases the guide's contact once the moderator decides, so this is the only way
 * back. Statuses are asked from the server by id (a random UUID) once per app start.
 */

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface MySubmission {
  id: string;
  kind: 'check' | 'proposal';
  /** The route that was checked; for a new route, the id comes from the submission id. */
  routeId?: string;
  name: { ky: string; ru: string; en: string };
  hasTrack: boolean;
  sentAt: number;
  status: SubmissionStatus;
  decidedAt?: number | null;
}

const KEY = 'alatoo_guard_my_submissions_v1';
const MAX_ITEMS = 30;
const KEEP_MS = 365 * 24 * 3600 * 1000;
const listeners = new Set<(items: MySubmission[]) => void>();
let refreshed = false;

export function loadSubmissions(): MySubmission[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const cutoff = Date.now() - KEEP_MS;
    return (raw as MySubmission[]).filter((s) => s && typeof s.id === 'string' && s.sentAt > cutoff);
  } catch {
    return [];
  }
}

function save(items: MySubmission[]): void {
  const trimmed = [...items].sort((a, b) => b.sentAt - a.sentAt).slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed));
  } catch {
    // storage full or blocked: the list only lives for this session
  }
  listeners.forEach((l) => l(trimmed));
}

export function recordSubmission(s: Omit<MySubmission, 'sentAt' | 'status'>): void {
  save([{ ...s, sentAt: Date.now(), status: 'pending' }, ...loadSubmissions().filter((x) => x.id !== s.id)]);
}

/** Asks the server about submissions still waiting for a decision. */
export async function refreshSubmissions(force = false): Promise<void> {
  if ((refreshed && !force) || !navigator.onLine) return;
  const waiting = loadSubmissions().filter((s) => s.status === 'pending');
  if (waiting.length === 0) return;
  refreshed = true;
  try {
    const res = await fetch(`${API_BASE_URL}/api/submission-status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: waiting.map((s) => s.id) })
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      ok?: boolean;
      statuses?: Record<string, { status: SubmissionStatus; decidedAt: number | null }>;
    };
    if (!data.ok || !data.statuses) return;
    const statuses = data.statuses;
    save(
      loadSubmissions().map((s) => {
        const st = statuses[s.id];
        return st && ['pending', 'approved', 'rejected'].includes(st.status) ? { ...s, status: st.status, decidedAt: st.decidedAt } : s;
      })
    );
  } catch {
    refreshed = false;
  }
}

export function useMySubmissions(): MySubmission[] {
  const [items, setItems] = useState<MySubmission[]>(loadSubmissions);
  useEffect(() => {
    listeners.add(setItems);
    void refreshSubmissions();
    return () => {
      listeners.delete(setItems);
    };
  }, []);
  return items;
}
