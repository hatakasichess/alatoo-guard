import { Smartphone } from 'lucide-react';
import type { TranslationDict } from '../../i18n/translations';
import { isNativeApp } from '../../services/nativeGps';
import { isIos } from '../../utils/platform';

export const ANDROID_APK_URL = 'https://github.com/hatakasichess/alatoo-guard/releases/download/latest-apk/alatoo-guard.apk';

/** Which limit applies here: a web app records GPS only while it is on screen. */
export function backgroundGpsLimit(native: boolean, ua: string, maxTouchPoints: number): 'none' | 'ios' | 'web' {
  if (native) return 'none';
  return isIos(ua, maxTouchPoints) ? 'ios' : 'web';
}

/**
 * Shown while a track is recorded or a timer runs in the web app: the browser stops GPS when the
 * screen turns off or another app is opened, so the track and the position the contact sees stop
 * updating. The timer's alarm itself runs on the server either way.
 */
export function BackgroundGpsHint({ t }: { t: TranslationDict['safety'] }) {
  const limit = backgroundGpsLimit(isNativeApp(), navigator.userAgent, navigator.maxTouchPoints ?? 0);
  if (limit === 'none') return null;
  return (
    <div role="note" className="rounded-xl bg-amber-500/10 ring-1 ring-inset ring-amber-400/25 px-3.5 py-3 flex gap-2.5">
      <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
      <div className="text-xs leading-relaxed text-amber-100 space-y-1">
        <p className="font-semibold text-amber-200">{t.bgGpsHintTitle}</p>
        <p>{limit === 'ios' ? t.bgGpsHintIos : t.bgGpsHintWeb}</p>
        {limit === 'web' && /Android/i.test(navigator.userAgent) && (
          <a href={ANDROID_APK_URL} className="inline-block font-semibold text-amber-200 underline underline-offset-2">
            {t.bgGpsHintApk}
          </a>
        )}
      </div>
    </div>
  );
}
