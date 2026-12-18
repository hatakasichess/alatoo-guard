import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MountainRoute } from '../../data/routes';
import { loadSubmissions, recordSubmission, refreshSubmissions } from '../../services/mySubmissions';
import { describeSubmission } from './MySubmissions';
import { MY_SUBMISSIONS_TEXT } from './mySubmissionsText';

const tx = MY_SUBMISSIONS_TEXT.ru;
const P = 'ab12cd34-0000-4000-8000-000000000001';
const C = 'cc12cd34-0000-4000-8000-000000000002';

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('navigator', { onLine: true });
});

describe('my submissions', () => {
  it('keeps what was sent, newest first, and asks the server about the waiting ones', async () => {
    recordSubmission({ id: C, kind: 'check', routeId: 'kegeti-waterfall-easy', name: { ky: 'К', ru: 'Кегети', en: 'K' }, hasTrack: true });
    recordSubmission({ id: P, kind: 'proposal', name: { ky: 'Т', ru: 'Тест', en: 'T' }, hasTrack: true });
    expect(loadSubmissions().map((s) => [s.id, s.status])).toEqual([
      [P, 'pending'],
      [C, 'pending']
    ]);
    const fetchMock = vi.fn(async () => Response.json({ ok: true, statuses: { [P]: { kind: 'proposal', status: 'approved', decidedAt: 5 } } }));
    vi.stubGlobal('fetch', fetchMock);
    await refreshSubmissions(true);
    expect(JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ ids: [P, C] });
    expect(loadSubmissions().map((s) => [s.id, s.status])).toEqual([
      [P, 'approved'],
      [C, 'pending']
    ]);
  });

  it('counts one the server no longer knows as rejected, but not one sent a moment ago', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-11-01T00:00:00Z') });
    recordSubmission({ id: C, kind: 'check', routeId: 'kegeti-waterfall-easy', name: { ky: 'К', ru: 'Кегети', en: 'K' }, hasTrack: false });
    vi.setSystemTime(Date.parse('2026-12-18T00:00:00Z'));
    recordSubmission({ id: P, kind: 'proposal', name: { ky: 'Т', ru: 'Тест', en: 'T' }, hasTrack: true });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: true, statuses: {} })));
    await refreshSubmissions(true);
    vi.useRealTimers();
    expect(loadSubmissions().map((s) => [s.id, s.status])).toEqual([
      [P, 'pending'],
      [C, 'rejected']
    ]);
  });

  it('says what became of each one', () => {
    const base = { name: { ky: '', ru: '', en: '' }, sentAt: 1 };
    const routes = [
      { id: `guide-${P.slice(0, 8)}` },
      { id: 'kegeti-waterfall-easy', guideTrack: { guideName: 'А', walkedOn: '2026-12-10', checkId: C } }
    ] as unknown as MountainRoute[];
    const d = (s: object, rs = routes) => describeSubmission({ ...base, ...s } as never, rs, tx).text;
    expect(d({ id: P, kind: 'proposal', hasTrack: true, status: 'pending' })).toBe(tx.pending);
    expect(d({ id: P, kind: 'proposal', hasTrack: true, status: 'rejected' })).toBe(tx.rejected);
    expect(d({ id: P, kind: 'proposal', hasTrack: true, status: 'approved' })).toBe(tx.proposalLive);
    expect(d({ id: P, kind: 'proposal', hasTrack: true, status: 'approved' }, [])).toBe(tx.proposalWaiting);
    expect(d({ id: C, kind: 'check', routeId: 'kegeti-waterfall-easy', hasTrack: true, status: 'approved' })).toBe(tx.checkTrackLive);
    expect(d({ id: C, kind: 'check', routeId: 'kegeti-waterfall-easy', hasTrack: true, status: 'approved' }, [])).toBe(tx.checkTrackWaiting);
    expect(d({ id: C, kind: 'check', routeId: 'kegeti-waterfall-easy', hasTrack: false, status: 'approved' })).toBe(tx.checkPublished);
  });
});
