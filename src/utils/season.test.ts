import { describe, expect, it } from 'vitest';
import { bishkekMonth, isInSeason, SEASON_TEXT, seasonWarning } from './season';

describe('season warning', () => {
  it('flags avalanche terrain in winter', () => {
    expect(seasonWarning({ maxElevationM: 3913 }, 1)).toEqual({ kind: 'winter_high', level: 'high' });
    expect(seasonWarning({ maxElevationM: 3000 }, 11)).toEqual({ kind: 'winter_high', level: 'high' });
  });

  it('warns about ice on lower winter trails', () => {
    expect(seasonWarning({ maxElevationM: 2797 }, 12)?.kind).toBe('winter_ice');
    expect(seasonWarning({ maxElevationM: 1600 }, 12)).toBeNull();
  });

  it('shoulder seasons only matter for high routes, summer has none', () => {
    expect(seasonWarning({ maxElevationM: 3800 }, 6)?.kind).toBe('early_season');
    expect(seasonWarning({ maxElevationM: 3800 }, 10)?.kind).toBe('late_season');
    expect(seasonWarning({ maxElevationM: 3200 }, 6)).toBeNull();
    expect(seasonWarning({ maxElevationM: 4500 }, 7)).toBeNull();
  });

  it('uses the Bishkek month at the year boundary', () => {
    expect(bishkekMonth(Date.parse('2026-12-31T19:00:00Z'))).toBe(1); // 01:00 on Jan 1 in Bishkek
  });

  it('has text in every language', () => {
    for (const texts of Object.values(SEASON_TEXT)) {
      expect(texts.ky && texts.ru && texts.en).toBeTruthy();
      expect(texts.en).not.toMatch(/[А-Яа-я]/);
    }
  });
});

describe('"good this season" filter', () => {
  it('drops winter routes above 3000 m and keeps icy lower ones; keeps everything in summer', () => {
    expect(isInSeason({ maxElevationM: 3100 }, 12)).toBe(false);
    expect(isInSeason({ maxElevationM: 2600 }, 1)).toBe(true);
    expect(isInSeason({ maxElevationM: 4500 }, 7)).toBe(true);
    expect(isInSeason({ maxElevationM: 3800 }, 5)).toBe(true);
  });
});

describe('altitude advice', () => {
  it('only for routes reaching 3000 m, with acclimatisation advice for multi-day ones', async () => {
    const { altitudeAdvice } = await import('./altitude');
    expect(altitudeAdvice({ maxElevationM: 2797, estimatedHours: 4.5 })).toBeNull();
    expect(altitudeAdvice({ maxElevationM: 3913, estimatedHours: 9 })).toEqual({ multiDay: false });
    expect(altitudeAdvice({ maxElevationM: 3665, estimatedHours: 17.5 })).toEqual({ multiDay: false });
    expect(altitudeAdvice({ maxElevationM: 4200, estimatedHours: 40 })).toEqual({ multiDay: true });
  });
});
