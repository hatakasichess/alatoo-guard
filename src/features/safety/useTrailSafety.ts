import { useEffect, useRef, useState } from 'react';
import type { MountainRoute } from '../../data/routes';
import type { TranslationDict } from '../../i18n/translations';
import { sendSafetyAlert } from '../../services/alerts';
import type { LiveGpsFix } from '../../types/gps';
import {
  bearingToCardinal,
  calculateBearing,
  formatDistance,
  type Language
} from '../../utils/geo';
import { trailPosition } from '../../utils/noTrail';
import {
  computeSunsetMs,
  estimateReturnHours,
  INITIAL_OFF_TRAIL_STATE,
  isLoopTrack,
  MONITOR_RADIUS_M,
  nextOffTrailState,
  trackProgress,
  turnBackStatus,
  type OffTrailState,
  type TurnBackLevel
} from '../../utils/trailSafety';

export interface OffTrailInfo {
  distanceM: number;
  bearingDeg: number;
}

export interface TurnBackInfo {
  level: Exclude<TurnBackLevel, 'ok'>;
  turnBackAtMs: number;
  sunsetMs: number;
  /** The sun has already set: different advice (don't push on, stay put if the trail is not visible). */
  afterSunset: boolean;
}

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

/** 20 or 10 when the battery is at or below that level and not charging, otherwise null. */
export function lowBatteryThreshold(pct: number, charging: boolean): 20 | 10 | null {
  if (charging) return null;
  if (pct <= 10) return 10;
  if (pct <= 20) return 20;
  return null;
}

const formatBishkekHM = (ms: number) => new Date(ms + 6 * 3600 * 1000).toISOString().slice(11, 16);

export const fillTemplate = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');

/**
 * Watches the hiker while a track is being recorded or a check-in timer is running, on any tab and
 * with the screen off: warns when they leave the trail and when it is time to turn back to get down
 * before dark. Returns the current state for in-app banners.
 */
export function useTrailSafety({
  route,
  fix,
  active,
  lang,
  t
}: {
  route: MountainRoute;
  fix: LiveGpsFix | null;
  active: boolean;
  lang: Language;
  t: TranslationDict['safety'];
}): { offTrail: OffTrailInfo | null; noTrailHere: boolean; turnBack: TurnBackInfo | null; lowBattery: number | null } {
  const [offTrail, setOffTrail] = useState<OffTrailInfo | null>(null);
  const [noTrailHere, setNoTrailHere] = useState(false);
  const [lowBattery, setLowBattery] = useState<number | null>(null);
  const [turnBack, setTurnBack] = useState<TurnBackInfo | null>(null);
  const offStateRef = useRef<OffTrailState>(INITIAL_OFF_TRAIL_STATE);
  const noTrailAlertedRef = useRef(false);
  const turnBackAlertedRef = useRef<Record<string, true>>({});
  const lastFixRef = useRef<LiveGpsFix | null>(null);

  // Reset when the route changes or monitoring stops.
  useEffect(() => {
    offStateRef.current = INITIAL_OFF_TRAIL_STATE;
    noTrailAlertedRef.current = false;
    setOffTrail(null);
    setNoTrailHere(false);
    setTurnBack(null);
  }, [route.id, active]);

  // Off-trail: evaluated on every GPS fix.
  useEffect(() => {
    if (!active || !fix || route.polyline.length < 2) return;
    lastFixRef.current = fix;
    const { distanceMeters, nearestPoint, noTrailHere: noTrail } = trailPosition(
      { lat: fix.lat, lon: fix.lon },
      route.polyline,
      route.noTrail
    );
    setNoTrailHere(noTrail);
    if (noTrail) {
      offStateRef.current = INITIAL_OFF_TRAIL_STATE;
      setOffTrail(null);
      if (!noTrailAlertedRef.current) {
        noTrailAlertedRef.current = true; // once a hike: the map card stays up all along the stretch
        void sendSafetyAlert({ tag: 'alatoo-no-trail', title: t.noTrailTitle, body: t.noTrailBody });
      }
      return;
    }
    const { state, alert } = nextOffTrailState(offStateRef.current, distanceMeters, fix.accuracyM, Date.now());
    offStateRef.current = state;
    if (!state.off) {
      setOffTrail(null);
      return;
    }
    const bearingDeg = calculateBearing(fix.lat, fix.lon, nearestPoint[1], nearestPoint[0]);
    setOffTrail({ distanceM: distanceMeters, bearingDeg });
    if (alert) {
      void sendSafetyAlert({
        tag: 'alatoo-off-trail',
        title: t.offTrailTitle,
        body: fillTemplate(t.offTrailBody, {
          distance: formatDistance(distanceMeters, lang),
          bearing: `${Math.round(bearingDeg)}° ${bearingToCardinal(bearingDeg, lang)}`
        })
      });
    }
  }, [active, fix, route.polyline, route.noTrail, lang, t]);

  // Turn-back: time passes even without new fixes, so check every minute too.
  useEffect(() => {
    if (!active || route.polyline.length < 2) return;
    const check = () => {
      const current = lastFixRef.current ?? fix;
      if (!current) return;
      const progress = trackProgress({ lat: current.lat, lon: current.lon }, route.polyline);
      if (progress.offsetM > MONITOR_RADIUS_M) {
        setTurnBack(null);
        return;
      }
      const now = Date.now();
      const sunsetMs = computeSunsetMs(current.lat, current.lon, now);
      if (sunsetMs === null || now > sunsetMs + 3 * 3600 * 1000) {
        setTurnBack(null);
        return;
      }
      const returnHours = estimateReturnHours(progress, route.estimatedHours, isLoopTrack(route.polyline));
      const { level, turnBackAtMs } = turnBackStatus(sunsetMs, returnHours, now);
      if (level === 'ok') {
        setTurnBack(null);
        return;
      }
      const afterSunset = now > sunsetMs;
      setTurnBack({ level, turnBackAtMs, sunsetMs, afterSunset });
      const key = `${route.id}:${new Date(sunsetMs).toISOString().slice(0, 10)}:${afterSunset ? 'dark' : level}`;
      if (turnBackAlertedRef.current[key]) return;
      turnBackAlertedRef.current[key] = true;
      void sendSafetyAlert({
        tag: 'alatoo-turn-back',
        title: level === 'now' ? t.turnBackNowTitle : t.turnBackSoonTitle,
        body: afterSunset
          ? t.afterSunsetBody
          : level === 'now'
            ? fillTemplate(t.turnBackNowBody, { sunset: formatBishkekHM(sunsetMs) })
            : fillTemplate(t.turnBackSoonBody, { time: formatBishkekHM(turnBackAtMs) })
      });
    };
    check();
    const id = window.setInterval(check, 60 * 1000);
    return () => window.clearInterval(id);
  }, [active, fix, route.id, route.polyline, route.estimatedHours, t]);

  // Low battery: a dead phone is why many lost hikers can't be found. Warn at 20% and 10%.
  useEffect(() => {
    if (!active) {
      setLowBattery(null);
      return;
    }
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery !== 'function') return;
    let battery: BatteryLike | null = null;
    let cancelled = false;
    const alerted = new Set<number>();
    const update = () => {
      if (!battery || cancelled) return;
      const pct = Math.round(battery.level * 100);
      const threshold = lowBatteryThreshold(pct, battery.charging);
      setLowBattery(threshold === null ? null : pct);
      if (threshold !== null && !alerted.has(threshold)) {
        alerted.add(threshold);
        void sendSafetyAlert({
          tag: 'alatoo-low-battery',
          title: fillTemplate(t.lowBatteryTitle, { pct: String(pct) }),
          body: t.lowBatteryBody,
          vibrate: [200, 100, 200]
        });
      }
    };
    nav
      .getBattery()
      .then((b) => {
        if (cancelled) return;
        battery = b;
        b.addEventListener('levelchange', update);
        b.addEventListener('chargingchange', update);
        update();
      })
      .catch(() => {
        // Battery API unavailable (iOS Safari, Firefox): nothing to watch
      });
    return () => {
      cancelled = true;
      battery?.removeEventListener('levelchange', update);
      battery?.removeEventListener('chargingchange', update);
    };
  }, [active, t]);

  return { offTrail, noTrailHere, turnBack, lowBattery };
}

export { formatBishkekHM };
