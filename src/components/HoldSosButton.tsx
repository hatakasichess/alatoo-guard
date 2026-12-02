import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

interface HoldSosButtonProps {
  label: string;
  holdingLabel: string;
  onActivate: () => void;
}

const HOLD_MS = 1800;

export function HoldSosButton({ label, holdingLabel, onActivate }: HoldSosButtonProps) {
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
      aria-label={label}
      className="relative overflow-hidden select-none touch-none flex items-center justify-center gap-2 rounded-xl bg-[#FF3B30] hover:bg-red-600 active:scale-[0.98] text-white font-bold text-sm px-4 min-h-11 shadow-lg shadow-red-950/60 border border-red-400/40 transition-transform cursor-pointer"
    >
      {holding && (
        <span
          className="absolute inset-y-0 left-0 bg-white/30 transition-none"
          style={{ width: `${progress}%` }}
        />
      )}
      <ShieldAlert className="w-4 h-4 relative z-10 shrink-0" />
      <span className="relative z-10 whitespace-nowrap">
        {holding ? holdingLabel : label}
      </span>
    </button>
  );
}
