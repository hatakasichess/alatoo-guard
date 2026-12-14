import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from '../data/routes';
import { buildStoryCaption } from './storyCaption';

describe('story caption', () => {
  const route = MOUNTAIN_ROUTES.find((r) => r.id === 'ala-archa-aksai')!;

  it('has the name, numbers, link and hashtags', () => {
    const text = buildStoryCaption(route, 'ru', 'Средний');
    expect(text.startsWith('Ала-Арча — Водопад Ак-Сай')).toBe(true);
    expect(text).toContain('Дистанция: 3.8 км');
    expect(text).toContain('Средний');
    expect(text).toContain('https://alatoo-guard.pages.dev/#/route/ala-archa-aksai');
    expect(text).toContain('#чуйскаяобласть');
    expect(text).toContain('#водопад');
    expect(text).toContain('#alatooguard');
  });

  it('stays without emojis and has no duplicate hashtags in every language', () => {
    for (const lang of ['ky', 'ru', 'en'] as const) {
      for (const r of MOUNTAIN_ROUTES.slice(0, 60)) {
        const text = buildStoryCaption(r, lang, 'x');
        expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
        const tags = text.split('\n').at(-1)!.split(' ');
        expect(new Set(tags).size).toBe(tags.length);
      }
    }
  });

  it('English caption has no Cyrillic', () => {
    expect(buildStoryCaption(route, 'en', 'Moderate')).not.toMatch(/[А-Яа-яЁё]/);
  });
});
