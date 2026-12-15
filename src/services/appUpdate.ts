/**
 * App version and, in the Android app, a check for a newer APK. The website updates itself
 * (service worker); the APK from GitHub does not, so once a day the app asks GitHub which build
 * the latest APK is and offers the download when it is newer.
 */

declare const __APP_VERSION__: string;
declare const __APP_BUILD__: number;

export const APP_COMMIT = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
/** Build number of the Android app (the CI run number); 0 for the website and local builds. */
export const APP_BUILD = typeof __APP_BUILD__ === 'number' ? __APP_BUILD__ : 0;

export function appVersionLabel(build = APP_BUILD, commit = APP_COMMIT): string {
  return build > 0 ? `1.0.${build} (${commit})` : commit;
}

const RELEASE_API = 'https://api.github.com/repos/hatakasichess/alatoo-guard/releases/tags/latest-apk';
const CHECKED_KEY = 'alatoo_guard_update_checked_v1';
const DISMISSED_KEY = 'alatoo_guard_update_dismissed_v1';
const DAY_MS = 24 * 3600 * 1000;

/** The release text says "Build: 123" (written by the APK workflow). */
export function parseReleaseBuild(body: unknown): number | null {
  const m = /Build:\s*(\d+)/.exec(typeof body === 'string' ? body : '');
  return m ? Number(m[1]) : null;
}

/**
 * Newer build number, or null. Checks at most once a day; a build the user dismissed is not
 * offered again.
 */
export async function findNewerApk(
  current: number,
  now = Date.now(),
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  fetcher: typeof fetch = fetch
): Promise<number | null> {
  if (current <= 0 || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
  const last = storage.getItem(CHECKED_KEY);
  if (last !== null && now - Number(last) < DAY_MS) return null;
  try {
    const res = await fetcher(RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return null;
    storage.setItem(CHECKED_KEY, String(now));
    const latest = parseReleaseBuild(((await res.json()) as { body?: unknown }).body);
    if (!latest || latest <= current) return null;
    if (Number(storage.getItem(DISMISSED_KEY) ?? 0) >= latest) return null;
    return latest;
  } catch {
    return null;
  }
}

export function dismissUpdate(build: number, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(DISMISSED_KEY, String(build));
}
