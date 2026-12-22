import { describe, expect, it } from 'vitest';
import { statsAllowed } from './statsAllowed';

describe('who is counted in the statistics', () => {
  it('counts the live site and the Android app', () => {
    expect(statsAllowed({ DEV: false }, 'alatoo-guard.pages.dev', false)).toBe(true);
    expect(statsAllowed({ DEV: false }, 'localhost', true)).toBe(true);
  });

  it('does not count development, browser tests and pull request previews', () => {
    expect(statsAllowed({ DEV: true }, 'alatoo-guard.pages.dev', false)).toBe(false);
    expect(statsAllowed({ DEV: false }, 'localhost', false)).toBe(false);
    expect(statsAllowed({ DEV: false }, 'feat-snow.alatoo-guard.pages.dev', false)).toBe(false);
  });

  it('does not count the APK built for the emulator test', () => {
    expect(statsAllowed({ DEV: false, VITE_NO_STATS: '1' }, 'localhost', true)).toBe(false);
  });
});
