import { MySubmissions } from './MySubmissions';
import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Backpack,
  Bot,
  Check,
  CheckCircle2,
  CloudLightning,
  CloudSun,
  Download,
  FileUp,
  GitBranch,
  MapPin,
  Search,
  Send,
  Share2,
  Shield,
  Smartphone,
  Snowflake,
  HeartPulse,
  Info,
  ChevronDown,
  Compass,
  BadgeCheck,
  Trash2,
  Instagram,
  X,
  MapPinPlus
} from 'lucide-react';
import { type MountainRoute, type RegionCode, type RouteCategory, withRouteTrack } from '../../data/routes';
import { type OfflinePackRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import { Readiness } from './Readiness';
import { checkedPacks, createPackSession, estimateTiles, packPercent } from '../../services/offlinePack';
import {
  computeTurnBackTime,
  formatTimeHM,
  getMountainWeather,
  type WeatherResult
} from '../../services/weather';
import { buildRouteShareUrl, type Language } from '../../utils/geo';
import { noTrailKm } from '../../utils/noTrail';
import { buildGearList } from '../../utils/gear';
import { ALTITUDE_TEXT, altitudeAdvice } from '../../utils/altitude';
import { DayPlan } from './DayPlan';
import { SnowNote } from './SnowNote';
import { OSM_RELATION_AUTHORS } from '../../data/osmRelationAuthors';
import { TRANSLATIONS } from '../../i18n/translations';
import { useRouteChecks } from '../../services/routeChecks';
import { formatWalkedOn, latestCheckByRoute } from '../../utils/routeCheck';
import { ROUTE_CHECK_TEXT } from './routeCheckText';
import { ROUTE_PROPOSAL_TEXT } from './routeProposalText';
import { bishkekMonth, IN_SEASON_FILTER, isInSeason, SEASON_NOTE, SEASON_TEXT, seasonWarning } from '../../utils/season';
import {
  filterAndSortCorridors,
  getVariantDisplayLabel,
  type RouteSortOption
} from '../../utils/routeGrouping';
import { publicAppOrigin } from '../../utils/publicOrigin';

// Story rendering (canvas + map tiles) loads only when someone opens the story preview.
const RouteCheckModal = lazy(() =>
  import('./RouteCheckModal').then((m) => ({ default: m.RouteCheckModal }))
);
const RouteProposalModal = lazy(() =>
  import('./RouteProposalModal').then((m) => ({ default: m.RouteProposalModal }))
);
const StoryPreviewModal = lazy(() =>
  import('../../components/StoryPreviewModal').then((m) => ({ default: m.StoryPreviewModal }))
);

interface RoutesViewProps {
  gpsFix: LiveGpsFix | null;
  lang: Language;
  t: TranslationDict['routes'];
  tSafety: TranslationDict['safety'];
  telegramPromo: TranslationDict['telegramPromo'];
  routes: MountainRoute[];
  selectedRouteId: string;
  onSelectRouteAndOpenMap: (routeId: string) => void;
  onSelectRouteAndStartTimer: (routeId: string) => void;
  onImportCustomRoutes: (routes: MountainRoute[]) => Promise<void>;
  onDeleteCustomRoute: (id: string) => Promise<void>;
  canShowPwaInstall?: boolean;
  showPwaInstallGuide?: boolean;
  onTriggerPwaInstall?: () => void;
  onClosePwaInstallGuide?: () => void;
  pwaInstall?: TranslationDict['pwaInstall'];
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

const CATEGORY_KEYS: Array<'all' | RouteCategory> = [
  'all',
  'day_hike',
  'multi_day',
  'lake',
  'waterfall',
  'summit_pass',
  'canyon_gorge',
  'hot_spring',
  'horse_mtb'
];

/**
 * Route cards drawn at first: fewer means a faster first screen on slow phones. More come with the
 * "Show more" button, not on scroll, so the cards under the list stay reachable.
 */
const FIRST_CARDS = 8;
const MORE_CARDS = 12;

export function RoutesView({
  lang,
  t,
  tSafety,
  telegramPromo,
  routes,
  selectedRouteId,
  gpsFix,
  onSelectRouteAndOpenMap,
  onSelectRouteAndStartTimer,
  onImportCustomRoutes,
  onDeleteCustomRoute,
  canShowPwaInstall,
  showPwaInstallGuide,
  onTriggerPwaInstall,
  onClosePwaInstallGuide,
  pwaInstall
}: RoutesViewProps) {
  const [packs, setPacks] = useState<Record<string, OfflinePackRecord>>({});
  const [weatherMap, setWeatherMap] = useState<Record<string, WeatherResult | null>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [copiedRouteId, setCopiedRouteId] = useState<string | null>(null);

  const [regionFilter, setRegionFilter] = useState<'all' | RegionCode>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | RouteCategory>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | MountainRoute['difficulty']>('all');
  // Winter: hide routes above 3000 m (deep snow, avalanches). Shown only when it hides something.
  const [inSeasonOnly, setInSeasonOnly] = useState(false);
  const seasonMonth = useMemo(() => bishkekMonth(), []);
  const hasOffSeasonRoutes = useMemo(() => routes.some((r) => !isInSeason(r, seasonMonth)), [routes, seasonMonth]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<RouteSortOption>('featured');
  const [visibleLimit, setVisibleLimit] = useState(FIRST_CARDS);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  const [gpxFeedback, setGpxFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);

  const hasCustomRoutes = useMemo(() => routes.some((r) => r.isCustom), [routes]);

  const regionCounts = useMemo(() => {
    const counts: Record<string, number> = { all: routes.length };
    for (const r of routes) {
      counts[r.regionCode] = (counts[r.regionCode] ?? 0) + 1;
    }
    return counts;
  }, [routes]);

  const filteredCorridors = useMemo(
    () =>
      filterAndSortCorridors(inSeasonOnly ? routes.filter((r) => isInSeason(r, seasonMonth)) : routes, {
        regionFilter,
        categoryFilter,
        difficultyFilter,
        searchQuery,
        sortBy
      }),
    [routes, inSeasonOnly, seasonMonth, regionFilter, categoryFilter, difficultyFilter, searchQuery, sortBy]
  );

  const totalMatchingRoutes = useMemo(
    () => filteredCorridors.reduce((acc, g) => acc + g.variants.length, 0),
    [filteredCorridors]
  );

  // Reset pagination when filters/search change
  useEffect(() => {
    setVisibleLimit(FIRST_CARDS);
  }, [inSeasonOnly, regionFilter, categoryFilter, difficultyFilter, searchQuery, sortBy]);

  const visibleCorridors = useMemo(
    () => filteredCorridors.slice(0, visibleLimit),
    [filteredCorridors, visibleLimit]
  );

  // Resolve active displayed variant for each visible corridor
  const visibleActiveRoutes = useMemo(() => {
    return visibleCorridors.map((group) => {
      const explicitId = selectedVariants[group.corridorKey];
      const byExplicit = explicitId ? group.variants.find((v) => v.id === explicitId) : undefined;
      const byGlobalSelected = group.variants.find((v) => v.id === selectedRouteId);
      const activeRoute = byExplicit ?? byGlobalSelected ?? group.primary;
      return { group, activeRoute };
    });
  }, [visibleCorridors, selectedVariants, selectedRouteId]);

  useEffect(() => {
    let cancelled = false;
    checkedPacks(routes).then(checked => {
      if (!cancelled) setPacks(current => ({ ...checked, ...current }));
    }).catch(() => {
      // Without access to storage, keep the readiness indicators unchecked.
    });
    return () => { cancelled = true; };
  }, [routes]);

  // Lazy-fetch summit weather ONLY for currently visible active corridor routes
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const { activeRoute } of visibleActiveRoutes) {
        if (weatherMap[activeRoute.id] !== undefined) continue;
        const w = await getMountainWeather(activeRoute);
        if (cancelled) return;
        setWeatherMap((prev) => ({ ...prev, [activeRoute.id]: w }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // weatherMap is read as a cache; depending on it would refetch after every result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleActiveRoutes]);

  const [regionPack, setRegionPack] = useState<{ index: number; total: number; region: RegionCode | 'all' } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const regionPackCancelRef = useRef(false);
  useEffect(() => () => { regionPackCancelRef.current = true; }, []);
  const regionRoutes = useMemo(
    () => routes.filter(r => r.regionCode === (regionPack?.region ?? regionFilter)),
    [routes, regionFilter, regionPack?.region]
  );
  const tileEstimate = useMemo(() => estimateTiles(regionRoutes), [regionRoutes]);
  const regionMissing = regionRoutes.filter(r => packPercent(packs[r.id]) !== 100);

  const handleDownload = async (single?: MountainRoute) => {
    if (downloadingId) return;
    const queue = single ? [single] : regionMissing;
    const download = createPackSession();
    regionPackCancelRef.current = false;
    setFailedId(null);
    try {
      for (const [i, route] of queue.entries()) {
        if (regionPackCancelRef.current) break;
        if (!single) setRegionPack({ index: i + 1, total: queue.length, region: regionFilter });
        setDownloadingId(route.id);
        setProgress(null);
        try {
          const updated = await download(await withRouteTrack(route), setProgress);
          setPacks(prev => ({ ...prev, [route.id]: updated }));
          if (packPercent(updated) < 100) setFailedId(route.id);
          if (!updated.tileCount || !navigator.onLine) break;
        } catch {
          setFailedId(route.id);
          break;
        }
      }
    } finally {
      setDownloadingId(null);
      setProgress(null);
      setRegionPack(null);
    }
  };

  const handleGpxImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    if (files.length === 0) return;
    const imported: MountainRoute[] = [];
    for (const file of files) {
      try {
        const text = await file.text();
        const { parseGpxFileToRoutes } = await import('../../utils/gpx');
        const parsedList = parseGpxFileToRoutes(text, file.name);
        imported.push(...parsedList);
      } catch {
        // skip invalid file and continue batch
      }
    }
    e.target.value = '';

    if (imported.length > 0) {
      await onImportCustomRoutes(imported);
      setRegionFilter('custom');
      setCategoryFilter('all');
      setDifficultyFilter('all');
      setSearchQuery('');
      setGpxFeedback({
        ok: true,
        msg:
          imported.length === 1
            ? `${t.gpxImported} (${imported[0].name[lang]})`
            : `${t.gpxImported} (+${imported.length})`
      });
    } else {
      setGpxFeedback({ ok: false, msg: t.gpxInvalid });
    }
    window.setTimeout(() => setGpxFeedback(null), 4500);
  };

  const handleShareRoute = async (route: MountainRoute) => {
    const shareUrl = buildRouteShareUrl(publicAppOrigin(), route.id, lang, !route.isCustom);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${route.name[lang]} — AlaToo Guard`,
          url: shareUrl
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedRouteId(route.id);
      window.setTimeout(() => {
        setCopiedRouteId((prev) => (prev === route.id ? null : prev));
      }, 2200);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  const [storyRoute, setStoryRoute] = useState<MountainRoute | null>(null);
  const [checkRoute, setCheckRoute] = useState<MountainRoute | null>(null);
  const [proposeOpen, setProposeOpen] = useState(false);
  const rpText = ROUTE_PROPOSAL_TEXT[lang];
  const routeChecks = useRouteChecks();
  const checkByRoute = useMemo(() => latestCheckByRoute(routeChecks), [routeChecks]);
  const rcText = ROUTE_CHECK_TEXT[lang];
  const currentMonth = useMemo(() => bishkekMonth(), []);
  const todayDate = useMemo(() => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10), []);

  const resetAllFilters = () => {
    setRegionFilter('all');
    setCategoryFilter('all');
    setDifficultyFilter('all');
    setSearchQuery('');
    setSortBy('featured');
  };

  const filterKeys: Array<'all' | RegionCode> = hasCustomRoutes
    ? ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken', 'custom']
    : ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

  const hasActiveFilter =
    regionFilter !== 'all' ||
    categoryFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    searchQuery.trim().length > 0 ||
    sortBy !== 'featured';

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div>
          <h2 className="text-xl font-semibold text-white">{t.title}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canShowPwaInstall && pwaInstall && onTriggerPwaInstall && (
            <button
              type="button"
              onClick={onTriggerPwaInstall}
              className="btn-tactile min-h-10 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 ring-1 ring-inset ring-sky-400/35 px-3 text-xs font-semibold text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>{pwaInstall.installBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => gpxInputRef.current?.click()}
            className="btn-tactile hover-surface min-h-10 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] px-3 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{t.importGpx}</span>
          </button>
        </div>
        <input
          ref={gpxInputRef}
          type="file"
          multiple
          accept=".gpx,.xml,application/gpx+xml,text/xml"
          onChange={(e) => void handleGpxImport(e)}
          className="hidden"
        />
      </div>

      {canShowPwaInstall && showPwaInstallGuide && pwaInstall && (
        <div className="surface-card ring-1 ring-sky-400/30 bg-sky-500/[0.06] p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
              <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{pwaInstall.guideTitle}</span>
            </div>
            {onClosePwaInstallGuide && (
              <button
                type="button"
                onClick={onClosePwaInstallGuide}
                aria-label={pwaInstall.closeBtn}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-xs text-slate-200 leading-relaxed">{pwaInstall.iosStep}</p>
          <p className="text-xs text-amber-300 leading-relaxed">{pwaInstall.inAppNote}</p>
        </div>
      )}

      {/* Instant Search Bar */}
      <div className="relative">
        <Search
          aria-hidden="true"
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className="field-input w-full min-h-11 pl-10 pr-9"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t.clearFilters}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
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

      {/* Region Filter Strip */}
      <div
        role="tablist"
        aria-label={t.title}
        className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar -mx-3.5 px-3.5 py-0.5 sm:mx-0 sm:px-0 sm:flex-wrap"
      >
        {filterKeys.map((key) => {
          const active = regionFilter === key;
          const cnt = regionCounts[key] ?? 0;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRegionFilter(key)}
              className={`btn-tactile tap-target min-h-9 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'bg-white text-slate-950 font-semibold shadow-xs'
                  : 'bg-[#10151C] ring-1 ring-inset ring-white/[0.07] text-slate-400 font-medium hover:text-slate-200'
              }`}
            >
              <span>{t.regions[key]}</span>
              <span
                className={`font-mono tabular-nums text-xs ${
                  active ? 'text-slate-700' : 'text-slate-400'
                }`}
              >
                {cnt}
              </span>
            </button>
          );
        })}
      </div>

      {/* Use-Case Scenario Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar -mx-3.5 px-3.5 py-0.5 sm:mx-0 sm:px-0 sm:flex-wrap">
        {hasOffSeasonRoutes && (
          <button
            type="button"
            aria-pressed={inSeasonOnly}
            title={SEASON_NOTE[lang]}
            onClick={() => setInSeasonOnly((v) => !v)}
            className={`btn-tactile tap-target min-h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
              inSeasonOnly
                ? 'bg-emerald-500/20 ring-1 ring-inset ring-emerald-400/50 text-emerald-200'
                : 'bg-[#090D12] ring-1 ring-inset ring-emerald-400/25 text-emerald-300/90 hover:text-emerald-200'
            }`}
          >
            {IN_SEASON_FILTER[lang]}
          </button>
        )}
        {CATEGORY_KEYS.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              aria-pressed={active}
              onClick={() => setCategoryFilter(cat)}
              className={`btn-tactile tap-target min-h-9 shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                active
                  ? 'bg-sky-500/20 ring-1 ring-inset ring-sky-400/50 text-sky-200'
                  : 'bg-[#090D12] ring-1 ring-inset ring-white/[0.06] text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.categories[cat]}
            </button>
          );
        })}
      </div>

      {/* Difficulty & Sort + Counter Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar">
          {(['all', 'easy', 'moderate', 'hard'] as const).map((diff) => {
            const active = difficultyFilter === diff;
            return (
              <button
                key={diff}
                type="button"
                aria-pressed={active}
                onClick={() => setDifficultyFilter(diff)}
                className={`btn-tactile tap-target min-h-9 shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-white/[0.12] ring-1 ring-white/25 text-white'
                    : 'bg-[#10151C] ring-1 ring-white/[0.06] text-slate-400 hover:text-slate-200'
                }`}
              >
                {diff !== 'all' && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: DIFFICULTY_DOT_COLOR[diff] }}
                  />
                )}
                <span>{diff === 'all' ? t.anyDifficulty : t.difficulty[diff]}</span>
              </button>
            );
          })}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as RouteSortOption)}
          aria-label="Sort routes"
          className="field-input min-h-9 px-2.5 text-xs font-medium shrink-0"
        >
          {(Object.keys(t.sortOptions) as RouteSortOption[]).map((k) => (
            <option key={k} value={k}>
              {t.sortOptions[k]}
            </option>
          ))}
        </select>
      </div>

      {regionRoutes.length > 0 && (
        <div className="surface-card px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2 min-w-0">
            <Download className="w-4 h-4 text-emerald-400 shrink-0 mt-px" />
            <div className="min-w-0">
              <div className="font-semibold text-white">
                {regionPack
                  ? t.regionPackProgress.replace('{i}', String(regionPack.index)).replace('{n}', String(regionPack.total))
                  : regionMissing.length === 0
                    ? t.regionPackDone.replace('{n}', String(regionRoutes.length))
                    : t.regionPackTitle.replace('{n}', String(regionMissing.length))}
              </div>
              <div className="text-slate-400 mt-0.5">
                {t.regions[regionPack?.region ?? regionFilter]} · {t.areaEstimate
                  .replace('{n}', String(regionRoutes.length)).replace('{tiles}', tileEstimate?.toString() ?? '…')}
                <br />{t.regionPackHint}
                {regionRoutes.some(r => r.id === failedId) && <div className="text-amber-300">{t.packFailed}</div>}
              </div>
            </div>
          </div>
          {regionPack ? (
            <button
              type="button"
              onClick={() => {
                regionPackCancelRef.current = true;
              }}
              className="btn-tactile min-h-10 rounded-xl bg-white/[0.06] ring-1 ring-inset ring-white/[0.1] px-3 font-medium text-slate-100 cursor-pointer"
            >
              {t.regionPackCancel}
            </button>
          ) : (
            regionMissing.length > 0 && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={Boolean(downloadingId) || tileEstimate === null}
                className="btn-tactile min-h-10 rounded-xl bg-emerald-500/15 ring-1 ring-inset ring-emerald-400/30 px-3 font-semibold text-emerald-200 cursor-pointer disabled:opacity-50 disabled:cursor-default"
              >
                {regionRoutes.some(r => packs[r.id] || failedId === r.id) ? t.resume : t.regionPackBtn}
              </button>
            )
          )}
        </div>
      )}

      {/* Result Counter Bar */}
      <div className="flex items-center justify-between gap-2 text-xs text-slate-400 px-0.5">
        <span className="tabular-nums">
          <strong className="text-white font-semibold">{totalMatchingRoutes}</strong>{' '}
          {t.statsRoutes} ·{' '}
          <strong className="text-slate-200 font-medium">{filteredCorridors.length}</strong>{' '}
          {t.statsCorridors}
        </span>
        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            {t.clearFilters}
          </button>
        )}
      </div>

      <div className="rounded-xl bg-amber-500/[0.06] ring-1 ring-amber-500/20 px-3.5 py-2.5 text-xs text-slate-300 flex items-start gap-2.5 leading-relaxed">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>{t.baselineNotice}</span>
      </div>

      {filteredCorridors.length === 0 ? (
        <div className="surface-card p-6 text-center space-y-3">
          <div className="text-sm text-slate-300">{t.noResults}</div>
          <button
            type="button"
            onClick={resetAllFilters}
            className="btn-tactile min-h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs px-4 cursor-pointer"
          >
            {t.clearFilters}
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleActiveRoutes.map(({ group, activeRoute: route }) => {
            const saved = packs[route.id];
            const pack = packPercent(saved) === 100 ? saved : undefined;
            const weather = weatherMap[route.id];
            const isDownloading = downloadingId === route.id;
            const downloadPct =
              isDownloading && progress && progress.total > 0
                ? Math.floor((progress.done / progress.total) * 100)
                : 0;
            const isSelected = selectedRouteId === route.id;
            const turnBack = weather
              ? computeTurnBackTime(weather.data.sunsetIso, route.estimatedHours)
              : null;
            const prof = route.elevationProfile;
            const hasVariants = group.variants.length > 1;
            const latestCheck = route.isCustom ? undefined : checkByRoute[route.id];
            const guideTrack = route.guideTrack;
            const routeNoTrailKm = noTrailKm(route.polyline, route.noTrail);
            // A "differs" report is settled once a guide's track from that day or later replaced the line.
            const guideCheck =
              latestCheck?.verdict === 'differs' && guideTrack && latestCheck.walkedOn <= guideTrack.walkedOn
                ? undefined
                : latestCheck;
            const guideConfirmed = guideCheck?.verdict === 'matches';
            const sourceLabel = guideConfirmed
              ? rcText.badge
              : guideTrack
                ? t.sourceGuide
                : route.isCustom || route.sourceTag === 'gpx'
                ? t.sourceGpx
                : route.sourceTag === 'curated'
                  ? t.sourceCurated
                  : t.sourceOsm;
            const guideWho = guideCheck
              ? `${guideCheck.guideName}${guideCheck.guideOrg ? ` (${guideCheck.guideOrg})` : ''}`
              : '';
            const osmRelationId = route.id.startsWith('osm-rel-') ? route.id.slice('osm-rel-'.length) : null;
            const osmAuthor = osmRelationId ? OSM_RELATION_AUTHORS[osmRelationId] : undefined;
            // Once a guide confirmed the route, "nobody has checked it" would be wrong.
            const sourceNote = guideTrack
              ? t.sourceNoteGuide
                  .replace('{who}', `${guideTrack.guideName}${guideTrack.guideOrg ? ` (${guideTrack.guideOrg})` : ''}`)
                  .replace('{date}', formatWalkedOn(guideTrack.walkedOn))
              : guideConfirmed || route.isCustom || route.sourceTag === 'gpx'
                ? null
                : route.sourceTag === 'curated'
                  ? t.sourceNoteCurated
                  : osmAuthor
                    ? t.sourceNoteOsmBy.replace('{who}', osmAuthor[0]).replace('{year}', String(osmAuthor[1]))
                    : t.sourceNoteOsm;

            return (
              <article
                key={group.corridorKey}
                className={`surface-card route-card p-4 sm:p-5 transition-colors ${
                  isSelected ? 'ring-1 ring-sky-400/45' : ''
                }`}
              >
                {/* Route Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium">
                      <span className="text-sky-400">{route.region[lang]}</span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          guideConfirmed || guideTrack
                            ? 'text-emerald-300'
                            : route.sourceTag === 'curated'
                              ? 'text-amber-300'
                              : 'text-slate-400'
                        }
                      >
                        {sourceLabel}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {route.polyline.length || route.trackPointCount || 0} {t.osmPointsBadge}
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

                {/* Corridor Variations Switcher */}
                {hasVariants && (
                  <div className="mt-2.5 pt-2 border-t border-white/[0.05] space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                      <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>
                        {t.variationsLabel} ({group.variants.length}):
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar pb-0.5">
                      {group.variants.map((variant, vIdx) => {
                        const activeVar = variant.id === route.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            aria-pressed={activeVar}
                            onClick={() =>
                              setSelectedVariants((prev) => ({
                                ...prev,
                                [group.corridorKey]: variant.id
                              }))
                            }
                            className={`btn-tactile tap-target min-h-9 shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                              activeVar
                                ? 'bg-sky-500/20 ring-1 ring-inset ring-sky-400/60 text-sky-200 font-semibold'
                                : 'bg-[#090D12] ring-1 ring-inset ring-white/[0.07] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>{getVariantDisplayLabel(variant, vIdx, lang)}</span>
                            <span className="text-xs opacity-75">
                              ({variant.distanceKm} {lang === 'en' ? 'km' : 'км'})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <p className="text-[13px] sm:text-sm text-slate-300 mt-2 leading-relaxed">
                  {route.summary[lang]}
                </p>

                {guideCheck && (
                  <div
                    className={`mt-2 rounded-lg px-2.5 py-2 text-xs ring-1 ring-inset leading-relaxed ${
                      guideConfirmed
                        ? 'bg-emerald-500/[0.07] ring-emerald-400/25 text-emerald-100'
                        : 'bg-amber-500/[0.07] ring-amber-400/25 text-amber-100'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <BadgeCheck
                        className={`w-4 h-4 shrink-0 mt-px ${guideConfirmed ? 'text-emerald-400' : 'text-amber-400'}`}
                        aria-hidden="true"
                      />
                      <span>
                        {(guideConfirmed ? rcText.checkedBy : rcText.differsBy)(
                          guideWho,
                          formatWalkedOn(guideCheck.walkedOn)
                        )}
                      </span>
                    </div>
                    {guideCheck.note && <div className="mt-1 pl-6 text-slate-300">«{guideCheck.note}»</div>}
                  </div>
                )}

                {routeNoTrailKm >= 0.1 && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-amber-300" aria-hidden="true" />
                    <span>{t.noTrailNote.replace('{km}', routeNoTrailKm.toFixed(1))}</span>
                  </p>
                )}

                {sourceNote && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-slate-400">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-px text-slate-500" aria-hidden="true" />
                    <span>
                      {sourceNote}
                      {osmRelationId && !guideTrack && (
                        <>
                          {' '}
                          <a
                            href={`https://www.openstreetmap.org/relation/${osmRelationId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
                          >
                            {t.openInOsm}
                          </a>
                        </>
                      )}
                    </span>
                  </p>
                )}

                {(() => {
                  const season = seasonWarning(route, currentMonth);
                  if (!season) return null;
                  return (
                    <div
                      role="note"
                      className={`mt-2.5 rounded-lg px-2.5 py-2 text-xs ring-1 ring-inset ${
                        season.level === 'high'
                          ? 'bg-[#FF3B30]/10 ring-[#FF3B30]/25 text-red-100'
                          : 'bg-sky-500/[0.07] ring-sky-400/20 text-sky-100'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <Snowflake
                          className={`w-4 h-4 shrink-0 mt-px ${season.level === 'high' ? 'text-[#FF6B60]' : 'text-sky-300'}`}
                        />
                        <span className="leading-relaxed">{SEASON_TEXT[season.kind][lang]}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-1 pl-6">{SEASON_NOTE[lang]}</div>
                    </div>
                  );
                })()}

                {(() => {
                  const altitude = altitudeAdvice(route);
                  if (!altitude) return null;
                  const text = ALTITUDE_TEXT[lang];
                  return (
                    <details className="group mt-2 rounded-lg bg-violet-500/[0.07] ring-1 ring-inset ring-violet-400/20 px-2.5 py-2 text-xs text-violet-100">
                      <summary className="flex items-center gap-2 cursor-pointer list-none font-medium">
                        <HeartPulse className="w-4 h-4 shrink-0 text-violet-300" />
                        <span className="flex-1">{text.title}</span>
                        <ChevronDown className="w-3.5 h-3.5 text-violet-300 transition-transform group-open:rotate-180" />
                      </summary>
                      <ul className="mt-1.5 pl-6 space-y-1 leading-relaxed text-slate-300 list-disc marker:text-violet-300/60">
                        <li>{text.signs}</li>
                        <li>{altitude.multiDay ? text.multiDay : text.dayTrip}</li>
                        <li className="text-red-200">{text.danger}</li>
                      </ul>
                    </details>
                  );
                })()}

                {route.borderPermitRequired && (
                  <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 ring-1 ring-amber-500/25 px-2 py-0.5 text-xs font-medium text-amber-300">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>{t.borderPermit}</span>
                  </div>
                )}

                {/* Hairline-divided Telemetry Strip */}
                <div className="mt-3.5 grid grid-cols-3 divide-x divide-white/[0.06] border-y border-white/[0.06] py-2.5">
                  <div className="pr-2.5">
                    <div className="text-xs text-slate-400">{t.elevation}</div>
                    <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                      {route.minElevationM}–{route.maxElevationM} {lang === 'en' ? 'm' : 'м'}
                    </div>
                  </div>
                  <div className="px-3">
                    <div className="text-xs text-slate-400">{t.distance}</div>
                    <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                      {route.distanceKm} {lang === 'en' ? 'km' : 'км'}
                    </div>
                  </div>
                  <div className="pl-3">
                    <div className="text-xs text-slate-400">{t.duration}</div>
                    <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                      ~{route.estimatedHours} {lang === 'en' ? 'h' : 'ч'}
                    </div>
                  </div>
                </div>

                {/* Crafted Elevation Profile */}
                {prof && prof.length >= 2 && (
                  <div className="mt-3 pt-0.5">
                    <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                      <span>{t.elevationProfile}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {prof[0]} {lang === 'en' ? 'm' : 'м'} → {prof[prof.length - 1]} {lang === 'en' ? 'm' : 'м'}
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
                      <span className="text-xs text-slate-400">{t.weatherCached}</span>
                    )}
                  </div>

                  {weather ? (
                    <div>
                      <div className="grid grid-cols-2 gap-y-2.5 gap-x-3 sm:grid-cols-4 sm:gap-x-0 sm:gap-y-0 sm:divide-x divide-white/[0.06]">
                        <div className="sm:pr-2">
                          <div className="text-xs text-slate-400">{t.weatherSummit}</div>
                          <div className="text-[13px] font-semibold text-white tabular-nums mt-0.5">
                            {weather.data.currentTempC}°C
                          </div>
                        </div>
                        <div className="sm:px-2">
                          <div className="text-xs text-slate-400">{t.weatherNight}</div>
                          <div
                            className={`text-[13px] font-semibold tabular-nums mt-0.5 ${
                              weather.data.minTempTonightC <= 0 ? 'text-sky-300' : 'text-white'
                            }`}
                          >
                            {weather.data.minTempTonightC}°C
                          </div>
                        </div>
                        <div className="sm:px-2">
                          <div className="text-xs text-slate-400">{t.weatherWind}</div>
                          <div className="text-[13px] font-semibold text-white tabular-nums mt-0.5">
                            {weather.data.windSpeedKmh} {t.windUnit}
                          </div>
                        </div>
                        <div className="sm:pl-2">
                          <div className="text-xs text-slate-400">{t.weatherSunset}</div>
                          <div className="text-[13px] font-semibold text-amber-300 tabular-nums mt-0.5">
                            {formatTimeHM(weather.data.sunsetIso)}
                          </div>
                        </div>
                      </div>

                      {weather.data.thunderstorm && (
                        <div
                          role="note"
                          className={`mt-2.5 rounded-lg px-2.5 py-2 flex items-start gap-2 text-xs ring-1 ring-inset ${
                            weather.data.thunderstorm.level === 'likely'
                              ? 'bg-[#FF3B30]/10 ring-[#FF3B30]/25 text-red-100'
                              : 'bg-amber-500/10 ring-amber-400/20 text-amber-100'
                          }`}
                        >
                          <CloudLightning
                            className={`w-4 h-4 shrink-0 mt-px ${
                              weather.data.thunderstorm.level === 'likely' ? 'text-[#FF6B60]' : 'text-amber-400'
                            }`}
                          />
                          <span>
                            <span className="font-semibold">
                              {weather.data.thunderstorm.level === 'likely' ? tSafety.stormLikely : tSafety.stormPossible}
                            </span>{' '}
                            {tSafety.stormAdvice.replace('{time}', weather.data.thunderstorm.fromHM)}
                          </span>
                        </div>
                      )}

                      <SnowNote snow={weather.data.days?.find((d) => d.date === todayDate)?.snow} lang={lang} />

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
                              {turnBack.isPastDeadline ? t.turnBackLate : t.turnBackBy}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums font-medium text-slate-200 shrink-0">
                            {turnBack.turnBackHM}
                          </span>
                        </div>
                      )}

                      {weather.data.days && (
                        <DayPlan days={weather.data.days} route={route} todayDate={todayDate} t={t} tSafety={tSafety} lang={lang} />
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">{t.weatherUnavailable}</div>
                  )}
                </div>

                <Readiness
                  key={route.id}
                  t={t}
                  route={route}
                  fix={gpsFix}
                  weather={weather}
                  onWeather={result => setWeatherMap(prev => ({ ...prev, [route.id]: result }))}
                  percent={isDownloading ? downloadPct : packPercent(saved)}
                  partial={Boolean(saved)}
                  failed={failedId === route.id}
                  busy={Boolean(downloadingId)}
                  downloading={isDownloading}
                  onDownload={() => void handleDownload(route)}
                  onTimer={() => onSelectRouteAndStartTimer(route.id)}
                />

                {/* Route-specific packing list */}
                <details className="group mt-3 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.06]">
                  <summary className="list-none cursor-pointer select-none min-h-11 px-3 flex items-center justify-between gap-2 text-xs font-medium text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Backpack className="w-3.5 h-3.5 text-emerald-400" />
                      {t.gearTitle}
                    </span>
                    <span className="text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true">
                      ▾
                    </span>
                  </summary>
                  <ul className="px-3 pb-3 pt-0.5 grid gap-1.5 text-xs text-slate-300">
                    {buildGearList(route, { nightTempC: weather?.data.minTempTonightC ?? null }).map((g) => (
                      <li key={g.id} className="flex items-start gap-2 leading-relaxed">
                        <Check className="w-3.5 h-3.5 mt-0.5 text-emerald-400 shrink-0" />
                        <span>{g.text[lang]}</span>
                      </li>
                    ))}
                  </ul>
                </details>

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
                        <span>{saved ? `${t.resume} · ${packPercent(saved)}%` : t.downloadOffline}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShareRoute(route)}
                    aria-label={copiedRouteId === route.id ? t.routeLinkCopied : t.shareRoute}
                    title={copiedRouteId === route.id ? t.routeLinkCopied : t.shareRoute}
                    className={`btn-tactile min-h-11 rounded-xl px-3 text-xs font-medium flex items-center justify-center gap-1.5 ring-1 ring-inset cursor-pointer ${
                      copiedRouteId === route.id
                        ? 'bg-emerald-500/15 ring-emerald-500/35 text-emerald-300'
                        : 'hover-surface bg-white/[0.05] ring-white/[0.09] text-slate-200'
                    }`}
                  >
                    {copiedRouteId === route.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{t.routeLinkCopied}</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="hidden sm:inline">{t.shareRoute}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStoryRoute(route)}
                    aria-label={t.storyBtn}
                    title={t.storyBtn}
                    aria-haspopup="dialog"
                    className="btn-tactile hover-surface min-h-11 rounded-xl px-3 text-xs font-medium flex items-center justify-center gap-1.5 ring-1 ring-inset bg-white/[0.05] ring-white/[0.09] text-slate-200 cursor-pointer"
                  >
                    <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                    <span className="hidden sm:inline">{t.storyBtn}</span>
                  </button>

                  {!route.isCustom && route.sourceTag !== 'gpx' && (
                    <button
                      type="button"
                      onClick={() => setCheckRoute(route)}
                      aria-haspopup="dialog"
                      className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-emerald-400/20 text-emerald-200 text-xs font-medium px-3 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{rcText.openBtn}</span>
                    </button>
                  )}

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

          {visibleLimit < filteredCorridors.length && (
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + MORE_CARDS)}
              className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-xs font-semibold text-slate-200 cursor-pointer tabular-nums"
            >
              {t.showMoreBtn} ({filteredCorridors.length - visibleLimit})
            </button>
          )}
        </div>
      )}

      <MySubmissions lang={lang} routes={routes} />

      <div className="surface-card p-4 space-y-2.5">
        <div className="flex items-start gap-2.5">
          <MapPinPlus className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-white">{rpText.cardTitle}</div>
            <p className="text-xs text-slate-400 leading-relaxed mt-0.5">{rpText.cardText}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setProposeOpen(true)}
          aria-haspopup="dialog"
          className="btn-tactile hover-surface w-full min-h-11 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-emerald-400/20 text-emerald-200 text-xs font-medium px-3 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>{rpText.openBtn}</span>
        </button>
      </div>

      {/* Channel, bot and Instagram: after the routes, so the list comes first. */}
      <div className="rounded-xl bg-sky-500/[0.07] ring-1 ring-inset ring-sky-400/25 p-3.5 space-y-3">
        <div className="flex items-start gap-2.5">
          <Send className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white">
              {telegramPromo.channelTitle}
            </div>
            <div className="text-xs text-slate-300 leading-relaxed mt-0.5">
              {telegramPromo.channelDesc}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex sm:items-center gap-2">
          <a
            href="https://t.me/alatooguard"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2 text-xs font-semibold text-slate-950 flex items-center justify-center gap-1.5 text-center"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>{telegramPromo.subscribeBtn}</span>
          </a>
          <a
            href="https://t.me/AlaTooGuardBot"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-[#10151C] ring-1 ring-inset ring-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 text-center"
          >
            <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{telegramPromo.botChipLabel}</span>
          </a>
          <a
            href="https://www.instagram.com/alatooguard/"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-[#10151C] ring-1 ring-inset ring-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 text-center min-[400px]:col-span-2 sm:col-span-1"
          >
            <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
            <span>{telegramPromo.instagramLabel}</span>
          </a>
        </div>
      </div>

      {proposeOpen && (
        <Suspense fallback={null}>
          <RouteProposalModal
            lang={lang}
            difficultyLabels={t.difficulty}
            recordBtnLabel={TRANSLATIONS[lang].map.startTracking}
            mapTabLabel={TRANSLATIONS[lang].tabs.map}
            onClose={() => setProposeOpen(false)}
          />
        </Suspense>
      )}

      {checkRoute && (
        <Suspense fallback={null}>
          <RouteCheckModal
            route={checkRoute}
            lang={lang}
            recordBtnLabel={TRANSLATIONS[lang].map.startTracking}
            mapTabLabel={TRANSLATIONS[lang].tabs.map}
            onClose={() => setCheckRoute(null)}
          />
        </Suspense>
      )}

      {storyRoute && (
        <Suspense fallback={null}>
          <StoryPreviewModal route={storyRoute} lang={lang} t={t} onClose={() => setStoryRoute(null)} />
        </Suspense>
      )}
    </div>
  );
}
