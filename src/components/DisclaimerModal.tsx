import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, ShieldCheck, Siren, Timer } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import type { Language } from '../utils/geo';
import { LanguageSwitch } from './LanguageSwitch';

interface DisclaimerModalProps {
  t: TranslationDict['disclaimer'];
  lang: Language;
  onLang: (lang: Language) => void;
  onAccept: () => void;
}

const OVERLAY = 'fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-md';
const PANEL =
  'w-full max-w-md rounded-2xl bg-surface ring-1 ring-white/[0.09] p-5 sm:p-6 shadow-[0_24px_48px_rgba(0,0,0,0.65)]';

/**
 * First run: what the app is for, on one screen, then the safety notice. The notice counts as
 * accepted only at the end, so leaving midway shows both again next time.
 */
export function DisclaimerModal({ t, lang, onLang, onAccept }: DisclaimerModalProps) {
  useBodyScrollLock();
  const [step, setStep] = useState<'intro' | 'notice'>('intro');
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step === 'notice') headingRef.current?.focus();
  }, [step]);

  if (step === 'intro') {
    const features = [
      { Icon: Download, title: t.introMapTitle, body: t.introMapBody, tone: 'text-sky-400' },
      { Icon: Timer, title: t.introTimerTitle, body: t.introTimerBody, tone: 'text-emerald-400' },
      { Icon: Siren, title: t.introSosTitle, body: t.introSosBody, tone: 'text-danger' }
    ];
    return (
      <div role="dialog" aria-modal="true" aria-labelledby="intro-title" className={OVERLAY}>
        <div className="flex min-h-full items-center justify-center p-3">
          <div className={PANEL}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <img src="/icon.svg" alt="" width="44" height="44" className="h-11 w-11 rounded-xl" />
              <LanguageSwitch lang={lang} onChange={onLang} />
            </div>
            <h2 id="intro-title" className="text-[22px] font-semibold leading-tight text-white">
              {t.introTitle}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{t.introBody}</p>
            <ul className="my-5 space-y-3.5">
              {features.map(({ Icon, title, body, tone }) => (
                <li key={title} className="flex items-start gap-3.5">
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone}`} aria-hidden="true" />
                  <div>
                    <h3 className="text-[15px] font-semibold leading-snug text-white">{title}</h3>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-slate-300">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setStep('notice')}
              className="btn-tactile min-h-12 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-sm font-semibold text-slate-950 cursor-pointer"
            >
              {t.introNext}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="disclaimer-title" className={OVERLAY}>
      <div className="flex min-h-full items-center justify-center p-3">
        <div className={PANEL}>
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 ring-1 ring-amber-500/20 text-amber-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2
              id="disclaimer-title"
              ref={headingRef}
              tabIndex={-1}
              className="text-lg font-semibold text-white leading-snug outline-none"
            >
              {t.title}
            </h2>
          </div>

          <div className="space-y-3 text-sm text-slate-300 leading-relaxed mb-5">
            <p>{t.body1}</p>
            <p>{t.body2}</p>
            <p className="rounded-xl bg-amber-500/10 ring-1 ring-inset ring-amber-500/25 px-3 py-2.5 text-[13px] font-medium text-slate-200">
              {t.body3}
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={onAccept}
              className="btn-tactile w-full min-h-12 flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {t.accept}
            </button>

            <div className="text-center">
              <a
                href="/privacy.html"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-slate-400 hover:text-sky-400 underline underline-offset-4 transition-colors"
              >
                {t.privacyLinkLabel}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
