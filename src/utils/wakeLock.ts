interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Acquires Screen Wake Lock while an emergency view is active and re-acquires when returning
 * to the foreground. Safely degrades to a no-op when unsupported or rejected by browser policy.
 */
export function acquireScreenWakeLock(onStateChange?: (active: boolean) => void): () => void {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') {
    onStateChange?.(false);
    return () => {};
  }

  const nav = navigator as Navigator & NavigatorWithWakeLock;
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
    onStateChange?.(false);
    return () => {};
  }

  let disposed = false;
  let sentinel: WakeLockSentinelLike | null = null;

  const handleSentinelRelease = () => {
    sentinel = null;
    if (!disposed) {
      onStateChange?.(false);
    }
  };

  const requestLock = async () => {
    if (disposed || document.visibilityState === 'hidden') return;
    if (sentinel && !sentinel.released) return;
    try {
      const nextSentinel = await nav.wakeLock!.request('screen');
      if (disposed) {
        void nextSentinel.release().catch(() => {});
        return;
      }
      sentinel = nextSentinel;
      sentinel.addEventListener?.('release', handleSentinelRelease);
      onStateChange?.(true);
    } catch {
      if (!disposed) {
        onStateChange?.(false);
      }
    }
  };

  const handleVisibilityChange = () => {
    if (!disposed && document.visibilityState === 'visible' && (!sentinel || sentinel.released)) {
      void requestLock();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  void requestLock();

  return () => {
    disposed = true;
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    const activeSentinel = sentinel;
    sentinel = null;
    if (activeSentinel) {
      activeSentinel.removeEventListener?.('release', handleSentinelRelease);
      void activeSentinel.release().catch(() => {});
    }
    onStateChange?.(false);
  };
}
