import { describe, expect, it, vi } from 'vitest';
import guideTracks from './guideTracks.json';
import { MOUNTAIN_ROUTES } from './routes';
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
});
