import { useState } from 'react';
import { BellRing, CalendarDays, ChevronDown, CloudLightning } from 'lucide-react';
import type { DayForecast } from '../../db/database';
import type { MountainRoute } from '../../data/routes';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';
import { formatTimeHM, planStart } from '../../services/weather';
import { fillTemplate } from '../safety/useTrailSafety';
import { SnowNote } from './SnowNote';
import { forecastReminderLink } from '../../utils/forecastReminder';

/**
 * "Plan for tomorrow": the forecast at the route's high point for tomorrow or the day after,
 * daylight and when to set off. Stored with the weather cache, so it also shows offline.
 */
export function DayPlan({
  days,
  route,
  todayDate,
  t,
  tSafety,
  lang
}: {
  days: DayForecast[];
  route: MountainRoute;
  todayDate: string;
  t: TranslationDict['routes'];
  tSafety: TranslationDict['safety'];
  lang: Language;
}) {
  const ahead = days.filter((d) => d.date > todayDate).slice(0, 2);
  const [index, setIndex] = useState(0);
  if (ahead.length === 0) return null;
  const day = ahead[Math.min(index, ahead.length - 1)];
  const plan = planStart(day, route.estimatedHours);
  const dateLabel = `${day.date.slice(8, 10)}.${day.date.slice(5, 7)}`;

  let advice: string | null = null;
  if (plan?.kind === 'startBy') advice = fillTemplate(t.planStartBy, { time: plan.startByHM, hours: String(route.estimatedHours) });
  if (plan?.kind === 'storm') advice = fillTemplate(t.planStorm, { start: plan.startHM });
  if (plan?.kind === 'tooLong') advice = fillTemplate(t.planTooLong, { sunrise: plan.sunriseHM, sunset: plan.sunsetHM });
  if (plan?.kind === 'multiDay') advice = t.planMultiDay;

  return (
    <details className="group border-t border-white/[0.05] mt-2.5 pt-2">
      <summary className="list-none cursor-pointer select-none min-h-11 flex items-center justify-between gap-2 text-xs font-medium text-slate-200">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
          {t.planTitle}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="mt-1.5 space-y-2.5">
        <div role="tablist" className="inline-flex rounded-lg bg-white/[0.04] p-0.5 text-xs">
          {ahead.map((d, i) => (
            <button
              key={d.date}
              type="button"
              role="tab"
              aria-selected={d.date === day.date}
              onClick={() => setIndex(i)}
              className={`btn-tactile tap-target min-h-9 px-3 rounded-md cursor-pointer ${
                d.date === day.date ? 'bg-white/10 text-white font-semibold' : 'text-slate-400'
              }`}
            >
              {i === 0 ? t.planTomorrow : t.planDayAfter}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
          <div>
            <div className="text-xs text-slate-400">{fillTemplate(t.planDayTemp, { date: dateLabel })}</div>
            <div className="font-semibold text-white tabular-nums mt-0.5">
              {day.maxC}° / <span className={day.minC <= 0 ? 'text-sky-300' : ''}>{day.minC}°C</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">{t.planWindRain}</div>
            <div className="font-semibold text-white tabular-nums mt-0.5">
              {day.windMaxKmh} {t.windUnit} · {day.precipProbMax}%
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-xs text-slate-400">{t.planDaylight}</div>
            <div className="font-semibold text-amber-300 tabular-nums mt-0.5">
              {formatTimeHM(day.sunriseIso)} – {formatTimeHM(day.sunsetIso)}
            </div>
          </div>
        </div>

        {day.thunderstorm && (
          <div className="flex items-start gap-2 text-xs text-amber-100">
            <CloudLightning className="w-4 h-4 shrink-0 text-amber-400" />
            <span>
              {day.thunderstorm.level === 'likely' ? tSafety.stormLikely : tSafety.stormPossible}{' '}
              {fillTemplate(tSafety.stormAdvice, { time: day.thunderstorm.fromHM })}
            </span>
          </div>
        )}

        <SnowNote snow={day.snow} lang={lang} />

        {advice && (
          <p
            className={`text-sm leading-relaxed rounded-lg px-2.5 py-2 ring-1 ring-inset ${
              plan?.kind === 'tooLong'
                ? 'bg-amber-500/10 ring-amber-400/20 text-amber-100'
                : 'bg-emerald-500/[0.07] ring-emerald-400/20 text-emerald-100'
            }`}
          >
            {advice}
          </p>
        )}
        <a
          href={forecastReminderLink(route, day.date, lang)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-tactile min-h-11 w-full rounded-xl bg-sky-500/10 ring-1 ring-inset ring-sky-400/25 hover:bg-sky-500/15 px-3 text-xs font-semibold text-sky-100 flex items-center justify-center gap-2"
        >
          <BellRing className="w-4 h-4 text-sky-300" />
          {t.planRemind}
        </a>
        <p className="text-xs text-slate-400">
          {t.planRemindHint} {t.planOffline}
        </p>
      </div>
    </details>
  );
}
