import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudSun,
  Download,
  MapPin,
  Mountain,
  Shield,
  Sunset,
  Wind
} from 'lucide-react';
import { MOUNTAIN_ROUTES, type MountainRoute } from '../../data/routes';
import { db, type OfflinePackRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { downloadRouteOfflinePack } from '../../services/offlinePack';
import {
  computeTurnBackTime,
  formatTimeHM,
  getMountainWeather,
  type WeatherResult
} from '../../services/weather';
import type { Language } from '../../utils/geo';

interface RoutesViewProps {
  lang: Language;
  t: TranslationDict['routes'];
  selectedRouteId: string;
  onSelectRouteAndOpenMap: (routeId: string) => void;
  onSelectRouteAndStartTimer: (routeId: string) => void;
}

export function RoutesView({
  lang,
  t,
  selectedRouteId,
  onSelectRouteAndOpenMap,
  onSelectRouteAndStartTimer
}: RoutesViewProps) {
  const [packs, setPacks] = useState<Record<string, OfflinePackRecord>>({});
  const [weatherMap, setWeatherMap] = useState<Record<string, WeatherResult | null>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    void (async () => {
      const allPacks = await db.offlinePacks.toArray();
      const map: Record<string, OfflinePackRecord> = {};
      for (const p of allPacks) {
        map[p.routeId] = p;
      }
      setPacks(map);
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        MOUNTAIN_ROUTES.map(async (route) => {
          const w = await getMountainWeather(route);
          return [route.id, w] as const;
        })
      );
      if (cancelled) return;
      const next: Record<string, WeatherResult | null> = {};
      for (const [id, w] of entries) {
        next[id] = w;
      }
      setWeatherMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDownload = async (route: MountainRoute) => {
    if (downloadingId) return;
    setDownloadingId(route.id);
    setProgress({ done: 0, total: 1 });
    try {
      await downloadRouteOfflinePack(route, (p) => setProgress(p));
      const updated = await db.offlinePacks.get(route.id);
      if (updated) {
        setPacks((prev) => ({ ...prev, [route.id]: updated }));
      }
    } finally {
      setDownloadingId(null);
      setProgress(null);
    }
  };

  const difficultyStyles: Record<MountainRoute['difficulty'], string> = {
    easy: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    moderate: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    hard: 'bg-red-500/15 text-red-300 border-red-500/30'
  };

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h2 className="text-xl font-bold text-white">{t.title}</h2>
        <p className="text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-300 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>{t.baselineNotice}</span>
      </div>

      <div className="space-y-4">
        {MOUNTAIN_ROUTES.map((route) => {
          const pack = packs[route.id];
          const weather = weatherMap[route.id];
          const isDownloading = downloadingId === route.id;
          const isSelected = selectedRouteId === route.id;
          const turnBack = weather
            ? computeTurnBackTime(weather.data.sunsetIso, route.estimatedHours)
            : null;

          return (
            <div
              key={route.id}
              className={`rounded-2xl border p-4 bg-[#131A22] transition-colors ${
                isSelected ? 'border-sky-500/70' : 'border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-sky-400">{route.region[lang]}</div>
                  <h3 className="text-lg font-bold text-white mt-0.5 leading-snug">
                    {route.name[lang]}
                  </h3>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    difficultyStyles[route.difficulty]
                  }`}
                >
                  {t.difficulty[route.difficulty]}
                </span>
              </div>

              <p className="text-sm text-slate-300 mt-2 leading-relaxed">{route.summary[lang]}</p>

              {route.borderPermitRequired && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-semibold text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {t.borderPermit}
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                <div className="rounded-xl bg-[#0B0F14] border border-slate-800/80 p-2.5">
                  <div className="text-slate-400 flex items-center gap-1">
                    <Mountain className="w-3.5 h-3.5 text-slate-400" />
                    {t.elevation}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    {route.minElevationM}–{route.maxElevationM} м
                  </div>
                </div>
                <div className="rounded-xl bg-[#0B0F14] border border-slate-800/80 p-2.5">
                  <div className="text-slate-400 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {t.distance}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">{route.distanceKm} км</div>
                </div>
                <div className="rounded-xl bg-[#0B0F14] border border-slate-800/80 p-2.5">
                  <div className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {t.duration}
                  </div>
                  <div className="text-sm font-bold text-white mt-0.5">
                    ~{route.estimatedHours} ч
                  </div>
                </div>
              </div>

              {/* Summit weather block */}
              <div className="mt-3 rounded-xl bg-[#0B0F14] border border-slate-800 p-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    <CloudSun className="w-4 h-4 text-sky-400" />
                    {t.weatherTitle}
                  </span>
                  {weather?.source === 'cache' && (
                    <span className="text-[11px] text-slate-500">{t.weatherCached}</span>
                  )}
                </div>

                {weather ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-[11px] text-slate-400">{t.weatherSummit}</div>
                        <div className="text-sm font-bold text-white">
                          {weather.data.currentTempC}°C
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-[11px] text-slate-400">{t.weatherNight}</div>
                        <div
                          className={`text-sm font-bold ${
                            weather.data.minTempTonightC <= 0 ? 'text-sky-300' : 'text-white'
                          }`}
                        >
                          {weather.data.minTempTonightC}°C
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-[11px] text-slate-400 flex items-center justify-center gap-0.5">
                          <Wind className="w-3 h-3" />
                          {t.weatherWind}
                        </div>
                        <div className="text-sm font-bold text-white">
                          {weather.data.windSpeedKmh} km/h
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/80 p-1.5">
                        <div className="text-[11px] text-slate-400 flex items-center justify-center gap-0.5">
                          <Sunset className="w-3 h-3 text-amber-400" />
                          {t.weatherSunset}
                        </div>
                        <div className="text-sm font-bold text-amber-300">
                          {formatTimeHM(weather.data.sunsetIso)}
                        </div>
                      </div>
                    </div>

                    {turnBack && (
                      <div
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold flex items-center justify-between ${
                          turnBack.isPastDeadline
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                        }`}
                      >
                        <span>
                          {turnBack.isPastDeadline
                            ? t.turnBackLate
                            : `${t.turnBackBy}: ${turnBack.turnBackHM}`}
                        </span>
                        <span className="font-mono">{turnBack.turnBackHM}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">{t.weatherUnavailable}</div>
                )}
              </div>

              {/* Action buttons */}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownload(route)}
                  disabled={Boolean(downloadingId)}
                  className={`flex-1 min-w-[140px] min-h-11 rounded-xl px-3 text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                    pack
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
                  }`}
                >
                  {isDownloading ? (
                    <>
                      <Download className="w-4 h-4 animate-bounce" />
                      {t.downloading}{' '}
                      {progress ? `${Math.round((progress.done / progress.total) * 100)}%` : ''}
                    </>
                  ) : pack ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      {t.offlineReady} ({pack.tileCount})
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      {t.downloadOffline}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectRouteAndOpenMap(route.id)}
                  className="flex-1 min-w-[120px] min-h-11 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold px-3 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MapPin className="w-4 h-4" />
                  {t.openMap}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectRouteAndStartTimer(route.id)}
                  className="w-full sm:w-auto min-h-11 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold px-3 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  {t.startTimer}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
