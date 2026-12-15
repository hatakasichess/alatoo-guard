import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { TranslationDict } from '../i18n/translations';
import { ANDROID_APK_URL } from '../features/safety/BackgroundGpsHint';
import { APP_BUILD, dismissUpdate, findNewerApk } from '../services/appUpdate';
import { isNativeApp } from '../services/nativeGps';

/** Android app only: offers the newer APK (the website updates itself). */
export function UpdateBanner({ t }: { t: TranslationDict['guides'] }) {
  const [newer, setNewer] = useState<number | null>(null);
  useEffect(() => {
    if (!isNativeApp()) return;
    let cancelled = false;
    void findNewerApk(APP_BUILD).then((n) => {
      if (!cancelled) setNewer(n);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!newer) return null;
  return (
    <div role="status" className="bg-sky-500/10 border-b border-sky-400/25 px-3.5 py-2.5">
      <div className="mx-auto max-w-2xl flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs leading-relaxed">
          <p className="font-semibold text-sky-100">{t.updateTitle}</p>
          <p className="text-sky-200/90">{t.updateBody}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              dismissUpdate(newer);
              setNewer(null);
            }}
            className="btn-tactile hover-surface min-h-11 rounded-xl px-3 text-xs font-medium text-slate-300 ring-1 ring-inset ring-white/10 cursor-pointer"
          >
            {t.updateLater}
          </button>
          <a
            href={ANDROID_APK_URL}
            target="_blank"
            rel="noreferrer"
            className="btn-tactile min-h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-3.5 text-xs font-semibold text-slate-950 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            {t.updateDownload}
          </a>
        </div>
      </div>
    </div>
  );
}
