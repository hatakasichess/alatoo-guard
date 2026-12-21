import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GAP_NOTICE_MS,
  RESUME_WINDOW_MS,
  clearTrackingState,
  decideResume,
  readTrackingState,
  saveTrackingState
} from './trackResume';

const START = Date.parse('2026-12-26T08:00:00+06:00');
const MIN = 60_000;

describe('decideResume', () => {
  it('does nothing when no track was being recorded', () => {
    expect(decideResume(null, null, START)).toEqual({ resume: false });
  });

  it('carries on silently after a quick reload', () => {
    const state = { sessionId: 's1', startedAt: START };
    expect(decideResume(state, START + 30 * MIN, START + 31 * MIN)).toEqual({
      resume: true,
      sessionId: 's1',
      gap: null
    });
  });

  it('reports the break from the last saved point to now', () => {
    const state = { sessionId: 's1', startedAt: START };
    const last = START + 60 * MIN;
    const now = last + 7 * MIN;
    expect(decideResume(state, last, now)).toEqual({
      resume: true,
      sessionId: 's1',
      gap: { from: last, to: now }
    });
  });

  it('counts from the start when the app closed before the first point', () => {
    const state = { sessionId: 's1', startedAt: START };
    expect(decideResume(state, null, START + GAP_NOTICE_MS)).toEqual({
      resume: true,
      sessionId: 's1',
      gap: { from: START, to: START + GAP_NOTICE_MS }
    });
  });

  it('lets an old track go: the hike is over', () => {
    const state = { sessionId: 's1', startedAt: START };
    const last = START + 3 * 3600_000;
    expect(decideResume(state, last, last + RESUME_WINDOW_MS + 1)).toEqual({ resume: false });
    expect(decideResume(state, last, last + RESUME_WINDOW_MS).resume).toBe(true);
  });

  it('does not report a negative break if the phone clock went back', () => {
    const state = { sessionId: 's1', startedAt: START };
    expect(decideResume(state, START + 10 * MIN, START + 5 * MIN)).toEqual({
      resume: true,
      sessionId: 's1',
      gap: null
    });
  });
});

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  };
}

describe('tracking state storage', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

  it('round-trips and clears', () => {
    expect(readTrackingState()).toBeNull();
    saveTrackingState({ sessionId: 'abc', startedAt: START });
    expect(readTrackingState()).toEqual({ sessionId: 'abc', startedAt: START });
    clearTrackingState();
    expect(readTrackingState()).toBeNull();
  });

  it.each(['not json', '{}', '{"sessionId":"","startedAt":1}', '{"sessionId":"a","startedAt":"x"}'])(
    'ignores a broken record %s',
    (raw) => {
      localStorage.setItem('alatoo_guard_tracking', raw);
      expect(readTrackingState()).toBeNull();
    }
  );
});
