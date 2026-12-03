import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudSun,
  Download,
  FileUp,
  MapPin,
  Mountain,
  Shield,
  Sunset,
  Trash2,
  Wind
} from 'lucide-react';
import { type MountainRoute, type RegionCode } from '../../data/routes';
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
import { parseGpxToRoute } from '../../utils/gpx';

interface RoutesViewProps {
  lang: Language;
  t: TranslationDict['routes'];
  routes: MountainRoute[];
  selectedRouteId: string;
  onSelectRouteAndOpenMap: (routeId: string) => void;
  onSelectRouteAndStartTimer: (routeId: string) => void;
  onImportCustomRoute: (route: MountainRoute) => Promise<void>;
  onDeleteCustomRoute: (id: string) => Promise<void>;
}

function ElevationSparkline({ profile }: { profile: number[] }) {
  if (profile.length < 2) return null;
  const min = Math.min(...profile);
  const max = Math.max(...profile);
  const span = Math.max(10, max - min);
  const width = 220;
  const height = 38;

  const points = profile.map((val, idx) => {
    const x = (idx / (profile.length - 1)) * width;
    const y = height - 4 - ((val - min) / span) * (height - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const areaPoints = `0,${height} ${points.join(' ')} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-10 overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polygon points={areaPoints} fill="rgba(56, 189, 248, 0.16)" />
      <polyline
        fill="none"
        stroke="#38BDF8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}

export function RoutesView({
  lang,
  t,
  routes,
  selectedRouteId,
  onSelectRouteAndOpenMap,
  onSelectRouteAndStartTimer,
  onImportCustomRoute,
  onDeleteCustomRoute
}: RoutesViewProps) {
  const [packs, setPacks] = useState<Record<string, OfflinePackRecord>>({});
  const [weatherMap, setWeatherMap] = useState<Record<string, WeatherResult | null>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [regionFilter, setRegionFilter] = useState<'all' | RegionCode>('all');
  const [gpxFeedback, setGpxFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);

  const hasCustomRoutes = useMemo(() => routes.some((r) => r.isCustom), [routes]);

  const filteredRoutes = useMemo(() => {
    if (regionFilter === 'all') return routes;
    return routes.filter((r) => r.regionCode === regionFilter);
  }, [routes, regionFilter]);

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
      for (const route of routes) {
        if (weatherMap[route.id] !== undefined) continue;
        const w = await getMountainWeather(route);
        if (cancelled) return;
        setWeatherMap((prev) => ({ ...prev, [route.id]: w }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routes]);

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

  const handleGpxImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseGpxToRoute(text, file.name);
      await onImportCustomRoute(parsed);
      setRegionFilter('custom');
      setGpxFeedback({ ok: true, msg: `${t.gpxImported} (${parsed.name[lang]})` });
    } catch {
      setGpxFeedback({ ok: false, msg: t.gpxInvalid });
    } finally {
      e.target.value = '';
      window.setTimeout(() => setGpxFeedback(null), 4000);
    }
  };

  const difficultyStyles: Record<MountainRoute['difficulty'], string> = {
    easy: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    moderate: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    hard: 'bg-red-500/15 text-red-300 border-red-500/30'
  };

  const filterKeys: Array<'all' | RegionCode> = hasCustomRoutes
    ? ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken', 'custom']
    : ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">{t.title}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => gpxInputRef.current?.click()}
          className="shrink-0 min-h-10 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 px-3 text-xs font-bold text-sky-300 flex items-center gap-1.5 cursor-pointer"
        >
          <FileUp className="w-4 h-4" />
          {t.importGpx}
        </button>
        <input
          ref={gpxInputRef}
          type="file"
          accept=".gpx,.xml,application/gpx+xml,text/xml"
          onChange={(e) => void handleGpxImport(e)}
          className="hidden"
        />
      </div>

      {gpxFeedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            gpxFeedback.ok
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-red-500/15 border-red-500/40 text-red-200'
          }`}
        >
          {gpxFeedback.msg}
        </div>
      )}

      {/* Region Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {filterKeys.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setRegionFilter(key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
              regionFilter === key
                ? 'bg-sky-600 border-sky-500 text-white'
                : 'bg-[#131A22] border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            {t.regions[key]}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-300 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>{t.baselineNotice}</span>
      </div>

      <div className="space-y-4">
        {filteredRoutes.map((route) => {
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
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      difficultyStyles[route.difficulty]
                    }`}
                  >
                    {t.difficulty[route.difficulty]}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {route.isCustom ? 'GPX' : 'OSM'} • {route.polyline.length} {t.osmPointsBadge}
                  </span>
                </div>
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

              {/* SVG Elevation Profile Sparkline */}
              {route.elevationProfile && route.elevationProfile.length >= 2 && (
                <div className="mt-2.5 rounded-xl bg-[#0B0F14] border border-slate-800/80 px-3 py-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>{t.elevationProfile}</span>
                    <span className="font-mono text-slate-300">
                      {route.elevationProfile[0]} м → {route.elevationProfile[route.elevationProfile.length - 1]} м
                    </span>
                  </div>
                  <ElevationSparkline profile={route.elevationProfile} />
                </div>
              )}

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
                  className="flex-1 sm:w-auto min-h-11 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold px-3 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  {t.startTimer}
                </button>

                {route.isCustom && (
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomRoute(route.id)}
                    aria-label={t.deleteCustom}
                    className="min-h-11 rounded-xl bg-red-950/50 hover:bg-red-900/60 border border-red-500/40 text-red-300 text-xs font-bold px-3 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
