import { useEffect, useState } from 'react';
import { Compass, Navigation } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import { arrowRotation, headingFromOrientation } from '../../utils/compass';
import { bearingToCardinal, calculateBearing, formatDistance, haversineMeters, type Language } from '../../utils/geo';

type OrientationEventWithCompass = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Device compass heading; iOS needs a tap to allow it (needsPermission). */
function useCompassHeading() {
  const [heading, setHeading] = useState<number | null>(null);
  const ctor = (typeof window !== 'undefined' ? window.DeviceOrientationEvent : undefined) as
    | (typeof DeviceOrientationEvent & OrientationPermission)
    | undefined;
  // iOS needs a tap before it sends orientation events; other browsers start right away.
  const [canAsk, setCanAsk] = useState(typeof ctor?.requestPermission === 'function');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ctor) return;
    const onOrientation = (e: Event) => {
      const h = headingFromOrientation(e as OrientationEventWithCompass);
      if (h !== null) setHeading(Math.round(h));
    };
    // Android gives a north-referenced heading only in deviceorientationabsolute
    window.addEventListener('deviceorientationabsolute', onOrientation);
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation);
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [attempt, ctor]);

  const requestPermission = async () => {
    try {
      const res = await ctor?.requestPermission?.();
      if (res === 'granted') {
        setCanAsk(false);
        setAttempt((n) => n + 1);
      }
    } catch {
      // denied or not a user gesture: stay north-up
    }
  };

  return { heading, needsPermission: canAsk, requestPermission };
}

/**
 * Direction and straight-line distance back to where the walk started: the first point of the
 * recorded track, or the route's trailhead. Works offline (GPS + compass only).
 */
export function BackToStart({
  fix,
  trackStart,
  trailhead,
  lang,
  t
}: {
  fix: LiveGpsFix;
  trackStart: { lat: number; lon: number } | null;
  trailhead: { lat: number; lon: number };
  lang: Language;
  t: TranslationDict['safety'];
}) {
  const { heading, needsPermission, requestPermission } = useCompassHeading();
  const target = trackStart ?? trailhead;
  const distanceM = haversineMeters(fix.lat, fix.lon, target.lat, target.lon);
  if (distanceM < 30) return null;
  const bearing = calculateBearing(fix.lat, fix.lon, target.lat, target.lon);
  const rotation = arrowRotation(bearing, heading);

  return (
    <div className="rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.08] p-3">
      <div className="flex items-center gap-3">
        <div
          className="h-14 w-14 shrink-0 rounded-full bg-sky-500/10 ring-1 ring-sky-400/30 flex items-center justify-center"
          aria-hidden="true"
        >
          {/* lucide Navigation points to 45°, so subtract it */}
          <Navigation
            className="w-7 h-7 text-sky-300 fill-sky-300/20 transition-transform duration-300"
            style={{ transform: `rotate(${rotation - 45}deg)` }}
          />
        </div>
        <div className="min-w-0 text-xs">
          <div className="font-semibold text-white">
            {t.backToStartTitle} · {trackStart ? t.backToStartTrack : t.backToStartTrailhead}
          </div>
          <div className="text-slate-200 mt-0.5 tabular-nums">
            {formatDistance(distanceM, lang)} · {Math.round(bearing)}° {bearingToCardinal(bearing, lang)}
          </div>
          <div className="text-slate-400 mt-0.5 flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            {heading !== null ? t.compassOn : t.compassNorthUp}
          </div>
        </div>
      </div>
      <p className="text-[11px] text-amber-200/90 mt-2 leading-relaxed">{t.backToStartHint}</p>
      {needsPermission && heading === null && (
        <button
          type="button"
          onClick={() => void requestPermission()}
          className="btn-tactile mt-2 min-h-10 w-full rounded-lg bg-white/[0.06] ring-1 ring-inset ring-white/[0.1] text-xs font-semibold text-slate-100 cursor-pointer"
        >
          {t.compassEnable}
        </button>
      )}
    </div>
  );
}
