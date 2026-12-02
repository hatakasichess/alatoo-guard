import { useState } from 'react';
import {
  Bandage,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  Compass,
  Mountain,
  Snowflake,
  WifiOff
} from 'lucide-react';
import { SURVIVAL_GUIDES, type SurvivalGuide } from '../../data/guides';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';

interface GuidesViewProps {
  lang: Language;
  t: TranslationDict['guides'];
}

function GuideIcon({ icon }: { icon: SurvivalGuide['icon'] }) {
  switch (icon) {
    case 'compass':
      return <Compass className="w-5 h-5 text-amber-400" />;
    case 'snowflake':
      return <Snowflake className="w-5 h-5 text-sky-400" />;
    case 'mountain':
      return <Mountain className="w-5 h-5 text-red-400" />;
    case 'bandage':
      return <Bandage className="w-5 h-5 text-rose-400" />;
    case 'cloud-lightning':
      return <CloudLightning className="w-5 h-5 text-yellow-300" />;
  }
}

export function GuidesView({ lang, t }: GuidesViewProps) {
  const [openId, setOpenId] = useState<string>(SURVIVAL_GUIDES[0].id);

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">{t.title}</h2>
          <p className="text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-xs font-semibold text-emerald-300 shrink-0">
          <WifiOff className="w-3.5 h-3.5" />
          {t.offlineBadge}
        </span>
      </div>

      <div className="space-y-3">
        {SURVIVAL_GUIDES.map((guide) => {
          const isOpen = openId === guide.id;
          return (
            <div
              key={guide.id}
              className="rounded-2xl border border-slate-800 bg-[#131A22] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? '' : guide.id)}
                className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 border border-slate-700">
                    <GuideIcon icon={guide.icon} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white leading-snug">
                      {guide.title[lang]}
                    </h3>
                  </div>
                </div>
                {isOpen ? (
                  <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-4 pb-4 space-y-3 border-t border-slate-800/80 pt-3">
                  <div className="rounded-xl bg-red-500/15 border border-red-500/30 p-3 text-sm font-semibold text-red-200 leading-relaxed">
                    {guide.urgentSummary[lang]}
                  </div>
                  <ol className="space-y-2.5">
                    {guide.steps[lang].map((step, index) => (
                      <li
                        key={index}
                        className="flex gap-3 text-sm sm:text-base text-slate-100 leading-relaxed"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-amber-300 mt-0.5">
                          {index + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
