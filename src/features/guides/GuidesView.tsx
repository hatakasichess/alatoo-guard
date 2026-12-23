import { appVersionLabel } from '../../services/appUpdate';
import { useState } from 'react';
import {
  Bandage,
  Bot,
  Instagram,
  ChevronDown,
  CloudLightning,
  Compass,
  Mountain,
  Send,
  Smartphone,
  Snowflake,
  WifiOff,
  X
} from 'lucide-react';
import { SURVIVAL_GUIDES, type SurvivalGuide } from '../../data/guides';
import { ThemePicker } from '../../components/ThemeControls';
import type { TranslationDict } from '../../i18n/translations';
import type { Language } from '../../utils/geo';

interface GuidesViewProps {
  lang: Language;
  t: TranslationDict['guides'];
  tTheme: TranslationDict['theme'];
  telegramPromo: TranslationDict['telegramPromo'];
  canShowPwaInstall?: boolean;
  showPwaInstallGuide?: boolean;
  onTriggerPwaInstall?: () => void;
  onClosePwaInstallGuide?: () => void;
  pwaInstall?: TranslationDict['pwaInstall'];
}

function GuideIcon({ icon }: { icon: SurvivalGuide['icon'] }) {
  switch (icon) {
    case 'compass':
      return <Compass className="w-4 h-4 text-amber-400" />;
    case 'snowflake':
      return <Snowflake className="w-4 h-4 text-sky-400" />;
    case 'mountain':
      return <Mountain className="w-4 h-4 text-red-400" />;
    case 'bandage':
      return <Bandage className="w-4 h-4 text-rose-400" />;
    case 'cloud-lightning':
      return <CloudLightning className="w-4 h-4 text-yellow-300" />;
  }
}

export function GuidesView({
  lang,
  t,
  tTheme,
  telegramPromo,
  canShowPwaInstall,
  showPwaInstallGuide,
  onTriggerPwaInstall,
  onClosePwaInstallGuide,
  pwaInstall
}: GuidesViewProps) {
  const [openId, setOpenId] = useState<string>(SURVIVAL_GUIDES[0].id);

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
        <div>
          <h1 className="text-xl font-semibold text-white">{t.title}</h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canShowPwaInstall && pwaInstall && onTriggerPwaInstall && (
            <button
              type="button"
              onClick={onTriggerPwaInstall}
              className="btn-tactile min-h-9 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 ring-1 ring-inset ring-sky-400/35 px-3 text-xs font-semibold text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>{pwaInstall.installBtn}</span>
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 shrink-0">
            <WifiOff className="w-3.5 h-3.5" />
            <span>{t.offlineBadge}</span>
          </span>
        </div>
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

      <div className="space-y-3">
        {SURVIVAL_GUIDES.map((guide) => {
          const isOpen = openId === guide.id;
          return (
            <div key={guide.id} className="surface-card overflow-hidden">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenId(isOpen ? '' : guide.id)}
                className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08]">
                    <GuideIcon icon={guide.icon} />
                  </div>
                  <h2 className="text-[17px] font-semibold text-white leading-snug">
                    {guide.title[lang]}
                  </h2>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div className="px-4 pb-4 space-y-3 border-t border-white/[0.06] pt-3.5">
                  <div className="rounded-r-xl border-l-2 border-[#FF3B30] bg-[#FF3B30]/[0.07] px-3.5 py-2.5 text-[17px] font-medium text-red-100 leading-relaxed">
                    {guide.urgentSummary[lang]}
                  </div>
                  <ol className="space-y-2.5">
                    {guide.steps[lang].map((step, index) => (
                      <li
                        key={index}
                        className="flex gap-3 text-[17px] text-slate-200 leading-relaxed"
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono tabular-nums text-xs font-semibold text-slate-300 mt-0.5">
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

      <ThemePicker t={tTheme} />

      <div className="surface-card p-4 space-y-3 ring-1 ring-inset ring-sky-400/20">
        <div>
          <h2 className="text-sm font-semibold text-white">{telegramPromo.guidesCommunityTitle}</h2>
          <p className="text-sm text-slate-400 mt-0.5 leading-relaxed">
            {telegramPromo.guidesCommunityDesc}
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href="https://t.me/alatooguard"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 py-2.5 text-xs font-semibold text-slate-950 flex items-center justify-center gap-2 text-center"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span>{telegramPromo.channelTitle}</span>
          </a>
          <a
            href="https://t.me/AlaTooGuardBot"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-surface ring-1 ring-inset ring-white/15 px-3.5 py-2.5 text-xs font-medium text-slate-100 flex items-center justify-center gap-2 text-center"
          >
            <Bot className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="min-w-0 break-words">{telegramPromo.botChipLabel}</span>
          </a>
          <a
            href="https://www.instagram.com/alatooguard/"
            target="_blank"
            rel="noreferrer"
            className="btn-tactile hover-surface min-h-11 rounded-xl bg-surface ring-1 ring-inset ring-white/15 px-3.5 py-2.5 text-xs font-medium text-slate-100 flex items-center justify-center gap-2 text-center sm:col-span-2"
          >
            <Instagram className="w-4 h-4 text-pink-400 shrink-0" />
            <span>{telegramPromo.instagramLabel}</span>
          </a>
        </div>
      </div>

      <p className="text-center text-xs text-slate-400 tabular-nums">
        AlaToo Guard · {t.versionLabel} {appVersionLabel()} ·{' '}
        <a href="/privacy.html" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-slate-300">
          {t.privacyLabel}
        </a>
      </p>
    </div>
  );
}
