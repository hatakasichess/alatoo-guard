import { AlertTriangle, ShieldCheck } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';

interface DisclaimerModalProps {
  t: TranslationDict['disclaimer'];
  onAccept: () => void;
}

export function DisclaimerModal({ t, onAccept }: DisclaimerModalProps) {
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
  );
}
