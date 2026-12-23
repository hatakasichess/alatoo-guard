import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

interface HoldSosButtonProps {
  label: string;
  /** Visible on narrow screens instead of the full label, so the header fits at 375px. */
  shortLabel?: string;
  holdingLabel: string;
  onActivate: () => void;
}

const HOLD_MS = 2000; // matches the "hold 2s" label

export function HoldSosButton({ label, shortLabel, holdingLabel, onActivate }: HoldSosButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const startRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const activatedRef = useRef(false);

  const stopHold = () => {
    setHolding(false);
    setProgress(0);
    startRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const startHold = () => {
    if (holding) return;
    activatedRef.current = false;
    setHolding(true);
    startRef.current = performance.now();

    const tick = (now: number) => {
      if (startRef.current === null) return;
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
      setProgress(pct);

      if (elapsed >= HOLD_MS && !activatedRef.current) {
        activatedRef.current = true;
        if ('vibrate' in navigator) {
          navigator.vibrate([120, 60, 200]);
        }
        stopHold();
        onActivate();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <button
      type="button"
      onPointerDown={startHold}
      onPointerUp={stopHold}
      onPointerLeave={stopHold}
      onPointerCancel={stopHold}
      // Keyboard and switch users hold Enter/Space for the same 2 seconds.
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') stopHold();
      }}
      onBlur={stopHold}
      // A long press must not open the browser's context menu or text selection on phones.
      onContextMenu={(e) => e.preventDefault()}
      // The accessible name must contain the visible text (WCAG 2.5.3): short label on phones, full on wide screens.
      aria-label={holding ? holdingLabel : shortLabel ? `${shortLabel}. ${label}` : label}
      className="on-dark keep-type btn-tactile relative overflow-hidden select-none touch-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D70015] hover:bg-[#C00013] text-white font-semibold text-xs sm:text-[13px] px-2.5 max-[359px]:px-2 sm:px-3.5 min-h-10 sm:min-h-11 ring-1 ring-inset ring-white/20 shadow-xs cursor-pointer tabular-nums"
    >
      {holding && (
        <span
          className="absolute inset-y-0 left-0 bg-white/30 transition-none"
          style={{ width: `${progress}%` }}
        />
      )}
      <ShieldAlert className="w-4 h-4 relative z-10 shrink-0" />
      <span className="relative z-10 whitespace-nowrap">
        {holding ? (
          holdingLabel
        ) : shortLabel ? (
          <>
            <span className="sm:hidden">{shortLabel}</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          label
        )}
      </span>
    </button>
  );
}
