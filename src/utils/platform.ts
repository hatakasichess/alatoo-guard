/** Device checks for the install hint. Pure functions of the user agent so they can be tested. */

export function isIos(ua: string, maxTouchPoints = 0): boolean {
  // iPadOS reports itself as a Mac with touch
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

/**
 * Browsers built into social apps. A web app cannot be installed from them and their storage can
 * be wiped, so offline maps may disappear: people should open the site in Safari/Chrome.
 */
export function isInAppBrowser(ua: string): boolean {
  return /Instagram|FBAN|FBAV|FB_IAB|Telegram|TikTok|musical_ly|BytedanceWebview|Line\/|GSA\//.test(ua);
}

export type InstallHintKind = 'ios' | 'inApp' | null;

export function installHintKind(ua: string, maxTouchPoints: number, standalone: boolean, native: boolean): InstallHintKind {
  if (standalone || native) return null;
  if (isInAppBrowser(ua)) return 'inApp';
  if (isIos(ua, maxTouchPoints)) return 'ios';
  return null;
}
