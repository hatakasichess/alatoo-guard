import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { BatteryLow, BookOpen, Footprints, Clock, Map as MapIcon, Mountain, Navigation, Share, ShieldAlert, Sunset, X } from 'lucide-react';
import { UpdateBanner } from './components/UpdateBanner';
import { DisclaimerModal } from './components/DisclaimerModal';
import { useTabHistory } from './hooks/useTabHistory';
import { LanguageSwitch } from './components/LanguageSwitch';
import { HoldSosButton } from './components/HoldSosButton';
import {
  getMountainRoutesSnapshot,
  loadAtlasRoutes,
  loadRouteTracks,
  MOUNTAIN_ROUTES,
  subscribeRouteTracks,
  type MountainRoute
} from './data/routes';
import {
  db,
  type CommunityReportRecord,
  type PendingReportRecord,
  type SafetyTimerRecord
} from './db/database';
import { RoutesView } from './features/routes/RoutesView';
import { SOSView } from './features/sos/SOSView';
import { TRANSLATIONS } from './i18n/translations';
import { fillTemplate, formatBishkekHM, useTrailSafety } from './features/safety/useTrailSafety';
import { requestAlertPermission, sendSafetyAlert } from './services/alerts';

// The map names places from the whole atlas (its gazetteer), so it waits for the atlas routes too.
const MapView = lazy(() =>
  Promise.all([import('./features/map/MapView'), loadAtlasRoutes()]).then(([m]) => ({ default: m.MapView }))
);
// Loaded on demand to keep the first load small; the service worker precaches them for offline use.
const TimerView = lazy(() => import('./features/timer/TimerView').then((m) => ({ default: m.TimerView })));
const GuidesView = lazy(() => import('./features/guides/GuidesView').then((m) => ({ default: m.GuidesView })));
const GroupView = lazy(() => import('./features/timer/GroupView').then(m => ({ default: m.GroupView })));
const RescueView = lazy(() => import('./features/timer/RescueView').then((m) => ({ default: m.RescueView })));

function ViewFallback() {
  return (
    <div className="surface-card h-40 flex items-center justify-center" role="status" aria-busy="true">
      <span className="h-5 w-5 rounded-full border-2 border-white/15 border-t-sky-400 animate-spin" />
    </div>
  );
}

import {
  confirmCommunityReport,
  createCloudSession,
  fetchReportStatuses,
  fetchVerifiedReports,
  patchCloudSession,
  submitCommunityReport
} from './services/cloudSync';
import { flushPendingTimerChanges, sendTimerChange } from './services/timerSync';
import { sendAppEvent } from './services/dailyPing';
import {
  clearTrackingState,
  decideResume,
  readTrackingState,
  saveTrackingState,
  type TrackGap
} from './services/trackResume';
import {
  isNativeApp,
  startNativeBackgroundGps,
  stopNativeBackgroundGps
} from './services/nativeGps';
import type { LiveGpsFix } from './types/gps';
import { bearingToCardinal, extractRouteIdFromUrl, formatDistance, type Language } from './utils/geo';
import {
  communityReportToRescuePoint,
  filterUnsyncedOrUnverifiedPending,
  isReportNearRoute,
  resolvePendingIdsToRemove
} from './utils/reports';
import { installHintKind, type InstallHintKind } from './utils/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISCLAIMER_KEY = 'alatoo_guard_disclaimer_accepted_v1';
const LANG_KEY = 'alatoo_guard_lang';
const INSTALL_HINT_KEY = 'alatoo_guard_install_hint_dismissed_v1';

function isStandaloneDisplay(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true);
}

function extractRescueToken(): string | null {
  const hash = window.location.hash;
  if (hash.startsWith('#/rescue/')) {
    return hash.slice('#/rescue/'.length).split('?')[0] || null;
  }
  const path = window.location.pathname;
  if (path.startsWith('/rescue/')) {
    return path.slice('/rescue/'.length).split('/')[0] || null;
  }
  return null;
}

export function App() {
  const [lang, setLang] = useState<Language>(() => {
    // ?lang= comes from the static route pages (/ky/route/...), so the app opens in that language.
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    const saved = localStorage.getItem(LANG_KEY);
    const pick = fromUrl ?? saved;
    return pick === 'ky' || pick === 'ru' || pick === 'en' ? pick : 'ru';
  });

  const [disclaimerAccepted, setDisclaimerAccepted] = useState<boolean>(
    () => localStorage.getItem(DISCLAIMER_KEY) === '1'
  );
  const { tab: activeTab, openTab, replaceTab } = useTabHistory();
  const [customRoutes, setCustomRoutes] = useState<MountainRoute[]>([]);
  const [verifiedReports, setVerifiedReports] = useState<CommunityReportRecord[]>([]);
  const [pendingReports, setPendingReports] = useState<PendingReportRecord[]>([]);
  const [nearDeadlineTimer, setNearDeadlineTimer] = useState<SafetyTimerRecord | null>(null);
  const [hasActiveTimer, setHasActiveTimer] = useState<boolean>(false);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(MOUNTAIN_ROUTES[0].id);
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [sosActive, setSosActive] = useState(false);
  const [rescueToken, setRescueToken] = useState<string | null>(() => extractRescueToken());
  const [routeDeepLinkUrl, setRouteDeepLinkUrl] = useState<string>(
    () => `${window.location.hash}|${window.location.search}`
  );
  const handledDeepLinkRef = useRef<string | null>(null);

  // PWA install prompt / guide state
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    return Boolean(
      window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true
    );
  });
  // iPhone users (no install prompt in Safari) and people inside Instagram/Telegram browsers
  const [installHint, setInstallHint] = useState<InstallHintKind>(() =>
    localStorage.getItem(INSTALL_HINT_KEY)
      ? null
      : installHintKind(navigator.userAgent, navigator.maxTouchPoints ?? 0, isStandaloneDisplay(), isNativeApp())
  );
  const dismissInstallHint = () => {
    localStorage.setItem(INSTALL_HINT_KEY, '1');
    setInstallHint(null);
  };
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showPwaInstallGuide, setShowPwaInstallGuide] = useState<boolean>(false);

  // GPS & Breadcrumb tracking state
  const [realFix, setRealFix] = useState<LiveGpsFix | null>(null);
  const [simFix, setSimFix] = useState<LiveGpsFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [ecoMode, setEcoMode] = useState(true);

  const trackingSessionRef = useRef<string>(crypto.randomUUID());
  const lastLoggedAtRef = useRef<number>(0);
  const lastCloudHeartbeatRef = useRef<number>(0);
  // A track that was being recorded when the app was closed (killed by Android, page reloaded)
  // goes on with the same track on the next start; the break is shown once.
  const [trackGap, setTrackGap] = useState<TrackGap | null>(null);
  useEffect(() => {
    const saved = readTrackingState();
    if (!saved) return;
    let cancelled = false;
    void (async () => {
      let lastPointAt: number | null = null;
      try {
        const last = await db.breadcrumbs.where('sessionId').equals(saved.sessionId).last();
        lastPointAt = last?.timestamp ?? null;
      } catch {
        // no database: decide from the start time
      }
      if (cancelled) return;
      const decision = decideResume(saved, lastPointAt, Date.now());
      if (!decision.resume) {
        clearTrackingState();
        return;
      }
      trackingSessionRef.current = decision.sessionId;
      lastLoggedAtRef.current = 0;
      setTrackGap(decision.gap);
      setIsTracking(true);
      if (decision.gap) sendAppEvent({ event: 'track_resumed' });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const effectiveFix = simFix ?? realFix;
  const t = TRANSLATIONS[lang];
  // Atlas tracks arrive in their own file right after the first screen; the list is rebuilt then.
  const mountainRoutes = useSyncExternalStore(subscribeRouteTracks, getMountainRoutesSnapshot);
  useEffect(() => {
    void loadRouteTracks();
  }, []);
  const allRoutes = useMemo(
    () => [...customRoutes, ...mountainRoutes],
    [customRoutes, mountainRoutes]
  );

  // Off-trail and turn-back alerts on any tab while a track is recorded or a timer is running
  const safetyRoute = useMemo(
    () => allRoutes.find((r) => r.id === selectedRouteId) ?? allRoutes[0],
    [allRoutes, selectedRouteId]
  );
  const { offTrail, noTrailHere, turnBack, lowBattery } = useTrailSafety({
    route: safetyRoute,
    fix: effectiveFix,
    active: isTracking || hasActiveTimer,
    lang,
    t: t.safety
  });
  const [dismissedSafetyKey, setDismissedSafetyKey] = useState<string | null>(null);
  // One banner at a time, most urgent first. On the map tab the map's own off-trail card
  // (with the arrow) is shown instead of the banner.
  const safetyBanner = useMemo(() => {
    const bannerOffTrail = activeTab === 'map' ? null : offTrail;
    if (bannerOffTrail) {
      return {
        key: 'off-trail',
        tone: 'red' as const,
        icon: (
          <Navigation
            className="w-4 h-4 text-danger-soft shrink-0 mt-0.5"
            style={{ transform: `rotate(${bannerOffTrail.bearingDeg - 45}deg)` }}
          />
        ),
        title: t.safety.offTrailTitle,
        body: fillTemplate(t.safety.offTrailBody, {
          distance: formatDistance(bannerOffTrail.distanceM, lang),
          bearing: `${Math.round(bannerOffTrail.bearingDeg)}° ${bearingToCardinal(bannerOffTrail.bearingDeg, lang)}`
        })
      };
    }
    if (turnBack) {
      return {
        key: `turn-back-${turnBack.afterSunset ? 'dark' : turnBack.level}`,
        tone: turnBack.level === 'now' ? ('red' as const) : ('amber' as const),
        icon: <Sunset className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
        title: turnBack.level === 'now' ? t.safety.turnBackNowTitle : t.safety.turnBackSoonTitle,
        body: turnBack.afterSunset
          ? t.safety.afterSunsetBody
          : turnBack.level === 'now'
            ? fillTemplate(t.safety.turnBackNowBody, { sunset: formatBishkekHM(turnBack.sunsetMs) })
            : fillTemplate(t.safety.turnBackSoonBody, { time: formatBishkekHM(turnBack.turnBackAtMs) })
      };
    }
    if (lowBattery !== null) {
      return {
        key: `battery-${lowBattery <= 10 ? 10 : 20}`,
        tone: lowBattery <= 10 ? ('red' as const) : ('amber' as const),
        icon: <BatteryLow className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
        title: fillTemplate(t.safety.lowBatteryTitle, { pct: String(lowBattery) }),
        body: t.safety.lowBatteryBody
      };
    }
    // The map tab has its own card for this.
    if (noTrailHere && activeTab !== 'map') {
      return {
        key: 'no-trail',
        tone: 'amber' as const,
        icon: <Footprints className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
        title: t.safety.noTrailTitle,
        body: t.safety.noTrailBody
      };
    }
    if (trackGap && isTracking) {
      const gapText = fillTemplate(t.safety.trackResumedBody, {
        from: formatBishkekHM(trackGap.from),
        to: formatBishkekHM(trackGap.to)
      });
      return {
        key: `track-resumed-${trackGap.from}`,
        tone: 'amber' as const,
        icon: <Footprints className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />,
        title: t.safety.trackResumedTitle,
        body: isNativeApp() ? `${gapText} ${t.safety.trackResumedBatteryHint}` : gapText
      };
    }
    return null;
  }, [activeTab, offTrail, noTrailHere, turnBack, lowBattery, trackGap, isTracking, t, lang]);

  // Merge ONLY verified community reports into routes for RescueView & SOSView compass safety
  const routesWithVerified = useMemo(() => {
    if (verifiedReports.length === 0) return allRoutes;
    return allRoutes.map((route) => {
      const extraPoints = verifiedReports
        .filter((rep) => isReportNearRoute(rep, route))
        .map(communityReportToRescuePoint);
      if (extraPoints.length === 0) return route;
      return {
        ...route,
        rescuePoints: [...route.rescuePoints, ...extraPoints]
      };
    });
  }, [allRoutes, verifiedReports]);

  useEffect(() => {
    void db.customRoutes
      .orderBy('createdAt')
      .reverse()
      .toArray()
      .then((rows) => setCustomRoutes(rows.map((r) => r.route)));

    void db.verifiedReportsCache.toArray().then(setVerifiedReports);
    void db.pendingReports
      .orderBy('createdAt')
      .reverse()
      .toArray()
      .then(setPendingReports);
  }, []);

  // Sync offline pending reports & refresh verified/rejected statuses whenever online
  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;

    const syncCommunityReports = async () => {
      const unsynced = await db.pendingReports
        .filter((r) => !r.syncedToCloud)
        .toArray();

      for (const report of unsynced) {
        if (cancelled) return;
        const routeName = allRoutes.find((r) => r.id === report.routeId)?.name.ru;
        const res = await submitCommunityReport(report, routeName);
        if (res.ok) {
          await db.pendingReports.update(report.id, { syncedToCloud: true });
        } else if (res.rateLimited) {
          break;
        }
      }

      const freshVerified = await fetchVerifiedReports();
      if (cancelled) return;

      const allPending = await db.pendingReports.toArray();
      const syncedIds = allPending.filter((p) => p.syncedToCloud).map((p) => p.id);
      const statuses = syncedIds.length > 0 ? await fetchReportStatuses(syncedIds) : null;
      if (cancelled) return;

      const idsToRemove = resolvePendingIdsToRemove(allPending, freshVerified ?? [], statuses);

      await db.transaction('rw', db.verifiedReportsCache, db.pendingReports, async () => {
        if (freshVerified) {
          await db.verifiedReportsCache.clear();
          if (freshVerified.length > 0) {
            await db.verifiedReportsCache.bulkPut(freshVerified);
          }
        }
        if (idsToRemove.length > 0) {
          await db.pendingReports.bulkDelete(idsToRemove);
        }
      });

      if (cancelled) return;
      if (freshVerified) {
        setVerifiedReports(freshVerified);
      }
      const remainingPending = await db.pendingReports
        .orderBy('createdAt')
        .reverse()
        .toArray();
      if (!cancelled) {
        setPendingReports(
          filterUnsyncedOrUnverifiedPending(remainingPending, freshVerified ?? verifiedReports)
        );
      }
    };

    void syncCommunityReports();
    const intervalId =
      activeTab === 'map'
        ? window.setInterval(() => {
            void syncCommunityReports();
          }, 60000)
        : undefined;

    return () => {
      cancelled = true;
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
    // verifiedReports is only a fallback when the fetch fails; re-running on it would loop the sync
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, activeTab]);

  const handleCreateReport = async (
    draft: Omit<PendingReportRecord, 'id' | 'routeId' | 'createdAt' | 'syncedToCloud'>
  ): Promise<{ synced: boolean; rateLimited?: boolean }> => {
    const newRecord: PendingReportRecord = {
      id: crypto.randomUUID(),
      routeId: selectedRouteId,
      createdAt: Date.now(),
      syncedToCloud: false,
      ...draft
    };

    await db.pendingReports.put(newRecord);
    setPendingReports((prev) => [newRecord, ...prev]);

    if (isOnline) {
      const routeName = allRoutes.find((r) => r.id === newRecord.routeId)?.name.ru;
      const res = await submitCommunityReport(newRecord, routeName);
      if (res.ok) {
        await db.pendingReports.update(newRecord.id, { syncedToCloud: true });
        setPendingReports((prev) =>
          prev.map((p) => (p.id === newRecord.id ? { ...p, syncedToCloud: true } : p))
        );
        return { synced: true };
      }
      if (res.rateLimited) {
        return { synced: false, rateLimited: true };
      }
    }

    return { synced: false };
  };

  const handleConfirmReport = async (id: string): Promise<number | null> => {
    const nextConfirmations = await confirmCommunityReport(id);
    if (nextConfirmations !== null) {
      await db.verifiedReportsCache.update(id, { confirmations: nextConfirmations });
      setVerifiedReports((prev) =>
        prev.map((r) => (r.id === id ? { ...r, confirmations: nextConfirmations } : r))
      );
    }
    return nextConfirmations;
  };

  const handleImportCustomRoutes = async (routesToAdd: MountainRoute[]) => {
    if (routesToAdd.length === 0) return;
    const now = Date.now();
    await db.customRoutes.bulkPut(
      routesToAdd.map((route, idx) => ({
        id: route.id,
        createdAt: now + idx,
        route
      }))
    );
    const addedIds = new Set(routesToAdd.map((r) => r.id));
    setCustomRoutes((prev) => [...routesToAdd, ...prev.filter((r) => !addedIds.has(r.id))]);
    setSelectedRouteId(routesToAdd[0].id);
  };

  const handleDeleteCustomRoute = async (id: string) => {
    await db.customRoutes.delete(id);
    setCustomRoutes((prev) => prev.filter((r) => r.id !== id));
    if (selectedRouteId === id) {
      setSelectedRouteId(MOUNTAIN_ROUTES[0].id);
    }
  };

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    document.title = activeTab === 'routes' ? `${t.appName} — ${t.pageTitle}` : `${t.tabs[activeTab]} — ${t.appName}`;
  }, [activeTab, t]);

  useEffect(() => {
    const requestedRouteId = extractRouteIdFromUrl(window.location.hash, window.location.search);
    if (!requestedRouteId || handledDeepLinkRef.current === routeDeepLinkUrl) return;
    const match = allRoutes.find((r) => r.id === requestedRouteId);
    if (!match) return;
    handledDeepLinkRef.current = routeDeepLinkUrl;
    setSelectedRouteId(match.id);
    replaceTab('map');
  }, [allRoutes, routeDeepLinkUrl, replaceTab]);

  const refreshActiveTimerFlag = useCallback(async () => {
    const count = await db.safetyTimers.where('status').equals('active').count();
    setHasActiveTimer(count > 0);
  }, []);

  useEffect(() => {
    void refreshActiveTimerFlag();
  }, [refreshActiveTimerFlag]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onHashChange = () => {
      setRescueToken(extractRescueToken());
      handledDeepLinkRef.current = null;
      setRouteDeepLinkUrl(`${window.location.hash}|${window.location.search}`);
    };
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsStandalone(true);
      setDeferredInstallPrompt(null);
      setShowPwaInstallGuide(false);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleTriggerPwaInstall = async () => {
    if (deferredInstallPrompt) {
      try {
        await deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
          setShowPwaInstallGuide(false);
          return;
        }
      } catch {
        // Fall through to manual guide when prompt fails
      }
    }
    setShowPwaInstallGuide((prev) => !prev);
  };

  // The map alone needs GPS only on screen: with the app in the background and nothing recording,
  // the foreground service and GPS would otherwise keep draining the battery.
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden');
  useEffect(() => {
    const onChange = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);

  // Watch GPS whenever tracking is active, a Safety Timer is armed, SOS is open, or the map is on screen.
  // The effect depends on these two values only, not on the tab or the screen: restarting the watcher
  // while the app is in the background can be refused by Android (no new foreground service), and
  // tracking would stop without a word.
  const shouldWatchGps = isTracking || hasActiveTimer || sosActive || (activeTab === 'map' && pageVisible);
  // Battery saver: fewer GPS fixes, except on the SOS screen, where a fresh position matters most.
  const gpsSaver = ecoMode && !sosActive;
  useEffect(() => {
    if (!shouldWatchGps) {
      return;
    }

    if (isNativeApp()) {
      let cancelled = false;
      let watcherId: string | null = null;

      void startNativeBackgroundGps(
        { lang, ecoMode: gpsSaver },
        (fix) => {
          if (cancelled) return;
          setGpsError(null);
          setRealFix(fix);
        },
        (msg) => {
          if (!cancelled) setGpsError(msg);
        }
      )
        .then((id) => {
          if (cancelled) {
            void stopNativeBackgroundGps(id);
          } else {
            watcherId = id;
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setGpsError(err instanceof Error ? err.message : 'Native GPS failed');
          }
        });

      return () => {
        cancelled = true;
        if (watcherId) {
          void stopNativeBackgroundGps(watcherId);
        }
      };
    }

    if (!('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError(null);
        setRealFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          altitudeM: pos.coords.altitude,
          accuracyM: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
          simulated: false
        });
      },
      (err) => {
        setGpsError(err.message);
      },
      {
        enableHighAccuracy: true,
        maximumAge: gpsSaver ? 25000 : 4000,
        timeout: 15000
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [shouldWatchGps, gpsSaver, lang]);

  // Persist breadcrumbs when tracking is active
  useEffect(() => {
    if (!isTracking || !effectiveFix) return;
    const minIntervalMs = ecoMode ? 30000 : 5000;
    const now = Date.now();
    if (now - lastLoggedAtRef.current < minIntervalMs) return;

    lastLoggedAtRef.current = now;
    void db.breadcrumbs.add({
      sessionId: trackingSessionRef.current,
      timestamp: now,
      lat: effectiveFix.lat,
      lon: effectiveFix.lon,
      alt: effectiveFix.altitudeM,
      accuracy: effectiveFix.accuracyM
    });
  }, [isTracking, effectiveFix, ecoMode]);

  // "I am back" / "+1 hour" / cancel pressed with no connection: send them once online, and keep
  // trying every minute while some are pending (navigator.onLine can say online with no data).
  useEffect(() => {
    if (!isOnline) return;
    void flushPendingTimerChanges();
    const id = window.setInterval(() => void flushPendingTimerChanges(), 60_000);
    return () => window.clearInterval(id);
  }, [isOnline]);

  // Opportunistic Live GPS Cloud Heartbeat for active Dead Man's Switch timers (throttled to 90s)
  useEffect(() => {
    if (!effectiveFix || effectiveFix.simulated || !isOnline) return;
    const now = Date.now();
    if (now - lastCloudHeartbeatRef.current < 90000) return;

    lastCloudHeartbeatRef.current = now;
    void (async () => {
      const timers = await db.safetyTimers.where('status').equals('active').toArray();
      const activeTimer = timers[0];
      if (!activeTimer) return;

      await db.safetyTimers.update(activeTimer.id, {
        lastLat: effectiveFix.lat,
        lastLon: effectiveFix.lon,
        lastAlt: effectiveFix.altitudeM,
        lastUpdatedAt: now
      });

      if (!activeTimer.syncedToCloud && activeTimer.editSecret) {
        const routeName =
          activeTimer.routeName ?? allRoutes.find((r) => r.id === activeTimer.routeId)?.name[lang];
        const created = await createCloudSession(
          {
            ...activeTimer,
            lastLat: effectiveFix.lat,
            lastLon: effectiveFix.lon,
            lastAlt: effectiveFix.altitudeM
          },
          { routeName, lang }
        );
        if (created.ok) {
          await db.safetyTimers.update(activeTimer.id, {
            syncedToCloud: true,
            telegramLinked: created.telegramLinked,
            telegramInvited: Boolean(created.invited),
            serverRefused: false
          });
        } else if (Boolean(created.serverRefused) !== Boolean(activeTimer.serverRefused)) {
          await db.safetyTimers.update(activeTimer.id, { serverRefused: Boolean(created.serverRefused) });
        }
      } else if (activeTimer.editSecret) {
        await patchCloudSession(activeTimer.id, activeTimer.editSecret, {
          lastLat: effectiveFix.lat,
          lastLon: effectiveFix.lon,
          lastAlt: effectiveFix.altitudeM
        });
      }
    })();
    // Sync on position/network changes only; routes and language are read for the first upload
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveFix, isOnline]);

  const acceptDisclaimer = () => {
    localStorage.setItem(DISCLAIMER_KEY, '1');
    setDisclaimerAccepted(true);
  };

  // Pre-deadline safety check-in reminder (<= 30 min and <= 10 min remaining)
  useEffect(() => {
    let active = true;
    const checkDeadline = async () => {
      const activeTimers = await db.safetyTimers.where('status').equals('active').toArray();
      if (!active) return;
      const timer = activeTimers[0] ?? null;
      setHasActiveTimer(Boolean(timer));
      if (!timer) {
        setNearDeadlineTimer(null);
        return;
      }

      const remainingMs = timer.deadlineAt - Date.now();
      if (remainingMs > 0 && remainingMs <= 30 * 60 * 1000) {
        setNearDeadlineTimer(timer);
        const minsLeft = Math.max(1, Math.ceil(remainingMs / 60000));
        const threshold = remainingMs <= 10 * 60 * 1000 ? 10 : 30;
        const flagKey = `alatoo_reminded_${threshold}_${timer.id}`;
        if (!localStorage.getItem(flagKey)) {
          localStorage.setItem(flagKey, '1');
          void sendSafetyAlert({
            tag: 'alatoo-timer-reminder',
            title: 'AlaToo Guard',
            body: `${t.timer.reminderBanner} (~${minsLeft} min)`,
            vibrate: [250, 120, 250]
          });
        }
      } else {
        setNearDeadlineTimer(null);
      }
    };

    void checkDeadline();
    const id = window.setInterval(() => void checkDeadline(), 20000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [t.timer.reminderBanner, activeTab]);

  const handleQuickSafeCheckIn = async () => {
    if (!nearDeadlineTimer) return;
    await db.safetyTimers.update(nearDeadlineTimer.id, { status: 'checked_in' });
    void sendTimerChange(nearDeadlineTimer, { status: 'checked_in' });
    setNearDeadlineTimer(null);
    setHasActiveTimer(false);
  };

  const groupToken = /^#\/group\/([a-zA-Z0-9_-]{12,64})(?:\?|\|)/.exec(routeDeepLinkUrl)?.[1];
  if (groupToken) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <GroupView key={groupToken} token={groupToken} lang={lang} t={t} routes={allRoutes} />
      </Suspense>
    );
  }

  if (rescueToken) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <RescueView
          lang={lang}
          t={t.rescue}
          groupLabel={t.timer.groupSize}
          routes={routesWithVerified}
          token={rescueToken}
          onBack={() => {
            window.location.hash = '';
            setRescueToken(null);
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-slate-100 flex flex-col">
      {!disclaimerAccepted && (
        <DisclaimerModal t={t.disclaimer} lang={lang} onLang={setLang} onAccept={acceptDisclaimer} />
      )}

      {sosActive && (
        <SOSView
          lang={lang}
          t={t.sos}
          tMedical={t.medical}
          routes={routesWithVerified}
          routeId={selectedRouteId}
          gpsFix={effectiveFix}
          onExit={() => setSosActive(false)}
        />
      )}

      {/* Sticky Liquid Glass Header */}
      {/* The phone draws its clock in white over the page: keep a dark strip behind it. */}
      <div aria-hidden="true" className="fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-[#080b0f]" />
      <a
        href="#main"
        onClick={(e) => {
          // The address keeps its hash: rescue and route links live there.
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-sky-500 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-slate-950"
      >
        {t.skipToContent}
      </a>
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-canvas/82 backdrop-blur-xl border-b border-white/[0.07]">
        <div className="mx-auto max-w-2xl lg:max-w-[110rem] px-[12px] sm:px-3.5 lg:px-5 py-[10px] flex items-center justify-between gap-[8px]">
          {/* With a large system font the name and the languages wrap; the SOS button always keeps its place. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-[8px] gap-y-[6px]">
            <div className="min-w-[56px] flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-semibold text-sm sm:text-[15px] tracking-tight text-white truncate">
                  {t.appName}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 shrink-0">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      isOnline ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  <span className="hidden sm:inline">{isOnline ? t.online : t.offline}</span>
                </span>
              </div>
              <div className="text-xs text-slate-400 truncate">
                <span className="sm:hidden">{isOnline ? t.online : t.offline}</span>
                <span className="hidden sm:inline">{t.appSubtitle}</span>
              </div>
            </div>

            <LanguageSwitch lang={lang} onChange={setLang} />
          </div>

          <div className="shrink-0">
            <HoldSosButton
              label={t.sosHoldLabel}
              shortLabel={t.sosHoldShort}
              holdingLabel={t.sosHolding}
              onActivate={() => setSosActive(true)}
            />
          </div>
        </div>
      </header>

      <UpdateBanner t={t.guides} />

      {nearDeadlineTimer && (
        <div className="bg-amber-500/10 border-b border-amber-500/25 px-3.5 py-2.5">
          <div className="mx-auto max-w-2xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{t.timer.reminderBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleQuickSafeCheckIn()}
              className="btn-tactile min-h-9 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 text-xs font-semibold text-slate-950 cursor-pointer"
            >
              {t.timer.reminderCheckInBtn}
            </button>
          </div>
        </div>
      )}

      {installHint && activeTab === 'routes' && !safetyBanner && (
        <div role="note" className="border-b border-sky-400/25 bg-sky-500/10 px-3.5 py-2.5">
          <div className="mx-auto max-w-2xl flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 text-xs min-w-0">
              <Share className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold text-white">
                  {installHint === 'ios' ? t.pwaInstall.hintIosTitle : t.pwaInstall.hintInAppTitle}
                </div>
                <div className="text-slate-300 leading-relaxed">
                  {installHint === 'ios' ? t.pwaInstall.hintIosBody : t.pwaInstall.hintInAppBody}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissInstallHint}
              aria-label={t.pwaInstall.closeBtn}
              className="btn-tactile h-9 w-9 shrink-0 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {safetyBanner && safetyBanner.key !== dismissedSafetyKey && (
        <div
          role="alert"
          className={`border-b px-3.5 py-2.5 ${
            safetyBanner.tone === 'red' ? 'bg-[#FF3B30]/12 border-[#FF3B30]/30' : 'bg-amber-500/10 border-amber-500/25'
          }`}
        >
          <div className="mx-auto max-w-2xl flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 text-xs text-slate-100 min-w-0">
              {safetyBanner.icon}
              <div className="min-w-0">
                <div className="font-semibold text-white">{safetyBanner.title}</div>
                <div className="text-slate-300 leading-relaxed">{safetyBanner.body}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {safetyBanner.key === 'off-trail' && (
                <button
                  type="button"
                  onClick={() => openTab('map')}
                  className="btn-tactile min-h-9 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {t.safety.openMap}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDismissedSafetyKey(safetyBanner.key)}
                aria-label={t.safety.dismiss}
                className="btn-tactile h-9 w-9 rounded-lg flex items-center justify-center text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        id="main"
        tabIndex={-1}
        className={`flex-1 mx-auto w-full max-w-2xl px-3.5 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-4 ${
          activeTab === 'routes' ? 'lg:max-w-[110rem] lg:px-5' : activeTab === 'map' ? 'lg:max-w-6xl' : ''
        }`}
      >
        {activeTab === 'routes' && (
          <RoutesView
            gpsFix={effectiveFix}
            lang={lang}
            t={t.routes}
            tTheme={t.theme}
            tSafety={t.safety}
            telegramPromo={t.telegramPromo}
            routes={allRoutes}
            selectedRouteId={selectedRouteId}
            onSelectRouteAndOpenMap={(id) => {
              setSelectedRouteId(id);
              openTab('map');
            }}
            onSelectRouteAndStartTimer={(id) => {
              setSelectedRouteId(id);
              openTab('timer');
            }}
            onImportCustomRoutes={handleImportCustomRoutes}
            onDeleteCustomRoute={handleDeleteCustomRoute}
            canShowPwaInstall={!isStandalone}
            showPwaInstallGuide={showPwaInstallGuide}
            onTriggerPwaInstall={() => void handleTriggerPwaInstall()}
            onClosePwaInstallGuide={() => setShowPwaInstallGuide(false)}
            pwaInstall={t.pwaInstall}
          />
        )}

        {activeTab === 'map' && (
          <Suspense
            fallback={
              <div className="surface-card h-[380px] flex items-center justify-center text-xs font-medium text-slate-400">
                {t.tabs.map}...
              </div>
            }
          >
            <MapView
              lang={lang}
              t={t.map}
              tSafety={t.safety}
              routes={allRoutes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={setSelectedRouteId}
              gpsFix={effectiveFix}
              gpsError={gpsError}
              isTracking={isTracking}
              onToggleTracking={() => {
                if (!isTracking) {
                  trackingSessionRef.current = crypto.randomUUID();
                  lastLoggedAtRef.current = 0;
                  saveTrackingState({ sessionId: trackingSessionRef.current, startedAt: Date.now() });
                  // off-trail / turn-back alerts must reach the user with the screen off
                  void requestAlertPermission();
                  sendAppEvent({ event: 'track_started' });
                } else {
                  clearTrackingState();
                  setTrackGap(null);
                }
                setIsTracking(!isTracking);
              }}
              ecoMode={ecoMode}
              onToggleEcoMode={() => setEcoMode((prev) => !prev)}
              simFix={simFix}
              onSetSimFix={setSimFix}
              verifiedReports={verifiedReports}
              pendingReports={pendingReports}
              onCreateReport={handleCreateReport}
              onConfirmReport={handleConfirmReport}
            />
          </Suspense>
        )}

        {activeTab === 'timer' && (
          <Suspense fallback={<ViewFallback />}>
          <TimerView
            lang={lang}
            t={t.timer}
            tSafety={t.safety}
            tMedical={t.medical}
            telegramPromo={t.telegramPromo}
            routes={allRoutes}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            gpsFix={effectiveFix}
            onOpenRescuePreview={(token) => {
              window.location.hash = `#/rescue/${token}`;
              setRescueToken(token);
            }}
            onTimerStateChange={() => void refreshActiveTimerFlag()}
          />
          </Suspense>
        )}

        {activeTab === 'guides' && (
          <Suspense fallback={<ViewFallback />}>
          <GuidesView
            lang={lang}
            t={t.guides}
            tTheme={t.theme}
            telegramPromo={t.telegramPromo}
            canShowPwaInstall={!isStandalone}
            showPwaInstallGuide={showPwaInstallGuide}
            onTriggerPwaInstall={() => void handleTriggerPwaInstall()}
            onClosePwaInstallGuide={() => setShowPwaInstallGuide(false)}
            pwaInstall={t.pwaInstall}
          />
          </Suspense>
        )}
      </main>

      {/* Fixed Liquid Glass Bottom Navigation */}
      <nav
        aria-label="Primary"
        className="fixed bottom-0 inset-x-0 z-30 pb-[env(safe-area-inset-bottom)] bg-canvas/86 backdrop-blur-xl border-t border-white/[0.07] lg:inset-x-auto lg:left-1/2 lg:bottom-auto lg:top-0 lg:-translate-x-1/2 lg:border-0 lg:bg-transparent lg:pb-0 lg:backdrop-blur-none"
      >
        <div className="mx-auto max-w-2xl grid grid-cols-4 lg:w-[26rem]">
          {(
            [
              { id: 'routes', label: t.tabs.routes, Icon: Mountain },
              { id: 'map', label: t.tabs.map, Icon: MapIcon },
              { id: 'timer', label: t.tabs.timer, Icon: Clock },
              { id: 'guides', label: t.tabs.guides, Icon: BookOpen }
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => openTab(id)}
                className={`btn-tactile relative min-h-[56px] lg:min-h-[65px] flex flex-col items-center justify-center gap-1 text-[length:min(0.8125rem,15px)] font-medium cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-0.5 w-6 rounded-full bg-sky-400"
                  />
                )}
                <Icon
                  strokeWidth={active ? 2.25 : 1.75}
                  className={`w-5 h-5 ${active ? 'text-sky-400' : 'text-slate-400'}`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
