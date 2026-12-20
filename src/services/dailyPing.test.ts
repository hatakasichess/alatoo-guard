import { describe, expect, it } from 'vitest';
import { bishkekDay, readOpeningRef } from './dailyPing';

describe('opening ref', () => {
  it('accepts only the known sources', () => {
    expect(readOpeningRef(new URL('https://x.dev/?ref=contact#/route/a'))).toBe('contact');
    expect(readOpeningRef(new URL('https://x.dev/?lang=ky&ref=page'))).toBe('page');
    expect(readOpeningRef(new URL('https://x.dev/?ref=digest'))).toBe('digest');
    expect(readOpeningRef(new URL('https://x.dev/?ref=<script>'))).toBeNull();
    expect(readOpeningRef(new URL('https://x.dev/'))).toBeNull();
  });

  it('counts days in Bishkek time', () => {
    expect(bishkekDay(Date.UTC(2026, 11, 19, 19))).toBe('2026-12-20');
  });
});
