import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudSun,
  Download,
  FileUp,
  MapPin,
  Shield,
  Trash2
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
  const gradId = useId();
  if (profile.length < 2) return null;

  const min = Math.min(...profile);
  const max = Math.max(...profile);
  const span = Math.max(10, max - min);
  const width = 260;
  const height = 46;

  const points = profile.map((val, idx) => {
    const x = (idx / (profile.length - 1)) * width;
    const y = height - 6 - ((val - min) / span) * (height - 12);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const areaPoints = `0,${height} ${points.join(' ')} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-11 overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(56, 189, 248, 0.24)" />
          <stop offset="100%" stopColor="rgba(56, 189, 248, 0.0)" />
        </linearGradient>
      </defs>
      <line
        x1="0"
        y1={height * 0.28}
        x2={width}
        y2={height * 0.28}
        stroke="rgba(255, 255, 255, 0.06)"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <line
        x1="0"
        y1={height * 0.68}
        x2={width}
        y2={height * 0.68}
        stroke="rgba(255, 255, 255, 0.06)"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <polygon points={areaPoints} fill={`url(#${gradId})`} />
      <polyline
        fill="none"
        stroke="#38BDF8"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}

const DIFFICULTY_DOT_COLOR: Record<MountainRoute['difficulty'], string> = {
  easy: '#10B981',
  moderate: '#F59E0B',
  hard: '#EF4444'
};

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

  const filterKeys: Array<'all' | RegionCode> = hasCustomRoutes
    ? ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken', 'custom']
    : ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-white">{t.title}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => gpxInputRef.current?.click()}
          className="btn-tactile hover-surface shrink-0 min-h-10 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] px-3 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <FileUp className="w-3.5 h-3.5 text-sky-400" />
          <span>{t.importGpx}</span>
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
          className={`rounded-xl ring-1 px-3.5 py-2.5 text-xs font-medium ${
            gpxFeedback.ok
              ? 'bg-emerald-500/10 ring-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 ring-red-500/30 text-red-200'
          }`}
        >
          {gpxFeedback.msg}
        </div>
      )}

      {/* Region Filter Strip: edge-to-edge horizontal scroll on mobile */}
      <div
        role="tablist"
        aria-label={t.title}
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 py-0.5 sm:mx-0 sm:px-0 sm:flex-wrap"
      >
        {filterKeys.map((key) => {
          const active = regionFilter === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRegionFilter(key)}
              className={`btn-tactile shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
                active
                  ? 'bg-white text-slate-950 font-semibold shadow-xs'
                  : 'bg-[#10151C] ring-1 ring-inset ring-white/[0.07] text-slate-400 font-medium hover:text-slate-200'
              }`}
            >
              {t.regions[key]}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl bg-amber-500/[0.06] ring-1 ring-amber-500/20 px-3.5 py-2.5 text-xs text-slate-300 flex items-start gap-2.5 leading-relaxed">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>{t.baselineNotice}</span>
      </div>

      <div className="space-y-3.5">
        {filteredRoutes.map((route) => {
          const pack = packs[route.id];
          const weather = weatherMap[route.id];
          const isDownloading = downloadingId === route.id;
          const downloadPct =
            isDownloading && progress && progress.total > 0
              ? Math.round((progress.done / progress.total) * 100)
              : 0;
          const isSelected = selectedRouteId === route.id;
          const turnBack = weather
            ? computeTurnBackTime(weather.data.sunsetIso, route.estimatedHours)
            : null;
          const prof = route.elevationProfile;

          return (
            <article
              key={route.id}
              className={`surface-card p-4 sm:p-5 transition-colors ${
                isSelected ? 'ring-1 ring-sky-400/45' : ''
              }`}
            >
              {/* Route Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium">
                    <span className="text-sky-400">{route.region[lang]}</span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {route.isCustom ? 'GPX' : 'OSM'} · {route.polyline.length} {t.osmPointsBadge}
                    </span>
                  </div>
                  <h3 className="text-[17px] sm:text-lg font-semibold text-white mt-0.5 leading-snug">
                    {route.name[lang]}
                  </h3>
                </div>

                {/* Dot-status difficulty indicator */}
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 shrink-0 pt-0.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: DIFFICULTY_DOT_COLOR[route.difficulty] }}
                  />
                  <span>{t.difficulty[route.difficulty]}</span>
                </div>
              </div>

              <p className="text-[13px] sm:text-sm text-slate-300 mt-2 leading-relaxed">
                {route.summary[lang]}
              </p>

              {route.borderPermitRequired && (
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 ring-1 ring-amber-500/25 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>{t.borderPermit}</span>
                </div>
              )}

              {/* Hairline-divided Telemetry Strip */}
              <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/[0.06] border-y border-white/[0.06] py-2.5">
                <div className="pr-2.5">
                  <div className="text-[11px] text-slate-400">{t.elevation}</div>
                  <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                    {route.minElevationM}–{route.maxElevationM} м
                  </div>
                </div>
                <div className="px-3">
                  <div className="text-[11px] text-slate-400">{t.distance}</div>
                  <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                    {route.distanceKm} км
                  </div>
                </div>
                <div className="pl-3">
                  <div className="text-[11px] text-slate-400">{t.duration}</div>
                  <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                    ~{route.estimatedHours} ч
                  </div>
                </div>
              </div>

              {/* Crafted Elevation Profile */}
              {prof && prof.length >= 2 && (
                <div className="mt-3 pt-0.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>{t.elevationProfile}</span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {prof[0]} м → {prof[prof.length - 1]} м
                    </span>
                  </div>
                  <ElevationSparkline profile={prof} />
                </div>
              )}

              {/* Unified Summit Weather & Turn-back Inset */}
              <div className="surface-inset px-3.5 py-2.5 mt-3">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                  <span className="flex items-center gap-1.5 font-medium text-slate-200">
                    <CloudSun className="w-3.5 h-3.5 text-sky-400" />
                    {t.weatherTitle}
                  </span>
                  {weather?.source === 'cache' && (
                    <span className="text-[11px] text-slate-500">{t.weatherCached}</span>
                  )}
                </div>

                {weather ? (
                  <div>
                    <div className="grid grid-cols-2 gap-y-2.5 gap-x-3 sm:grid-cols-4 sm:gap-x-0 sm:gap-y-0 sm:divide-x divide-white/[0.06]">
                      <div className="sm:pr-2">
                        <div className="text-[11px] text-slate-400">
                          {t.weatherSummit}
                        </div>
                        <div className="text-[13px] font-semibold text-white tabular-nums mt-0.5">
                          {weather.data.currentTempC}°C
                        </div>
                      </div>
                      <div className="sm:px-2">
                        <div className="text-[11px] text-slate-400">{t.weatherNight}</div>
                        <div
                          className={`text-[13px] font-semibold tabular-nums mt-0.5 ${
                            weather.data.minTempTonightC <= 0 ? 'text-sky-300' : 'text-white'
                          }`}
                        >
                          {weather.data.minTempTonightC}°C
                        </div>
                      </div>
                      <div className="sm:px-2">
                        <div className="text-[11px] text-slate-400">{t.weatherWind}</div>
                        <div className="text-[13px] font-semibold text-white tabular-nums mt-0.5">
                          {weather.data.windSpeedKmh} km/h
                        </div>
                      </div>
                      <div className="sm:pl-2">
                        <div className="text-[11px] text-slate-400">
                          {t.weatherSunset}
                        </div>
                        <div className="text-[13px] font-semibold text-amber-300 tabular-nums mt-0.5">
                          {formatTimeHM(weather.data.sunsetIso)}
                        </div>
                      </div>
                    </div>

                    {turnBack && (
                      <div className="border-t border-white/[0.05] mt-2.5 pt-2 flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-300">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                              turnBack.isPastDeadline ? 'bg-amber-400' : 'bg-emerald-400'
                            }`}
                          />
                          <span>
                            {turnBack.isPastDeadline
                              ? t.turnBackLate
                              : `${t.turnBackBy}: ${turnBack.turnBackHM}`}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-medium text-slate-200 shrink-0">
                          {turnBack.turnBackHM}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">{t.weatherUnavailable}</div>
                )}
              </div>

              {/* Action Hierarchy: 1 Primary CTA + Quiet Secondaries */}
              <div className="mt-3.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onSelectRouteAndOpenMap(route.id)}
                  className="btn-tactile flex-1 min-w-[135px] min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-semibold px-3.5 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span>{t.openMap}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectRouteAndStartTimer(route.id)}
                  className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-slate-200 text-xs font-medium px-3 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{t.startTimer}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleDownload(route)}
                  disabled={Boolean(downloadingId)}
                  className={`btn-tactile relative overflow-hidden min-h-11 rounded-xl px-3 text-xs font-medium flex items-center justify-center gap-1.5 ring-1 ring-inset cursor-pointer tabular-nums ${
                    pack
                      ? 'bg-emerald-500/10 ring-emerald-500/35 text-emerald-300'
                      : 'hover-surface bg-white/[0.05] ring-white/[0.09] text-slate-200'
                  }`}
                >
                  {isDownloading && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 bg-sky-400/20 transition-all duration-150"
                      style={{ width: `${downloadPct}%` }}
                    />
                  )}
                  {isDownloading ? (
                    <>
                      <Download className="w-3.5 h-3.5 relative z-10 text-sky-400" />
                      <span className="relative z-10">
                        {t.downloading} {downloadPct}%
                      </span>
                    </>
                  ) : pack ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        {t.offlineReady} ({pack.tileCount})
                      </span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{t.downloadOffline}</span>
                    </>
                  )}
                </button>

                {route.isCustom && (
                  <button
                    type="button"
                    onClick={() => void onDeleteCustomRoute(route.id)}
                    aria-label={t.deleteCustom}
                    className="btn-tactile min-h-11 w-11 rounded-xl bg-red-500/10 hover:bg-red-500/20 ring-1 ring-inset ring-red-500/25 text-red-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
