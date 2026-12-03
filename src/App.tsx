import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Clock, Map as MapIcon, Mountain, ShieldAlert, Wifi, WifiOff } from 'lucide-react';
import { DisclaimerModal } from './components/DisclaimerModal';
import { HoldSosButton } from './components/HoldSosButton';
import { MOUNTAIN_ROUTES, type MountainRoute } from './data/routes';
import {
  db,
  type CommunityReportRecord,
  type PendingReportRecord,
  type SafetyTimerRecord
} from './db/database';
import { GuidesView } from './features/guides/GuidesView';
import { RoutesView } from './features/routes/RoutesView';
import { SOSView } from './features/sos/SOSView';
import { RescueView } from './features/timer/RescueView';
import { TimerView } from './features/timer/TimerView';
import { TRANSLATIONS } from './i18n/translations';

const MapView = lazy(() =>
  import('./features/map/MapView').then((m) => ({ default: m.MapView }))
);
import {
  confirmCommunityReport,
  createCloudSession,
  fetchReportStatuses,
  fetchVerifiedReports,
  patchCloudSession,
  submitCommunityReport
} from './services/cloudSync';
import {
  isNativeApp,
  startNativeBackgroundGps,
  stopNativeBackgroundGps
} from './services/nativeGps';
import type { LiveGpsFix } from './types/gps';
import type { Language } from './utils/geo';
import {
  communityReportToRescuePoint,
  filterUnsyncedOrUnverifiedPending,
  isReportNearRoute,
  resolvePendingIdsToRemove
} from './utils/reports';

type ActiveTab = 'routes' | 'map' | 'timer' | 'guides';

const DISCLAIMER_KEY = 'alatoo_guard_disclaimer_accepted_v1';
const LANG_KEY = 'alatoo_guard_lang';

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
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'ky' || saved === 'ru' || saved === 'en' ? saved : 'ru';
  });

  const [disclaimerAccepted, setDisclaimerAccepted] = useState<boolean>(
    () => localStorage.getItem(DISCLAIMER_KEY) === '1'
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('routes');
  const [customRoutes, setCustomRoutes] = useState<MountainRoute[]>([]);
  const [verifiedReports, setVerifiedReports] = useState<CommunityReportRecord[]>([]);
  const [pendingReports, setPendingReports] = useState<PendingReportRecord[]>([]);
  const [nearDeadlineTimer, setNearDeadlineTimer] = useState<SafetyTimerRecord | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>(MOUNTAIN_ROUTES[0].id);
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [sosActive, setSosActive] = useState(false);
  const [rescueToken, setRescueToken] = useState<string | null>(() => extractRescueToken());

  // GPS & Breadcrumb tracking state
  const [realFix, setRealFix] = useState<LiveGpsFix | null>(null);
  const [simFix, setSimFix] = useState<LiveGpsFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [ecoMode, setEcoMode] = useState(true);

  const trackingSessionRef = useRef<string>(crypto.randomUUID());
  const lastLoggedAtRef = useRef<number>(0);
  const lastCloudHeartbeatRef = useRef<number>(0);

  const effectiveFix = simFix ?? realFix;
  const t = TRANSLATIONS[lang];
  const allRoutes = useMemo(
    () => [...customRoutes, ...MOUNTAIN_ROUTES],
    [customRoutes]
  );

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
        const res = await submitCommunityReport(report);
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
      const res = await submitCommunityReport(newRecord);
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

  const handleImportCustomRoute = async (route: MountainRoute) => {
    await db.customRoutes.put({
      id: route.id,
      createdAt: Date.now(),
      route
    });
    setCustomRoutes((prev) => [route, ...prev.filter((r) => r.id !== route.id)]);
    setSelectedRouteId(route.id);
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
  }, [lang]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onHashChange = () => setRescueToken(extractRescueToken());

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // Watch GPS whenever tracking is active, or user is on Map / SOS
  useEffect(() => {
    const shouldWatch = isTracking || activeTab === 'map' || sosActive;
    if (!shouldWatch) {
      return;
    }

    if (isNativeApp()) {
      let cancelled = false;
      let watcherId: string | null = null;

      void startNativeBackgroundGps(
        { lang, ecoMode },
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
        maximumAge: ecoMode ? 25000 : 4000,
        timeout: 15000
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isTracking, activeTab, sosActive, ecoMode, lang]);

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
        const created = await createCloudSession({
          ...activeTimer,
          lastLat: effectiveFix.lat,
          lastLon: effectiveFix.lon,
          lastAlt: effectiveFix.altitudeM
        });
        if (created.ok) {
          await db.safetyTimers.update(activeTimer.id, {
            syncedToCloud: true,
            telegramLinked: created.telegramLinked
          });
        }
      } else if (activeTimer.editSecret) {
        await patchCloudSession(activeTimer.id, activeTimer.editSecret, {
          lastLat: effectiveFix.lat,
          lastLon: effectiveFix.lon,
          lastAlt: effectiveFix.altitudeM
        });
      }
    })();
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
          if ('vibrate' in navigator) {
            navigator.vibrate([250, 120, 250]);
          }
          if ('Notification' in window && Notification.permission === 'granted') {
            try {
              new Notification('AlaToo Guard', {
                body: `${t.timer.reminderBanner} (~${minsLeft} min)`
              });
            } catch {
              // ignore restricted notification contexts
            }
          }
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
    if (nearDeadlineTimer.editSecret) {
      void patchCloudSession(nearDeadlineTimer.id, nearDeadlineTimer.editSecret, {
        status: 'checked_in'
      });
    }
    setNearDeadlineTimer(null);
  };

  if (rescueToken) {
    return (
      <RescueView
        lang={lang}
        t={t.rescue}
        routes={routesWithVerified}
        token={rescueToken}
        onBack={() => {
          window.location.hash = '';
          setRescueToken(null);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0F14] text-slate-100 flex flex-col">
      {!disclaimerAccepted && <DisclaimerModal t={t.disclaimer} onAccept={acceptDisclaimer} />}

      {sosActive && (
        <SOSView
          lang={lang}
          t={t.sos}
          routes={routesWithVerified}
          routeId={selectedRouteId}
          gpsFix={effectiveFix}
          onExit={() => setSosActive(false)}
        />
      )}

      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B0F14]/95 backdrop-blur-md">
        <div className="mx-auto max-w-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-black text-base tracking-tight text-white truncate">
                {t.appName}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                  isOnline
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? t.online : t.offline}
              </span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">{t.appSubtitle}</div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* 1-tap Language Switcher */}
            <div className="flex rounded-xl bg-[#131A22] border border-slate-800 p-0.5 text-[11px] font-bold">
              {(['ky', 'ru', 'en'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1.5 rounded-lg transition-colors cursor-pointer ${
                    lang === code ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {code === 'ky' ? 'КЫР' : code === 'ru' ? 'РУС' : 'ENG'}
                </button>
              ))}
            </div>

            <HoldSosButton
              label={t.sosHoldLabel}
              holdingLabel={t.sosHolding}
              onActivate={() => setSosActive(true)}
            />
          </div>
        </div>
      </header>

      {nearDeadlineTimer && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-3.5 py-2.5">
          <div className="mx-auto max-w-2xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 animate-pulse" />
              <span>{t.timer.reminderBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleQuickSafeCheckIn()}
              className="min-h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3 text-xs font-black text-white cursor-pointer"
            >
              {t.timer.reminderCheckInBtn}
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-2xl px-3.5 pt-4 pb-24">
        {activeTab === 'routes' && (
          <RoutesView
            lang={lang}
            t={t.routes}
            routes={allRoutes}
            selectedRouteId={selectedRouteId}
            onSelectRouteAndOpenMap={(id) => {
              setSelectedRouteId(id);
              setActiveTab('map');
            }}
            onSelectRouteAndStartTimer={(id) => {
              setSelectedRouteId(id);
              setActiveTab('timer');
            }}
            onImportCustomRoute={handleImportCustomRoute}
            onDeleteCustomRoute={handleDeleteCustomRoute}
          />
        )}

        {activeTab === 'map' && (
          <Suspense
            fallback={
              <div className="h-[380px] rounded-2xl border border-slate-800 bg-[#131A22] flex items-center justify-center text-xs font-bold text-slate-400">
                {t.tabs.map}...
              </div>
            }
          >
            <MapView
              lang={lang}
              t={t.map}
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
                }
                setIsTracking((prev) => !prev);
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
          <TimerView
            lang={lang}
            t={t.timer}
            routes={allRoutes}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            gpsFix={effectiveFix}
            onOpenRescuePreview={(token) => {
              window.location.hash = `#/rescue/${token}`;
              setRescueToken(token);
            }}
          />
        )}

        {activeTab === 'guides' && <GuidesView lang={lang} t={t.guides} />}
      </main>

      {/* Fixed Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0B0F14]/95 backdrop-blur-md">
        <div className="mx-auto max-w-2xl grid grid-cols-4">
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
                onClick={() => setActiveTab(id)}
                className={`min-h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors cursor-pointer ${
                  active ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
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
