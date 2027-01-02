import { MySubmissions } from './MySubmissions';
import { Suspense, lazy, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  Download,
  FileUp,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  ChevronDown,
  Compass,
  Instagram,
  X,
  MapPinPlus
} from 'lucide-react';
import { type MountainRoute, type RegionCode, type RouteCategory, withRouteTrack } from '../../data/routes';
import { useKeptState } from '../../hooks/useKeptState';
import { useMediaQuery, WIDE_SCREEN } from '../../hooks/useMediaQuery';
import { type OfflinePackRecord } from '../../db/database';
import { ThemeToggle } from '../../components/ThemeControls';
import type { TranslationDict } from '../../i18n/translations';
import type { LiveGpsFix } from '../../types/gps';
import { RouteDetails } from './RouteDetails';
import { DIFFICULTY_DOT_COLOR, RouteRow } from './RouteRow';
import { checkedPacks, createPackSession, estimateTiles, packPercent } from '../../services/offlinePack';
import { getMountainWeather, type WeatherResult } from '../../services/weather';
import { buildRouteShareUrl, type Language } from '../../utils/geo';
import { TRANSLATIONS } from '../../i18n/translations';
import { useRouteChecks } from '../../services/routeChecks';
import { latestCheckByRoute } from '../../utils/routeCheck';
import { ROUTE_PROPOSAL_TEXT } from './routeProposalText';
import { bishkekMonth, IN_SEASON_FILTER, isInSeason, SEASON_NOTE } from '../../utils/season';
import {
  filterAndSortCorridors,
  type RouteSortOption
} from '../../utils/routeGrouping';
import { publicAppOrigin } from '../../utils/publicOrigin';

// Story rendering (canvas + map tiles) loads only when someone opens the story preview.
// The overview map (MapLibre) is only for wide screens: a phone never downloads it here.
const RoutesOverviewMap = lazy(() =>
  import('../map/RoutesOverviewMap').then((m) => ({ default: m.RoutesOverviewMap }))
);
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
  tTheme: TranslationDict['theme'];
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

const TOOL_BTN =
  'btn-tactile min-h-11 min-w-11 rounded-xl ring-1 ring-inset px-3 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer';

function FilterGroup({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} className="mb-2 text-xs font-medium text-slate-400">
        {label}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
      {note && <p className="mt-2 text-sm leading-relaxed text-slate-400">{note}</p>}
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`btn-tactile tap-target min-h-9 rounded-lg px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 ring-1 ring-inset cursor-pointer ${
        active
          ? 'bg-sky-500/20 ring-sky-400/50 text-sky-200'
          : 'bg-inset ring-white/[0.09] text-slate-300 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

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
const FIRST_CARDS = 14;
const MORE_CARDS = 20;

export function RoutesView({
  lang,
  t,
  tTheme,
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

  const [regionFilter, setRegionFilter] = useKeptState<'all' | RegionCode>('list.region', 'all');
  const [categoryFilter, setCategoryFilter] = useKeptState<'all' | RouteCategory>('list.category', 'all');
  const [difficultyFilter, setDifficultyFilter] = useKeptState<'all' | MountainRoute['difficulty']>('list.difficulty', 'all');
  // Winter: hide routes above 3000 m (deep snow, avalanches). Shown only when it hides something.
  const [inSeasonOnly, setInSeasonOnly] = useKeptState('list.season', false);
  const seasonMonth = useMemo(() => bishkekMonth(), []);
  const hasOffSeasonRoutes = useMemo(() => routes.some((r) => !isInSeason(r, seasonMonth)), [routes, seasonMonth]);
  const [searchQuery, setSearchQuery] = useKeptState('list.search', '');
  const [filtersOpen, setFiltersOpen] = useKeptState('list.filtersOpen', false);
  /** The corridor whose details are open; one at a time, so the list stays short. */
  const [openKey, setOpenKey] = useKeptState<string | null>('list.open', null);
  const wide = useMediaQuery(WIDE_SCREEN);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [sortBy, setSortBy] = useKeptState<RouteSortOption>('list.sort', 'featured');
  const [selectedVariants, setSelectedVariants] = useKeptState<Record<string, string>>('list.variants', {});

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

  // "Show more" counts for the filters it was pressed with: another search starts from the first cards.
  const filterKey = [inSeasonOnly, regionFilter, categoryFilter, difficultyFilter, searchQuery, sortBy].join('|');
  const [shownMore, setShownMore] = useKeptState('list.more', { filterKey: '', limit: FIRST_CARDS });
  const visibleLimit = shownMore.filterKey === filterKey ? shownMore.limit : FIRST_CARDS;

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

  // Opening a route closes the one above it: keep the tapped row where the finger is.
  const tappedRowRef = useRef<{ row: HTMLElement; top: number } | null>(null);
  const toggleRow = (key: string, row: HTMLElement) => {
    tappedRowRef.current = { row, top: row.getBoundingClientRect().top };
    setOpenKey((prev) => (prev === key ? null : key));
  };
  useLayoutEffect(() => {
    const tapped = tappedRowRef.current;
    tappedRowRef.current = null;
    if (tapped) window.scrollBy(0, tapped.row.getBoundingClientRect().top - tapped.top);
  }, [openKey]);

  const shownRoutes = useMemo(() => filteredCorridors.flatMap((g) => g.variants), [filteredCorridors]);
  /** A route picked on the map: open it in the list and bring it into view. */
  const pickOnMap = (id: string) => {
    const index = filteredCorridors.findIndex((g) => g.variants.some((v) => v.id === id));
    if (index < 0) return;
    const key = filteredCorridors[index].corridorKey;
    setShownMore({ filterKey, limit: Math.max(visibleLimit, index + 1) });
    setSelectedVariants((prev) => ({ ...prev, [key]: id }));
    setOpenKey(key);
    requestAnimationFrame(() =>
      listRef.current?.querySelector('.route-row[aria-expanded="true"]')?.scrollIntoView({ block: 'start' })
    );
  };

  const openRoute = visibleActiveRoutes.find(({ group }) => group.corridorKey === openKey)?.activeRoute;

  // The forecast is fetched only for the route that is open.
  useEffect(() => {
    if (!openRoute || weatherMap[openRoute.id] !== undefined) return;
    let cancelled = false;
    void getMountainWeather(openRoute).then((w) => {
      if (!cancelled) setWeatherMap((prev) => ({ ...prev, [openRoute.id]: w }));
    });
    return () => {
      cancelled = true;
    };
    // weatherMap is read as a cache; the route object is new each time the tracks load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRoute?.id]);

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
  const currentMonth = useMemo(() => bishkekMonth(), []);
  const todayDate = useMemo(() => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10), []);

  const resetAllFilters = () => {
    setRegionFilter('all');
    setCategoryFilter('all');
    setDifficultyFilter('all');
    setSearchQuery('');
    setSortBy('featured');
    setInSeasonOnly(false);
  };

  const filterKeys: Array<'all' | RegionCode> = hasCustomRoutes
    ? ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken', 'custom']
    : ['all', 'chuy', 'issykkul', 'naryn', 'jalalabad', 'osh', 'talas', 'batken'];

  const hasActiveFilter =
    regionFilter !== 'all' ||
    categoryFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    searchQuery.trim().length > 0 ||
    sortBy !== 'featured' ||
    inSeasonOnly;
  /** What is set behind the "Filters" button; search and region are visible on their own. */
  const panelFilterCount = [
    categoryFilter !== 'all',
    difficultyFilter !== 'all',
    sortBy !== 'featured',
    inSeasonOnly
  ].filter(Boolean).length;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(24rem,28rem)_minmax(0,1fr)] lg:items-start lg:gap-5">
    <div ref={listRef} className="space-y-3.5 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h1 className="min-w-0 text-xl font-semibold text-white">{t.title}</h1>

        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle
            t={tTheme}
            className={`${TOOL_BTN} hover-surface bg-white/[0.05] ring-white/[0.09] text-slate-200`}
          />
          <button
            type="button"
            onClick={() => gpxInputRef.current?.click()}
            aria-label={t.importGpx}
            title={t.importGpx}
            className={`${TOOL_BTN} hover-surface bg-white/[0.05] ring-white/[0.09] text-slate-200`}
          >
            <FileUp className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="hidden sm:inline lg:hidden">{t.importGpx}</span>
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
          <p className="text-sm text-slate-200 leading-relaxed">{pwaInstall.iosStep}</p>
          <p className="text-sm text-amber-300 leading-relaxed">{pwaInstall.inAppNote}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 basis-40">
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
          className="field-input w-full min-h-11 pl-10 pr-9 text-ellipsis"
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
      <button
        type="button"
        aria-expanded={filtersOpen}
        aria-controls="route-filters"
        onClick={() => setFiltersOpen((v) => !v)}
        className={`btn-tactile min-h-11 shrink-0 rounded-xl px-3 text-[13px] font-medium ring-1 ring-inset inline-flex items-center gap-1.5 cursor-pointer ${
          filtersOpen || panelFilterCount > 0
            ? 'bg-sky-500/15 ring-sky-400/45 text-sky-200'
            : 'hover-surface bg-surface ring-white/[0.09] text-slate-200'
        }`}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t.filtersBtn}</span>
        {panelFilterCount > 0 && (
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-sky-500 px-1 text-xs font-semibold tabular-nums text-slate-950">
            {panelFilterCount}
          </span>
        )}
      </button>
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
                  : 'bg-surface ring-1 ring-inset ring-white/[0.07] text-slate-400 font-medium hover:text-slate-200'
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

      {filtersOpen && (
        <div id="route-filters" className="surface-card p-3.5 space-y-4">
          <FilterGroup label={t.filterDifficulty}>
            {(['all', 'easy', 'moderate', 'hard'] as const).map((diff) => (
              <FilterChip key={diff} active={difficultyFilter === diff} onClick={() => setDifficultyFilter(diff)}>
                {diff !== 'all' && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: DIFFICULTY_DOT_COLOR[diff] }}
                  />
                )}
                <span>{diff === 'all' ? t.anyDifficulty : t.difficulty[diff]}</span>
              </FilterChip>
            ))}
          </FilterGroup>

          <FilterGroup label={t.filterKind}>
            {CATEGORY_KEYS.map((cat) => (
              <FilterChip key={cat} active={categoryFilter === cat} onClick={() => setCategoryFilter(cat)}>
                {t.categories[cat]}
              </FilterChip>
            ))}
          </FilterGroup>

          {hasOffSeasonRoutes && (
            <FilterGroup label={t.filterSeason} note={SEASON_NOTE[lang]}>
              <FilterChip active={inSeasonOnly} onClick={() => setInSeasonOnly((v) => !v)}>
                {IN_SEASON_FILTER[lang]}
              </FilterChip>
            </FilterGroup>
          )}

          <label className="flex items-center justify-between gap-3 text-xs font-medium text-slate-400">
            {t.filterSort}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as RouteSortOption)}
              className="field-input min-h-11 px-2.5 font-medium"
            >
              {(Object.keys(t.sortOptions) as RouteSortOption[]).map((k) => (
                <option key={k} value={k}>
                  {t.sortOptions[k]}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setFiltersOpen(false)}
            className="btn-tactile min-h-11 w-full rounded-xl bg-sky-500 hover:bg-sky-400 px-4 text-[13px] font-semibold tabular-nums text-slate-950 cursor-pointer"
          >
            {t.showRoutes.replace('{n}', String(totalMatchingRoutes))}
          </button>
        </div>
      )}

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
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-2 text-xs text-slate-400 px-0.5">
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
        {!hasActiveFilter && canShowPwaInstall && pwaInstall && onTriggerPwaInstall && (
          <button
            type="button"
            onClick={onTriggerPwaInstall}
            className="tap-target inline-flex min-h-9 items-center gap-1.5 text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
            {pwaInstall.installBtn}
          </button>
        )}
      </div>

      <details className="group rounded-xl bg-amber-500/[0.07] ring-1 ring-inset ring-amber-500/25 text-xs text-slate-300">
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 py-2 font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span className="flex-1">{t.baselineShort}</span>
          <ChevronDown
            className="w-4 h-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <p className="px-3 pb-3 pl-9 leading-relaxed">{t.baselineNotice}</p>
      </details>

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
        <div className="space-y-2">
          {visibleActiveRoutes.map(({ group, activeRoute: route }) => {
            const open = openKey === group.corridorKey;
            const detailsId = `route-${group.corridorKey}`;
            return (
              <article
                key={group.corridorKey}
                onPointerEnter={wide ? () => setHoverId(route.id) : undefined}
                onPointerLeave={wide ? () => setHoverId(null) : undefined}
                className={`surface-card transition-colors ${open ? '' : 'route-card'} ${
                  (wide ? hoverId === route.id : selectedRouteId === route.id) ? 'ring-1 ring-sky-400/45' : ''
                }`}
              >
                <RouteRow
                  route={route}
                  lang={lang}
                  t={t}
                  month={currentMonth}
                  offlineReady={packPercent(packs[route.id]) === 100}
                  open={open}
                  detailsId={detailsId}
                  onToggle={(row) => toggleRow(group.corridorKey, row)}
                />
                {open && (
                  <div id={detailsId} className="border-t border-white/[0.06] p-3.5 sm:p-4">
                    <RouteDetails
                      route={route}
                      group={group}
                      lang={lang}
                      t={t}
                      tSafety={tSafety}
                      gpsFix={gpsFix}
                      saved={packs[route.id]}
                      weather={weatherMap[route.id]}
                      latestCheck={route.isCustom ? undefined : checkByRoute[route.id]}
                      currentMonth={currentMonth}
                      todayDate={todayDate}
                      downloadingId={downloadingId}
                      progress={progress}
                      failedId={failedId}
                      linkCopied={copiedRouteId === route.id}
                      onSelectVariant={(id) => setSelectedVariants((prev) => ({ ...prev, [group.corridorKey]: id }))}
                      onWeather={(result) => setWeatherMap((prev) => ({ ...prev, [route.id]: result }))}
                      onDownload={() => void handleDownload(route)}
                      onStartTimer={() => onSelectRouteAndStartTimer(route.id)}
                      onOpenMap={() => onSelectRouteAndOpenMap(route.id)}
                      onShare={() => void handleShareRoute(route)}
                      onStory={() => setStoryRoute(route)}
                      onCheck={() => setCheckRoute(route)}
                      onDelete={() => void onDeleteCustomRoute(route.id)}
                    />
                  </div>
                )}
              </article>
            );
          })}

          {visibleLimit < filteredCorridors.length && (
            <button
              type="button"
              onClick={() => setShownMore({ filterKey, limit: visibleLimit + MORE_CARDS })}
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
            <p className="text-sm text-slate-400 leading-relaxed mt-0.5">{rpText.cardText}</p>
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
            <div className="text-sm text-slate-300 leading-relaxed mt-0.5">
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
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-surface ring-1 ring-inset ring-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 text-center"
          >
            <Bot className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="min-w-0 break-words">{telegramPromo.botChipLabel}</span>
          </a>
          <a
            href="https://www.instagram.com/alatooguard/"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-surface ring-1 ring-inset ring-white/15 px-3.5 py-2 text-xs font-medium text-slate-100 flex items-center justify-center gap-1.5 text-center min-[400px]:col-span-2 sm:col-span-1"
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
      {wide && (
        <div className="sticky top-[calc(var(--header-h)+1rem)] h-[calc(100dvh-var(--header-h)-2rem)] min-h-96 overflow-hidden rounded-2xl bg-inset ring-1 ring-white/[0.08]">
          <Suspense fallback={null}>
            <RoutesOverviewMap
              routes={shownRoutes}
              lang={lang}
              label={t.overviewMap}
              noMap={{ title: TRANSLATIONS[lang].map.noMapTitle, body: TRANSLATIONS[lang].map.noMapBody }}
              openId={openRoute?.id ?? null}
              hoverId={hoverId}
              onHover={setHoverId}
              onPick={pickOnMap}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
