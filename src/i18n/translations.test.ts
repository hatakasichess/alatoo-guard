import { describe, expect, it } from 'vitest';
import { TRANSLATIONS } from './translations';

type Leaf = { path: string; value: unknown };

function leaves(node: unknown, path = ''): Leaf[] {
  if (node && typeof node === 'object' && !Array.isArray(node)) {
    return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
      leaves(v, path ? `${path}.${k}` : k)
    );
  }
  return [{ path, value: node }];
}

const placeholders = (text: string) => [...text.matchAll(/\{[a-zA-Z]+\}/g)].map((m) => m[0]).sort();

const ru = new Map(leaves(TRANSLATIONS.ru).map((l) => [l.path, l.value]));
const LANGS = ['ky', 'en'] as const;

// Strings that are the same in every language on purpose (brand names, handles; "канал" is Kyrgyz too).
const SAME_AS_RU_ALLOWED = /^(appName|telegramPromo\.(botChipLabel|instagramLabel|channelTitle))$/;

describe('translations', () => {
  it.each(LANGS)('%s has exactly the same keys as Russian', (lang) => {
    const paths = leaves(TRANSLATIONS[lang]).map((l) => l.path).sort();
    expect(paths).toEqual([...ru.keys()].sort());
  });

  it.each(['ru', ...LANGS] as const)('%s has no empty strings', (lang) => {
    const empty = leaves(TRANSLATIONS[lang])
      .filter((l) => typeof l.value === 'string' && l.value.trim() === '')
      .map((l) => l.path);
    expect(empty).toEqual([]);
  });

  it.each(LANGS)('%s uses the same {placeholders} as Russian', (lang) => {
    const mismatched = leaves(TRANSLATIONS[lang])
      .filter((l) => typeof l.value === 'string' && typeof ru.get(l.path) === 'string')
      .filter((l) => placeholders(l.value as string).join() !== placeholders(ru.get(l.path) as string).join())
      .map((l) => l.path);
    expect(mismatched).toEqual([]);
  });

  it('Kyrgyz does not reuse Russian text for long strings (forgotten translation)', () => {
    const copied = leaves(TRANSLATIONS.ky)
      .filter((l) => typeof l.value === 'string' && (l.value as string).length > 25)
      .filter((l) => l.value === ru.get(l.path) && !SAME_AS_RU_ALLOWED.test(l.path))
      .map((l) => l.path);
    expect(copied).toEqual([]);
  });

  it('English has no Cyrillic letters', () => {
    const cyrillic = leaves(TRANSLATIONS.en)
      .filter((l) => typeof l.value === 'string' && /[а-яё]/i.test(l.value as string))
      .map((l) => l.path);
    expect(cyrillic).toEqual([]);
  });
});
