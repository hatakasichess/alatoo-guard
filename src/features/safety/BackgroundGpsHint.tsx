import { useState } from 'react';
import { BatteryWarning, Smartphone } from 'lucide-react';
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
  if (limit === 'none') return <BatterySettingsHint t={t} />;
  return (
    <div role="note" className="rounded-xl bg-amber-500/10 ring-1 ring-inset ring-amber-400/25 px-3.5 py-3 flex gap-2.5">
      <Smartphone className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
      <div className="text-sm leading-relaxed text-amber-100 space-y-1">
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

const BATTERY_HINT_KEY = 'alatoo_battery_hint_dismissed_v1';

/**
 * In the Android app: phone makers' battery savers (Xiaomi, Samsung, Huawei...) stop background
 * apps, GPS service included, whatever Android itself allows. Only the user can exempt the app.
 */
function BatterySettingsHint({ t }: { t: TranslationDict['safety'] }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(BATTERY_HINT_KEY) === '1');
  if (hidden) return null;
  return (
    <div role="note" className="rounded-xl bg-sky-500/[0.07] ring-1 ring-inset ring-sky-400/25 px-3.5 py-3 flex gap-2.5">
      <BatteryWarning className="w-4 h-4 shrink-0 mt-0.5 text-sky-300" />
      <div className="text-sm leading-relaxed text-sky-100 space-y-1.5">
        <p className="font-semibold text-sky-200">{t.bgBatteryHintTitle}</p>
        <p>{t.bgBatteryHintBody}</p>
        <button
          type="button"
          onClick={() => {
            localStorage.setItem(BATTERY_HINT_KEY, '1');
            setHidden(true);
          }}
          className="font-semibold text-sky-200 underline underline-offset-2 cursor-pointer"
        >
          {t.dismiss}
        </button>
      </div>
    </div>
  );
}
