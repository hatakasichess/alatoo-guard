import type {
  CommunityReportRecord,
  PendingReportRecord,
  SafetyTimerRecord
} from '../db/database';
import type { CloudReportStatus } from '../utils/reports';
import type { Language } from '../utils/geo';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'https://alatoo-guard-api.hatakasichess.workers.dev';

export interface CloudConfigResponse {
  ok: boolean;
  cloudEnabled: boolean;
  telegramConfigured: boolean;
  /** The server can also send the alarm by email (Resend is configured). */
  emailAlerts?: boolean;
  botUsername: string | null;
}

export interface CloudRescueSession {
  id: string;
  token: string;
  routeId: string;
  routeName?: string;
  hikerName: string;
  groupSize?: number;
  contactName: string;
  clothingDesc: string;
  photoDataUrl: string | null;
  status: SafetyTimerRecord['status'];
  deadlineAt: number;
  createdAt: number;
  lastLat: number | null;
  lastLon: number | null;
  lastAlt: number | null;
  lastUpdatedAt: number | null;
  telegramLinked: boolean;
  watchers?: number;
  hikerLinked?: boolean;
}

export async function getCloudConfig(): Promise<CloudConfigResponse | null> {
  if (!navigator.onLine) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/config`);
    if (!res.ok) return null;
    return (await res.json()) as CloudConfigResponse;
  } catch {
    return null;
  }
}

export async function createCloudSession(
  timer: SafetyTimerRecord,
  meta?: { routeName?: string; lang?: Language }
): Promise<{ ok: boolean; telegramLinked: boolean; invited?: boolean; serverRefused?: boolean }> {
  if (!navigator.onLine || !timer.editSecret) {
    return { ok: false, telegramLinked: false };
  }
  try {
    const res = await fetch(`${API_BASE_URL}/api/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: timer.id,
        editSecret: timer.editSecret,
        rescueToken: timer.token,
        groupToken: timer.groupToken,
        routeId: timer.routeId,
        routeName: meta?.routeName ?? timer.routeName ?? undefined,
        lang: meta?.lang ?? undefined,
        hikerName: timer.hikerName,
        groupSize: timer.groupSize,
        contactName: timer.contactName,
        contactChannel: timer.contactPhoneOrTg,
        clothingDesc: timer.clothingDesc,
        photoDataUrl: timer.photoDataUrl ?? null,
        deadlineAt: timer.deadlineAt,
        lastLat: timer.lastLat ?? null,
        lastLon: timer.lastLon ?? null,
        lastAlt: timer.lastAlt ?? null
      })
    });
    // An answer that is not a success means the server is there but did not take the timer.
    if (!res.ok) return { ok: false, telegramLinked: false, serverRefused: true };
    const data = (await res.json()) as { ok?: boolean; telegramLinked?: boolean; invited?: boolean };
    return {
      ok: Boolean(data.ok),
      telegramLinked: Boolean(data.telegramLinked),
      invited: Boolean(data.invited),
      serverRefused: !data.ok
    };
  } catch {
    // No answer at all: most often a weak signal in the mountains, so this is not called a server fault
    return { ok: false, telegramLinked: false };
  }
}

/** Code for the hiker's own bot link (`/start hk_<code>_<lang>`); null when offline or refused. */
export async function getHikerLinkCode(id: string, editSecret: string): Promise<string | null> {
  if (!navigator.onLine || !editSecret) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/sessions/${encodeURIComponent(id)}/hiker-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Edit-Secret': editSecret },
      body: '{}'
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { code?: string };
    return typeof data.code === 'string' && /^[0-9a-f]{24}$/.test(data.code) ? data.code : null;
  } catch {
    return null;
  }
}

export type TestAlertResult = 'delivered' | 'not_linked' | 'rate_limited' | 'failed';

/** Sends the contact a marked test message from the bot (see handleTestAlert in the worker). */
export async function sendTestAlert(id: string, editSecret: string): Promise<TestAlertResult> {
  if (!navigator.onLine || !editSecret) return 'failed';
  try {
    const res = await fetch(`${API_BASE_URL}/api/sessions/${encodeURIComponent(id)}/test-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Edit-Secret': editSecret },
      body: '{}'
    });
    if (res.ok) return 'delivered';
    if (res.status === 409) return 'not_linked';
    if (res.status === 429) return 'rate_limited';
    return 'failed';
  } catch {
    return 'failed';
  }
}

export async function patchCloudSession(
  id: string,
  editSecret: string,
  patch: {
    status?: SafetyTimerRecord['status'];
    deadlineAt?: number;
    lastLat?: number | null;
    lastLon?: number | null;
    lastAlt?: number | null;
  }
): Promise<boolean> {
  if (!navigator.onLine || !editSecret) return false;
  try {
    const res = await fetch(`${API_BASE_URL}/api/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Edit-Secret': editSecret
      },
      body: JSON.stringify(patch)
    });
    // 404: the server has already deleted the session, so there is nothing left to update.
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export async function getCloudRescueSession(token: string): Promise<CloudRescueSession | null> {
  const result = await lookupCloudRescueSession(token);
  return result.kind === 'found' ? result.session : null;
}

export type RescueLookup =
  | { kind: 'found'; session: CloudRescueSession }
  /** The server answered: there is no such session (closed, expired or a wrong link). */
  | { kind: 'missing' }
  /** No answer: offline, a network error or a server error. Says nothing about the hiker. */
  | { kind: 'unreachable' };

/** Like getCloudRescueSession, but tells "the server has no such session" from "no connection". */
export async function lookupCloudRescueSession(token: string): Promise<RescueLookup> {
  if (!navigator.onLine) return { kind: 'unreachable' };
  try {
    const res = await fetch(`${API_BASE_URL}/api/rescue/${encodeURIComponent(token)}`);
    if (res.status === 404) return { kind: 'missing' };
    if (!res.ok) return { kind: 'unreachable' };
    const data = (await res.json()) as { ok?: boolean; session?: CloudRescueSession };
    return data.ok && data.session ? { kind: 'found', session: data.session } : { kind: 'unreachable' };
  } catch {
    return { kind: 'unreachable' };
  }
}

export async function fetchVerifiedReports(): Promise<CommunityReportRecord[] | null> {
  if (!navigator.onLine) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/reports`);
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; reports?: CommunityReportRecord[] };
    return data.ok && Array.isArray(data.reports) ? data.reports : null;
  } catch {
    return null;
  }
}

export async function submitCommunityReport(
  report: PendingReportRecord,
  routeName?: string
): Promise<{ ok: boolean; rateLimited?: boolean; error?: string }> {
  if (!navigator.onLine) {
    return { ok: false, error: 'Offline' };
  }
  try {
    const res = await fetch(`${API_BASE_URL}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: report.id,
        routeId: report.routeId,
        routeName: routeName ?? undefined,
        type: report.type,
        lat: report.lat,
        lon: report.lon,
        elevationM: report.elevationM,
        title: report.title,
        note: report.note,
        operatorInfo: report.operatorInfo,
        authorName: report.authorName
      })
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    return {
      ok: res.ok && Boolean(data.ok),
      rateLimited: res.status === 429,
      error: data.error
    };
  } catch {
    return { ok: false, error: 'Network error' };
  }
}

export async function fetchReportStatuses(
  ids: string[]
): Promise<Record<string, CloudReportStatus> | null> {
  if (!navigator.onLine || ids.length === 0) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/reports/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids })
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      statuses?: Record<string, CloudReportStatus>;
    };
    return data.ok && data.statuses ? data.statuses : null;
  } catch {
    return null;
  }
}

export async function confirmCommunityReport(id: string): Promise<number | null> {
  if (!navigator.onLine) return null;
  try {
    const res = await fetch(`${API_BASE_URL}/api/reports/${encodeURIComponent(id)}/confirm`, {
      method: 'POST'
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; confirmations?: number };
    return data.ok && typeof data.confirmations === 'number' ? data.confirmations : null;
  } catch {
    return null;
  }
}
