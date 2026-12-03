import { AlertTriangle, ShieldCheck } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';

interface DisclaimerModalProps {
  t: TranslationDict['disclaimer'];
  onAccept: () => void;
}

export function DisclaimerModal({ t, onAccept }: DisclaimerModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#131A22] p-5 shadow-2xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-white leading-snug">{t.title}</h2>
        </div>

        <div className="space-y-3 text-sm text-slate-300 leading-relaxed mb-4">
          <p>{t.body1}</p>
          <p>{t.body2}</p>
          <p className="text-amber-300 font-medium">{t.body3}</p>
        </div>

        <div className="mb-4 text-center">
          <a
            href="/privacy.html"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-sky-400 hover:text-sky-300 underline"
          >
            {t.privacyLinkLabel}
          </a>
        </div>

        <button
          type="button"
          onClick={onAccept}
          className="w-full min-h-14 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base transition-colors cursor-pointer"
        >
          <ShieldCheck className="w-5 h-5" />
          {t.accept}
        </button>
      </div>
    </div>
  );
}
