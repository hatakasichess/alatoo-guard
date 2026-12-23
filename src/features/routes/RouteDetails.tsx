import { useId } from 'react';
import {
  AlertTriangle,
  Backpack,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  CloudLightning,
  CloudSun,
  Compass,
  Download,
  GitBranch,
  HeartPulse,
  Info,
  Instagram,
  MapPin,
  Share2,
  Shield,
  Snowflake,
  Trash2
} from 'lucide-react';
import type { MountainRoute } from '../../data/routes';
import { OSM_RELATION_AUTHORS } from '../../data/osmRelationAuthors';
import type { OfflinePackRecord } from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { packPercent } from '../../services/offlinePack';
import { computeTurnBackTime, formatTimeHM, type WeatherResult } from '../../services/weather';
import type { LiveGpsFix } from '../../types/gps';
import { ALTITUDE_TEXT, altitudeAdvice } from '../../utils/altitude';
import { buildGearList } from '../../utils/gear';
import type { Language } from '../../utils/geo';
import { noTrailKm } from '../../utils/noTrail';
import { formatWalkedOn, latestCheckByRoute } from '../../utils/routeCheck';
import { getVariantDisplayLabel, type RouteCorridorGroup } from '../../utils/routeGrouping';
import { SEASON_NOTE, SEASON_TEXT, seasonWarning } from '../../utils/season';
import { DayPlan } from './DayPlan';
import { Readiness } from './Readiness';
import { ROUTE_CHECK_TEXT } from './routeCheckText';
import { SnowNote } from './SnowNote';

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
          <stop offset="0%" stopColor="var(--accent-glacier)" stopOpacity="0.24" />
          <stop offset="100%" stopColor="var(--accent-glacier)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line
        x1="0"
        y1={height * 0.28}
        x2={width}
        y2={height * 0.28}
        stroke="var(--border-subtle)"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <line
        x1="0"
        y1={height * 0.68}
        x2={width}
        y2={height * 0.68}
        stroke="var(--border-subtle)"
        strokeDasharray="3 3"
        strokeWidth="1"
      />
      <polygon points={areaPoints} fill={`url(#${gradId})`} />
      <polyline
        fill="none"
        stroke="var(--accent-glacier)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points.join(' ')}
      />
    </svg>
  );
}

interface RouteDetailsProps {
  route: MountainRoute;
  group: RouteCorridorGroup;
  lang: Language;
  t: TranslationDict['routes'];
  tSafety: TranslationDict['safety'];
  gpsFix: LiveGpsFix | null;
  saved: OfflinePackRecord | undefined;
  weather: WeatherResult | null | undefined;
  latestCheck: ReturnType<typeof latestCheckByRoute>[string] | undefined;
  currentMonth: number;
  todayDate: string;
  downloadingId: string | null;
  progress: { done: number; total: number } | null;
  failedId: string | null;
  linkCopied: boolean;
  onSelectVariant: (id: string) => void;
  onWeather: (result: WeatherResult | null) => void;
  onDownload: () => void;
  onStartTimer: () => void;
  onOpenMap: () => void;
  onShare: () => void;
  onStory: () => void;
  onCheck: () => void;
  onDelete: () => void;
}

/** Everything about one route: shown when its row in the list is opened. */
export function RouteDetails({
  route,
  group,
  lang,
  t,
  tSafety,
  gpsFix,
  saved,
  weather,
  latestCheck,
  currentMonth,
  todayDate,
  downloadingId,
  progress,
  failedId,
  linkCopied,
  onSelectVariant,
  onWeather,
  onDownload,
  onStartTimer,
  onOpenMap,
  onShare,
  onStory,
  onCheck,
  onDelete
}: RouteDetailsProps) {
  const rcText = ROUTE_CHECK_TEXT[lang];
  const pack = packPercent(saved) === 100 ? saved : undefined;
  const isDownloading = downloadingId === route.id;
  const downloadPct =
    isDownloading && progress && progress.total > 0
      ? Math.floor((progress.done / progress.total) * 100)
      : 0;
  const turnBack = weather
    ? computeTurnBackTime(weather.data.sunsetIso, route.estimatedHours)
    : null;
  const prof = route.elevationProfile;
  const hasVariants = group.variants.length > 1;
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
    <>
      {/* What people open a route for comes first; saving and sharing are at the end. */}
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onOpenMap()}
          className="btn-tactile min-h-12 flex-1 basis-36 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-semibold px-3.5 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span>{t.openMap}</span>
        </button>

        <button
          type="button"
          onClick={() => onStartTimer()}
          className="btn-tactile hover-surface min-h-12 flex-1 basis-36 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] text-slate-200 text-sm font-medium px-3 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{t.startTimer}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium">
        <span className="text-sky-400">{route.region[lang]}</span>
        <span className="text-slate-500" aria-hidden="true">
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
      </div>

      {/* Corridor Variations Switcher */}
      {hasVariants && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {t.variationsLabel} ({group.variants.length}):
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar pb-0.5 lg:flex-wrap">
            {group.variants.map((variant, vIdx) => {
              const activeVar = variant.id === route.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={activeVar}
                  onClick={() => onSelectVariant(variant.id)}
                  className={`btn-tactile tap-target min-h-9 shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                    activeVar
                      ? 'bg-sky-500/20 ring-1 ring-inset ring-sky-400/60 text-sky-200 font-semibold'
                      : 'bg-inset ring-1 ring-inset ring-white/[0.07] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>{getVariantDisplayLabel(variant, vIdx, lang)}</span>
                  <span className="text-xs font-normal">
                    ({variant.distanceKm} {lang === 'en' ? 'km' : 'км'})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-sm text-slate-300 mt-2 leading-relaxed">
        {route.summary[lang]}
      </p>

      {guideCheck && (
        <div
          className={`mt-2 rounded-lg px-2.5 py-2 text-sm ring-1 ring-inset leading-relaxed ${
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
        <p className="mt-2 flex items-start gap-1.5 text-sm leading-relaxed text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px text-amber-300" aria-hidden="true" />
          <span>{t.noTrailNote.replace('{km}', routeNoTrailKm.toFixed(1))}</span>
        </p>
      )}

      {sourceNote && (
        <p className="mt-2 flex items-start gap-1.5 text-sm leading-relaxed text-slate-400">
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
                className={`w-4 h-4 shrink-0 mt-px ${season.level === 'high' ? 'text-danger-soft' : 'text-sky-300'}`}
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
          <details className="group mt-2 rounded-lg bg-violet-500/[0.07] ring-1 ring-inset ring-violet-400/20 px-3 text-xs text-violet-100">
            <summary className="flex min-h-11 items-center gap-2 cursor-pointer list-none font-medium">
              <HeartPulse className="w-4 h-4 shrink-0 text-violet-300" />
              <span className="flex-1">{text.title}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-violet-300 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="pb-2.5 pl-6 space-y-1 leading-relaxed text-slate-300 list-disc marker:text-violet-300/60">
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
      <div className="@container surface-inset px-3.5 py-2.5 mt-3">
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
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-3 @md:grid-cols-4 @md:gap-x-0 @md:gap-y-0 @md:divide-x divide-white/[0.06]">
              <div className="@md:pr-2">
                <div className="text-xs text-slate-400">{t.weatherSummit}</div>
                <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                  {weather.data.currentTempC}°C
                </div>
              </div>
              <div className="@md:px-2">
                <div className="text-xs text-slate-400">{t.weatherNight}</div>
                <div
                  className={`text-sm font-semibold tabular-nums mt-0.5 ${
                    weather.data.minTempTonightC <= 0 ? 'text-sky-300' : 'text-white'
                  }`}
                >
                  {weather.data.minTempTonightC}°C
                </div>
              </div>
              <div className="@md:px-2">
                <div className="text-xs text-slate-400">{t.weatherWind}</div>
                <div className="text-sm font-semibold text-white tabular-nums mt-0.5">
                  {weather.data.windSpeedKmh} {t.windUnit}
                </div>
              </div>
              <div className="@md:pl-2">
                <div className="text-xs text-slate-400">{t.weatherSunset}</div>
                <div className="text-sm font-semibold text-amber-300 tabular-nums mt-0.5">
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
                    weather.data.thunderstorm.level === 'likely' ? 'text-danger-soft' : 'text-amber-400'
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
        ) : weather === undefined ? (
          <div role="status" aria-busy="true" className="h-9 animate-pulse rounded-lg bg-white/[0.05]" />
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
        onWeather={onWeather}
        percent={isDownloading ? downloadPct : packPercent(saved)}
        partial={Boolean(saved)}
        failed={failedId === route.id}
        busy={Boolean(downloadingId)}
        downloading={isDownloading}
        onDownload={() => onDownload()}
        onTimer={() => onStartTimer()}
      />

      {/* Route-specific packing list */}
      <details className="group mt-3 rounded-xl bg-white/[0.03] ring-1 ring-inset ring-white/[0.06]">
        <summary className="list-none cursor-pointer select-none min-h-11 px-3 flex items-center justify-between gap-2 text-xs font-medium text-slate-200">
          <span className="inline-flex items-center gap-1.5">
            <Backpack className="w-3.5 h-3.5 text-emerald-400" />
            {t.gearTitle}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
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

      <div className="mt-3.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onDownload()}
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
          onClick={() => onShare()}
          aria-label={linkCopied ? t.routeLinkCopied : t.shareRoute}
          title={linkCopied ? t.routeLinkCopied : t.shareRoute}
          className={`btn-tactile min-h-11 rounded-xl px-3 text-xs font-medium flex items-center justify-center gap-1.5 ring-1 ring-inset cursor-pointer ${
            linkCopied
              ? 'bg-emerald-500/15 ring-emerald-500/35 text-emerald-300'
              : 'hover-surface bg-white/[0.05] ring-white/[0.09] text-slate-200'
          }`}
        >
          {linkCopied ? (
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
          onClick={() => onStory()}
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
            onClick={() => onCheck()}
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
            onClick={() => onDelete()}
            aria-label={t.deleteCustom}
            className="btn-tactile min-h-11 w-11 rounded-xl bg-red-500/10 hover:bg-red-500/20 ring-1 ring-inset ring-red-500/25 text-red-300 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </>
  );
}
