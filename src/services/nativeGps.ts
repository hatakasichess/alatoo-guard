import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import type { LiveGpsFix } from '../types/gps';
import type { Language } from '../utils/geo';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
  'BackgroundGeolocation'
);

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

const BG_MESSAGES: Record<Language, string> = {
  ky: 'Тоодогу коопсуздук үчүн GPS изи жазылып жатат',
  ru: 'Запись GPS-следа безопасности (работает при выключенном экране)',
  en: 'Recording mountain safety GPS trail in background'
};

export const NATIVE_GPS_SAVER_INTERVAL_MS = 10_000;

export async function startNativeBackgroundGps(
  options: { lang: Language; ecoMode: boolean },
  onFix: (fix: LiveGpsFix) => void,
  onError: (msg: string) => void
): Promise<string> {
  return BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: 'AlaToo Guard • GPS',
      backgroundMessage: BG_MESSAGES[options.lang],
      requestPermissions: true,
      stale: false,
      distanceFilter: options.ecoMode ? 25 : 8,
      // Patched into the plugin (patches/): it asked for a fix every second, even in battery saver.
      // At 10 s the GPS chip can rest between fixes; at walking pace that is about 13 m.
      interval: options.ecoMode ? NATIVE_GPS_SAVER_INTERVAL_MS : 1000
    },
    (location, error) => {
      if (error) {
        onError(error.message || error.code || 'Native GPS error');
        return;
      }
      if (!location) return;
      onFix({
        lat: location.latitude,
        lon: location.longitude,
        altitudeM: location.altitude ?? null,
        accuracyM: location.accuracy ?? null,
        timestamp: location.time ?? Date.now(),
        simulated: false
      });
    }
  );
}

export async function stopNativeBackgroundGps(watcherId: string): Promise<void> {
  try {
    await BackgroundGeolocation.removeWatcher({ id: watcherId });
  } catch {
    // ignore watcher cleanup errors
  }
}
