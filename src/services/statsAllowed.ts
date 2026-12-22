import { Capacitor } from '@capacitor/core';

/**
 * Whether this copy of the app may add to the usage counts and error reports. Not in development,
 * not on localhost (the browser tests), not on Cloudflare's preview deployments of pull requests
 * and not in the emulator test's APK (built with VITE_NO_STATS=1): on 21 December 2026 that test
 * alone made up every Android opening and recorded track in the statistics.
 */
export function statsAllowed(
  env: { DEV?: boolean; VITE_NO_STATS?: string } = import.meta.env,
  hostname: string = window.location.hostname,
  native: boolean = Capacitor.isNativePlatform()
): boolean {
  if (env.DEV || env.VITE_NO_STATS === '1') return false;
  if (native) return true; // the Android app itself runs on https://localhost
  return !['localhost', '127.0.0.1'].includes(hostname) && !hostname.endsWith('.alatoo-guard.pages.dev');
}
