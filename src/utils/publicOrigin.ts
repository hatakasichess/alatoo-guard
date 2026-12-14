import { Capacitor } from '@capacitor/core';

export const PUBLIC_SITE_ORIGIN = 'https://alatoo-guard.pages.dev';

/**
 * Origin for links that other people open (route shares, rescue links for the emergency
 * contact, story captions). Inside the Android app the page runs at https://localhost, which
 * would send the contact a dead link, so the app always uses the public site there.
 */
export function publicAppOrigin(): string {
  if (Capacitor.isNativePlatform()) return PUBLIC_SITE_ORIGIN;
  return window.location.origin;
}
