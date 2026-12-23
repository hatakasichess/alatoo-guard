import { Snowflake } from 'lucide-react';
import type { Language } from '../../utils/geo';
import { SNOW_TEXT, snowRisk, snowWarning, type SnowOutlook } from '../../utils/snow';

/** Fresh snow for one day: the amount, and a warning when there is enough of it for avalanches. */
export function SnowNote({ snow, lang }: { snow: SnowOutlook | null | undefined; lang: Language }) {
  if (!snow || snow.before3Cm + snow.dayCm < 1) return null;
  const text = SNOW_TEXT[lang];
  const amount = text.amount(snow.before3Cm, snow.dayCm);
  const warning = snowWarning(snow, lang);
  if (!warning) {
    return (
      <p className="mt-2.5 flex items-center gap-2 text-xs text-slate-300 tabular-nums">
        <Snowflake className="w-4 h-4 shrink-0 text-sky-300" />
        {amount}
      </p>
    );
  }
  const danger = snowRisk(snow) === 'danger';
  return (
    <div
      role="note"
      className={`mt-2.5 rounded-lg px-2.5 py-2 text-xs ring-1 ring-inset ${
        danger ? 'bg-[#FF3B30]/10 ring-[#FF3B30]/25 text-red-100' : 'bg-sky-500/[0.07] ring-sky-400/20 text-sky-100'
      }`}
    >
      <div className="flex items-start gap-2">
        <Snowflake className={`w-4 h-4 shrink-0 mt-px ${danger ? 'text-danger-soft' : 'text-sky-300'}`} />
        <span className="leading-relaxed">{warning}</span>
      </div>
      <div className="text-xs text-slate-400 mt-1 pl-6">
        {amount}. {text.note}
      </div>
    </div>
  );
}
