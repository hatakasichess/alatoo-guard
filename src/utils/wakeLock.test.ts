import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireScreenWakeLock } from './wakeLock';

describe('acquireScreenWakeLock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('acquires wake lock, re-acquires when tab becomes visible again, and releases on cleanup', async () => {
    const visibilityListeners = new Set<() => void>();
    const docMock = {
      visibilityState: 'visible',
      addEventListener: vi.fn((type: string, cb: () => void) => {
        if (type === 'visibilitychange') visibilityListeners.add(cb);
      }),
      removeEventListener: vi.fn((type: string, cb: () => void) => {
        if (type === 'visibilitychange') visibilityListeners.delete(cb);
      })
    };

    const sentinels: Array<{
      released: boolean;
      release: ReturnType<typeof vi.fn>;
      emitRelease: () => void;
    }> = [];

    const requestMock = vi.fn(async () => {
      const listeners = new Set<() => void>();
      const sentinel = {
        released: false,
        addEventListener: (_t: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_t: string, cb: () => void) => listeners.delete(cb),
        release: vi.fn(async () => {
          sentinel.released = true;
        }),
        emitRelease: () => {
          sentinel.released = true;
          for (const cb of listeners) cb();
        }
      };
      sentinels.push(sentinel);
      return sentinel;
    });

    vi.stubGlobal('document', docMock);
    vi.stubGlobal('navigator', { wakeLock: { request: requestMock } });

    const states: boolean[] = [];
    const cleanup = acquireScreenWakeLock((active) => states.push(active));

    await Promise.resolve();
    await Promise.resolve();
    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(states[states.length - 1]).toBe(true);

    // Simulate OS releasing wake lock when app went to background, then returning to foreground
    sentinels[0].emitRelease();
    expect(states[states.length - 1]).toBe(false);

    for (const cb of visibilityListeners) cb();
    await Promise.resolve();
    await Promise.resolve();
    expect(requestMock).toHaveBeenCalledTimes(2);
    expect(states[states.length - 1]).toBe(true);

    cleanup();
    expect(sentinels[1].release).toHaveBeenCalledTimes(1);
    expect(docMock.removeEventListener).toHaveBeenCalledTimes(1);
    expect(states[states.length - 1]).toBe(false);
  });

  it('degrades gracefully when navigator.wakeLock is unavailable or rejects', async () => {
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });
    vi.stubGlobal('navigator', {});

    const states: boolean[] = [];
    const cleanupNoApi = acquireScreenWakeLock((active) => states.push(active));
    expect(states).toEqual([false]);
    expect(() => cleanupNoApi()).not.toThrow();

    vi.stubGlobal('navigator', {
      wakeLock: {
        request: vi.fn(async () => {
          throw new Error('Battery saver denied wake lock');
        })
      }
    });

    const statesRejected: boolean[] = [];
    const cleanupRejected = acquireScreenWakeLock((active) => statesRejected.push(active));
    await Promise.resolve();
    await Promise.resolve();
    expect(statesRejected).toContain(false);
    expect(() => cleanupRejected()).not.toThrow();
  });
});
