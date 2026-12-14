import { Capacitor } from '@capacitor/core';
import { API_BASE_URL } from './cloudSync';

/**
 * Sends uncaught errors to the AlaToo Guard API, which forwards each new kind of error to the
 * admin Telegram chat once a day. No location, contacts or route secrets are sent: messages are
 * scrubbed of coordinates, phone numbers, emails and URL tokens before they leave the phone.
 */

const MAX_REPORTS_PER_PAGE = 5;
const sent = new Set<string>();
let count = 0;

declare const __APP_VERSION__: string;

export interface ClientErrorReport {
  message: string;
  stack: string;
  kind: 'error' | 'unhandledrejection' | 'react';
  version: string;
  platform: 'web' | 'android' | 'ios';
  lang: string;
  screen: string;
  ua: string;
}

/** Removes anything personal: coordinates, phone numbers, emails, URL queries and long tokens. */
export function scrubText(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/-?\d{1,3}\.\d{3,}/g, '<num>')
    .replace(/\+?\d[\d\s()-]{7,}\d/g, '<phone>')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s)]*/g, '$1')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<id>');
}

/** "#/rescue/<token>" → "#/rescue": keep which screen, never the secret part. */
export function screenName(hash: string): string {
  const parts = hash.replace(/^#\/?/, '').split('/');
  if (parts[0] === 'route' && parts[1]) return `#/route/${parts[1].slice(0, 60)}`;
  return parts[0] ? `#/${parts[0].slice(0, 30)}` : '#/';
}

/** Browser-extension and cross-origin noise we cannot fix. */
export function isNoise(message: string, stack: string): boolean {
  if (/ResizeObserver loop|^Script error\.?$/i.test(message)) return true;
  if (/(chrome|moz|safari)-extension:\/\//.test(stack)) return true;
  return false;
}

export function buildReport(kind: ClientErrorReport['kind'], error: unknown): ClientErrorReport | null {
  const err = error instanceof Error ? error : null;
  const message = err ? `${err.name}: ${err.message}` : String(error ?? 'Unknown error');
  const stack = err?.stack ?? '';
  if (isNoise(message, stack)) return null;
  return {
    kind,
    message: scrubText(message).slice(0, 300),
    stack: scrubText(stack.split('\n').slice(0, 8).join('\n')).slice(0, 1500),
    version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
    platform: Capacitor.getPlatform() as ClientErrorReport['platform'],
    lang: (localStorage.getItem('alatoo_guard_lang') ?? 'ru').slice(0, 2),
    screen: screenName(window.location.hash),
    ua: navigator.userAgent.slice(0, 200)
  };
}

export function reportError(kind: ClientErrorReport['kind'], error: unknown): void {
  try {
    if (import.meta.env.DEV || !navigator.onLine || count >= MAX_REPORTS_PER_PAGE) return;
    if (['localhost', '127.0.0.1'].includes(window.location.hostname) && !Capacitor.isNativePlatform()) return;
    const report = buildReport(kind, error);
    if (!report) return;
    const key = `${report.message}|${report.stack.split('\n')[1] ?? ''}`;
    if (sent.has(key)) return;
    sent.add(key);
    count++;
    void fetch(`${API_BASE_URL}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report),
      keepalive: true
    }).catch(() => {
      // reporting must never break the app
    });
  } catch {
    // ignore
  }
}

export function installErrorReporting(): void {
  window.addEventListener('error', (e) => reportError('error', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => reportError('unhandledrejection', e.reason));
}
