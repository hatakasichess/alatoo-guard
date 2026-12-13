import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from './routes';
import { ATLAS_NAME_OVERRIDES } from './atlasNameOverrides';

describe('route names', () => {
  it('every override points at an existing route', () => {
    const ids = new Set(MOUNTAIN_ROUTES.map((r) => r.id));
    expect(Object.keys(ATLAS_NAME_OVERRIDES).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('shows localized, capitalized names in every language', () => {
    const offenders = MOUNTAIN_ROUTES.filter((r) => {
      const { ky, ru, en } = r.name;
      return (
        /^[a-zа-яёөүң]/.test(ru) ||
        /^[a-zа-яёөүң]/.test(ky) ||
        /[өүңӨҮҢ]/.test(ru) ||
        /[A-Za-z]{3,}/.test(ru.replace(/«[^»]*»/g, '').replace(/\(OSM\)/g, '')) ||
        /[А-Яа-яЁёӨөҮүҢң]/.test(en)
      );
    }).map((r) => `${r.id}: ${JSON.stringify(r.name)}`);
    expect(offenders).toEqual([]);
  });
});
