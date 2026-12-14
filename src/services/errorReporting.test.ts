import { describe, expect, it } from 'vitest';
import { isNoise, scrubText, screenName } from './errorReporting';

describe('error reporting privacy', () => {
  it('scrubs coordinates, phones, emails, URL queries and tokens', () => {
    const text = scrubText(
      'Failed at 42.56085,74.48403 for +996 555 123 456 a@b.kg https://x.dev/api?token=abc#x id 9f8e7d6c5b4a39281706f5e4d3c2b1a0'
    );
    expect(text).not.toMatch(/42\.56085|74\.48403|555|a@b\.kg|token=|9f8e7d6c5b4a/);
    expect(text).toContain('https://x.dev/api');
  });

  it('keeps which screen, never the rescue token', () => {
    expect(screenName('#/rescue/0123456789abcdef')).toBe('#/rescue');
    expect(screenName('#/route/ala-archa-aksai')).toBe('#/route/ala-archa-aksai');
    expect(screenName('')).toBe('#/');
  });

  it('ignores browser-extension noise', () => {
    expect(isNoise('Script error.', '')).toBe(true);
    expect(isNoise('TypeError: x', 'at chrome-extension://abc/content.js:1')).toBe(true);
    expect(isNoise('TypeError: x is undefined', 'at App (index.js:1)')).toBe(false);
  });
});
