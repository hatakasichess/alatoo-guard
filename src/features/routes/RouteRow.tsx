import { memo } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Snowflake } from 'lucide-react';
import type { MountainRoute } from '../../data/routes';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';
import { SEASON_TEXT, seasonWarning } from '../../utils/season';
import { projectTrack, trackPaths } from '../../utils/trackShape';

export const DIFFICULTY_DOT_COLOR: Record<MountainRoute['difficulty'], string> = {
  easy: '#10B981',
  moderate: '#F59E0B',
  hard: '#EF4444'
};

const SIZE = 64;
const PAD = 9;

/** The shape of the track, so routes can be told apart at a glance. Empty until the tracks file loads. */
const TrackThumb = memo(function TrackThumb({ route }: { route: Pick<MountainRoute, 'polyline' | 'noTrail'> }) {
  const pts = projectTrack(route.polyline, { x: PAD, y: PAD, w: SIZE - PAD * 2, h: SIZE - PAD * 2 });
  const { trail, gaps } = trackPaths(pts, route.noTrail);
  const start = pts[0];
  const end = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="track-thumb h-16 w-16 shrink-0 rounded-xl" aria-hidden="true">
      <g fill="none" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
        <path d={trail} />
        <path d={gaps} strokeDasharray="1 4" />
      </g>
      {start && end && (
        <>
          <circle cx={end[0]} cy={end[1]} r="3" className="track-thumb-end" />
          <circle cx={start[0]} cy={start[1]} r="3" className="track-thumb-start" />
        </>
      )}
    </svg>
  );
});

interface RouteRowProps {
  route: MountainRoute;
  lang: Language;
  t: TranslationDict['routes'];
  month: number;
  offlineReady: boolean;
  open: boolean;
  detailsId: string;
  onToggle: (row: HTMLElement) => void;
}

/** One line of the route list: the drawing of the track and the numbers people choose by. */
export function RouteRow({ route, lang, t, month, offlineReady, open, detailsId, onToggle }: RouteRowProps) {
  const [km, m, h] = lang === 'en' ? ['km', 'm', 'h'] : ['км', 'м', lang === 'ky' ? 'саат' : 'ч'];
  const season = seasonWarning(route, month);
  return (
    <h3>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={(e) => onToggle(e.currentTarget)}
        className="route-row flex w-full items-center gap-3 rounded-[inherit] p-2.5 text-left cursor-pointer"
      >
        <TrackThumb route={route} />
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold leading-snug text-white [text-wrap:pretty]">{route.name[lang]}</span>
          <span className="mt-1 block text-[13px] font-medium tabular-nums text-slate-200">
            {route.distanceKm} {km} · {route.minElevationM}–{route.maxElevationM} {m} · ~{route.estimatedHours} {h}
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: DIFFICULTY_DOT_COLOR[route.difficulty] }}
            />
            <span className="truncate">
              {t.difficulty[route.difficulty]} · {t.regions[route.regionCode]}
            </span>
            {season?.level === 'high' && (
              <span title={SEASON_TEXT[season.kind][lang]} className="shrink-0">
                <Snowflake className="h-3.5 w-3.5 text-danger-soft" aria-hidden="true" />
                <span className="sr-only">{SEASON_TEXT[season.kind][lang]}</span>
              </span>
            )}
            {Boolean(route.noTrail?.length) && (
              <span title={t.noTrailFlag} className="shrink-0">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span className="sr-only">{t.noTrailFlag}</span>
              </span>
            )}
            {offlineReady && (
              <span title={t.offlineReady} className="shrink-0">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span className="sr-only">{t.offlineReady}</span>
              </span>
            )}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
    </h3>
  );
}
