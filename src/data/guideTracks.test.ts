import { describe, expect, it, vi } from 'vitest';
import guideTracks from './guideTracks.json';
import guideRoutes from './guideRoutes.json';
import { MOUNTAIN_ROUTES, type MountainRoute } from './routes';
import { MAX_ROUTE_POINTS, PROFILE_POINTS, type GuideTrackEntry } from '../utils/guideTrackImport';

describe('guide tracks', () => {
  it('belong to routes the app shows and look like route geometry', () => {
    for (const [id, g] of Object.entries(guideTracks as unknown as Record<string, GuideTrackEntry>)) {
      const route = MOUNTAIN_ROUTES.find((r) => r.id === id);
      expect(route, id).toBeDefined();
      expect(route!.guideTrack?.guideName).toBe(g.guideName);
      expect(route!.polyline).toEqual(g.polyline);
      expect(g.polyline.length).toBeGreaterThanOrEqual(2);
      expect(g.polyline.length).toBeLessThanOrEqual(MAX_ROUTE_POINTS);
      expect(g.elevationProfile).toHaveLength(PROFILE_POINTS);
      expect(g.walkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('new routes from guides are complete routes the app shows', () => {
    const ids = new Set(MOUNTAIN_ROUTES.map((r) => r.id));
    expect(ids.size).toBe(MOUNTAIN_ROUTES.length);
    const regions = new Set(MOUNTAIN_ROUTES.filter((r) => !r.id.startsWith('guide-')).map((r) => r.regionCode));
    for (const g of guideRoutes as unknown as MountainRoute[]) {
      expect(g.id, g.id).toMatch(/^guide-[a-z0-9-]{4,40}$/);
      expect(ids.has(g.id)).toBe(true);
      expect(regions.has(g.regionCode), g.id).toBe(true);
      for (const lang of ['ky', 'ru', 'en'] as const) {
        expect(g.name[lang].length, g.id).toBeGreaterThan(2);
        expect(g.region[lang].length, g.id).toBeGreaterThan(2);
        expect(g.summary[lang].length, g.id).toBeGreaterThan(2);
      }
      expect(['easy', 'moderate', 'hard']).toContain(g.difficulty);
      expect(g.polyline.length).toBeGreaterThanOrEqual(2);
      expect(g.polyline.length).toBeLessThanOrEqual(MAX_ROUTE_POINTS);
      expect(g.elevationProfile).toHaveLength(PROFILE_POINTS);
      expect(g.guideTrack?.guideName.length).toBeGreaterThan(1);
      expect(g.rescuePoints.length).toBeGreaterThan(0);
    }
  });

  it('replace the approximate line and its numbers', async () => {
    vi.resetModules();
    vi.doMock('./guideTracks.json', () => ({
      default: {
        'kegeti-waterfall-easy': {
          guideName: 'Айгуль',
          guideOrg: 'Альпклуб',
          walkedOn: '2026-12-10',
          distanceKm: 7.4,
          estimatedHours: 3.1,
          minElevationM: 1490,
          maxElevationM: 1850,
          trailhead: { lat: 42.619, lon: 75.141 },
          summit: { lat: 42.564, lon: 75.119 },
          bbox: [75.119, 42.564, 75.141, 42.619],
          elevationProfile: Array(16).fill(1500),
          polyline: [
            [75.141, 42.619],
            [75.119, 42.564]
          ]
        }
      }
    }));
    const { MOUNTAIN_ROUTES: routes } = await import('./routes');
    const r = routes.find((x) => x.id === 'kegeti-waterfall-easy')!;
    expect(r).toMatchObject({
      distanceKm: 7.4,
      estimatedHours: 3.1,
      maxElevationM: 1850,
      sourceTag: 'curated',
      guideTrack: { guideName: 'Айгуль', guideOrg: 'Альпклуб', walkedOn: '2026-12-10' }
    });
    expect(r.polyline).toHaveLength(2);
    expect(routes.find((x) => x.id === 'ala-archa-aksai')!.guideTrack).toBeUndefined();
    vi.doUnmock('./guideTracks.json');
  });

  it('bring back a route hidden after the audit', async () => {
    const hidden = 'kara-suu-lake-toktogul';
    expect(MOUNTAIN_ROUTES.some((r) => r.id === hidden)).toBe(false);
    vi.resetModules();
    vi.doMock('./guideTracks.json', () => ({
      default: {
        [hidden]: {
          guideName: 'Бакыт',
          walkedOn: '2026-12-10',
          distanceKm: 5,
          estimatedHours: 2,
          minElevationM: 900,
          maxElevationM: 1200,
          trailhead: { lat: 41.9, lon: 73.1 },
          summit: { lat: 41.92, lon: 73.12 },
          bbox: [73.088, 41.888, 73.132, 41.932],
          elevationProfile: Array(16).fill(1000),
          polyline: [
            [73.1, 41.9],
            [73.12, 41.92]
          ]
        }
      }
    }));
    const { MOUNTAIN_ROUTES: routes } = await import('./routes');
    expect(routes.find((r) => r.id === hidden)?.guideTrack?.guideName).toBe('Бакыт');
    vi.doUnmock('./guideTracks.json');
  });
});
