import { useEffect, useState } from 'react';
import { API_BASE_URL } from './cloudSync';
import type { RouteCheck } from '../utils/routeCheck';

/**
 * Approved guide checks, cached on the phone so the "Checked by a guide" mark also shows offline.
 * Fetched from the server once per app start when online.
 */

const CACHE_KEY = 'alatoo_guard_route_checks_v1';
let memory: RouteCheck[] | null = null;
let fetched = false;
const listeners = new Set<(checks: RouteCheck[]) => void>();

function readCache(): RouteCheck[] {
  if (memory) return memory;
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]');
    memory = Array.isArray(raw) ? (raw as RouteCheck[]) : [];
  } catch {
    memory = [];
  }
  return memory;
}

async function refresh(): Promise<void> {
  if (fetched || !navigator.onLine) return;
  fetched = true;
  try {
    const res = await fetch(`${API_BASE_URL}/api/route-checks`);
    if (!res.ok) return;
    const data = (await res.json()) as { ok?: boolean; checks?: RouteCheck[] };
    if (!data.ok || !Array.isArray(data.checks)) return;
    memory = data.checks;
    localStorage.setItem(CACHE_KEY, JSON.stringify(data.checks));
    listeners.forEach((l) => l(data.checks!));
  } catch {
    fetched = false;
  }
}

export function useRouteChecks(): RouteCheck[] {
  const [checks, setChecks] = useState<RouteCheck[]>(readCache);
  useEffect(() => {
    listeners.add(setChecks);
    void refresh();
    return () => {
      listeners.delete(setChecks);
    };
  }, []);
  return checks;
}

export interface RouteCheckSubmission {
  routeId: string;
  routeName: string;
  guideName: string;
  guideOrg: string;
  guideContact: string;
  walkedOn: string;
  verdict: 'matches' | 'differs';
  note: string;
  consent: true;
  track?: Array<[number, number, number | null]>;
  trackKm?: number;
  nearShare?: number | null;
}

export interface RouteProposalSubmission {
  routeName: string;
  lang: 'ky' | 'ru' | 'en';
  difficulty: 'easy' | 'moderate' | 'hard';
  description: string;
  guideName: string;
  guideOrg: string;
  guideContact: string;
  walkedOn: string;
  consent: true;
  track: Array<[number, number, number | null]>;
  trackKm: number;
}

type SubmitResult = 'ok' | 'offline' | 'rate_limited' | 'error';

/** The outcome and, when it went through, the id the server gave the submission. */
export interface Submitted {
  result: SubmitResult;
  id?: string;
}

async function post(path: string, body: unknown): Promise<Submitted> {
  if (!navigator.onLine) return { result: 'offline' };
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (res.status === 429) return { result: 'rate_limited' };
    const data = (await res.json()) as { ok?: boolean; id?: string };
    return res.ok && data.ok ? { result: 'ok', id: typeof data.id === 'string' ? data.id : undefined } : { result: 'error' };
  } catch {
    return { result: 'error' };
  }
}

export function submitRouteCheck(body: RouteCheckSubmission): Promise<Submitted> {
  return post('/api/route-checks', body);
}

/** A route that is not in the app, with the guide's track as its line. */
export function submitRouteProposal(body: RouteProposalSubmission): Promise<Submitted> {
  return post('/api/route-proposals', body);
}
