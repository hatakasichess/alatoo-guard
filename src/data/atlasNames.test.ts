import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from './routes';
import { ATLAS_NAME_OVERRIDES } from './atlasNameOverrides';
import { HIDDEN_ROUTE_REASONS } from './hiddenRoutes';
import atlasRoutesRaw from './atlasRoutes.json';

describe('hidden routes', () => {
  it('names only routes that exist, and none of them is shown without a guide track', () => {
    const atlasIds = new Set((atlasRoutesRaw as Array<{ id: string }>).map((r) => r.id));
    const hidden = Object.keys(HIDDEN_ROUTE_REASONS);
    expect(hidden.filter((id) => !atlasIds.has(id))).toEqual([]);
    expect(MOUNTAIN_ROUTES.filter((r) => hidden.includes(r.id) && !r.guideTrack).map((r) => r.id)).toEqual([]);
  });
});

describe('route names', () => {
  it('every override points at an existing route', () => {
    // Hidden routes keep their names, ready for when they come back.
    const ids = new Set((atlasRoutesRaw as Array<{ id: string }>).map((r) => r.id));
    expect(Object.keys(ATLAS_NAME_OVERRIDES).filter((id) => !ids.has(id))).toEqual([]);
  });

  it('shows localized, capitalized names in every language', () => {
    const offenders = MOUNTAIN_ROUTES.filter((r) => {
      const { ky, ru, en } = r.name;
      return (
        /^[a-zа-яёөүң]/.test(ru) ||
        /^[a-zа-яёөүң]/.test(ky) ||
        /[өүңӨҮҢ]/.test(ru) ||
        /[A-Za-z]{3,}/.test(ru.replace(/«[^»]*»/g, '')) ||
        /[А-Яа-яЁёӨөҮүҢң]/.test(en)
      );
    }).map((r) => `${r.id}: ${JSON.stringify(r.name)}`);
    expect(offenders).toEqual([]);
  });
});

describe('atlas route descriptions', () => {
  it('replaces every OpenStreetMap placeholder with a description built from the track', () => {
    const atlas = MOUNTAIN_ROUTES.filter((r) => r.sourceTag === 'osm');
    expect(atlas.filter((r) => /OpenStreetMap|hiking/.test(r.summary.ru))).toEqual([]);
    for (const r of atlas) {
      expect(r.summary.ru).toContain(`${r.distanceKm >= 10 ? Math.round(r.distanceKm) : r.distanceKm} км`);
      expect(r.summary.en).not.toMatch(/[А-Яа-я]/);
    }
  });
});

describe('route count in texts', () => {
  const read = (path: string) => readFileSync(path, 'utf8');

  // A guide's track can bring a hidden route back, so the texts may lag behind, but never promise more.
  it('README and the store listing do not promise more routes than the app shows', () => {
    const readme = [...read('README.md').matchAll(/\*\*(\d+) (?:маршрут|routes)/g)].map((m) => Number(m[1]));
    expect(readme).toHaveLength(3);
    expect(Math.max(...readme)).toBeLessThanOrEqual(MOUNTAIN_ROUTES.length);
    const listing = [...read('docs/play/listing.md').matchAll(/(\d{3}) (?:маршрут|(?:mountain )?routes)/g)].map((m) => Number(m[1]));
    expect(listing.length).toBeGreaterThanOrEqual(6);
    expect(Math.max(...listing)).toBeLessThanOrEqual(MOUNTAIN_ROUTES.length);
  });

  it('the bot does not promise more routes than the app shows', () => {
    const promised = [...read('cloudflare/worker.js').matchAll(/(\d+)\+ (?:оффлайн маршрут|маршрут|trails)/g)].map((m) => Number(m[1]));
    expect(promised.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...promised)).toBeLessThanOrEqual(MOUNTAIN_ROUTES.length);
  });
});
