import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Download, ShieldCheck, Siren, Timer } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

interface DisclaimerModalProps {
  t: TranslationDict['disclaimer'];
  onAccept: () => void;
}

/**
 * First run: the safety notice, then three short cards about what matters most in the mountains
 * (offline map, the "I am back" timer, SOS). The notice counts as accepted only at the end, so
 * leaving midway shows it again next time.
 */
export function DisclaimerModal({ t, onAccept }: DisclaimerModalProps) {
  useBodyScrollLock();
  const [step, setStep] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step > 0) headingRef.current?.focus();
  }, [step]);

  if (step > 0) {
    const cards = [
      { Icon: Download, title: t.tourMapTitle, body: t.tourMapBody, tone: 'text-sky-400 bg-sky-500/10 ring-sky-500/20' },
      { Icon: Timer, title: t.tourTimerTitle, body: t.tourTimerBody, tone: 'text-emerald-400 bg-emerald-500/10 ring-emerald-500/20' },
      { Icon: Siren, title: t.tourSosTitle, body: t.tourSosBody, tone: 'text-[#FF3B30] bg-[#FF3B30]/10 ring-[#FF3B30]/25' }
    ];
    const { Icon, title, body, tone } = cards[step - 1];
    const last = step === cards.length;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      >
        <div className="w-full max-w-md rounded-2xl bg-[#10151C] ring-1 ring-white/[0.09] p-6 shadow-[0_24px_48px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${tone}`}>
              <Icon className="h-5 w-5" />
            </div>
            <span className="text-xs font-medium text-slate-400 tabular-nums">{t.tourStep.replace('{n}', String(step))}</span>
          </div>
          <h2 id="tour-title" ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-white leading-snug mb-2 outline-none">
            {title}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed mb-5">{body}</p>
          <div className="flex gap-2">
            {!last && (
              <button
                type="button"
                onClick={onAccept}
                className="btn-tactile hover-surface min-h-12 flex-1 rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.08] text-sm font-medium text-slate-300 cursor-pointer"
              >
                {t.tourSkip}
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? onAccept() : setStep(step + 1))}
              className="btn-tactile min-h-12 flex-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {last ? t.tourDone : t.tourNext}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="disclaimer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#10151C] ring-1 ring-white/[0.09] p-6 shadow-[0_24px_48px_rgba(0,0,0,0.65)]">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 ring-1 ring-amber-500/20 text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 id="disclaimer-title" className="text-lg font-semibold text-white leading-snug">
            {t.title}
          </h2>
        </div>

        <div className="space-y-3 text-sm text-slate-300 leading-relaxed mb-5">
          <p>{t.body1}</p>
          <p>{t.body2}</p>
          <p className="border-l-2 border-amber-400/70 pl-3 text-xs text-slate-200 leading-relaxed">
            {t.body3}
          </p>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setStep(1)}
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
  );
}
