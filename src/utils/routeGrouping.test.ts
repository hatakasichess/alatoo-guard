import { describe, expect, it } from 'vitest';
import type { MountainRoute } from '../data/routes';
import {
  filterAndSortCorridors,
  groupRoutesByCorridor,
  matchesRouteQuery
} from './routeGrouping';

function makeRoute(overrides: Partial<MountainRoute>): MountainRoute {
  return {
    id: 'test-route',
    smsCode: 'TEST',
    regionCode: 'chuy',
    region: { ky: 'Чүй', ru: 'Чуйская обл.', en: 'Chuy Region' },
    name: { ky: 'Тест', ru: 'Тест маршрут', en: 'Test Route' },
    summary: { ky: 'Тест', ru: 'Описание', en: 'Summary' },
    difficulty: 'moderate',
    distanceKm: 5,
    estimatedHours: 3,
    minElevationM: 2000,
    maxElevationM: 2800,
    trailhead: { lat: 42.562, lon: 74.482 },
    summit: { lat: 42.546, lon: 74.517 },
    bbox: [74.48, 42.54, 74.52, 42.57],
    polyline: [
      [74.482, 42.562],
      [74.517, 42.546]
    ],
    rescuePoints: [],
    ...overrides
  };
}

describe('routeGrouping search, filtering, and variation clustering', () => {
  it('matches multilingual Cyrillic/Kyrgyz/Latin queries cleanly', () => {
    const alaKul = makeRoute({
      id: 'karakol-alakul',
      regionCode: 'issykkul',
      name: {
        ky: 'Каракол — Ала-Көл көлү (3638 м)',
        ru: 'Каракол — Озеро Ала-Куль (3638 м)',
        en: 'Karakol — Ala-Kul Lake (3638 m)'
      }
    });

    expect(matchesRouteQuery(alaKul, 'ала кол')).toBe(true);
    expect(matchesRouteQuery(alaKul, 'Ala-Kul 3638')).toBe(true);
    expect(matchesRouteQuery(alaKul, 'озеро каракол')).toBe(true);
    expect(matchesRouteQuery(alaKul, 'Сары-Челек')).toBe(false);
  });

  it('finds a name written as one word or with another vowel, and nothing by chance', () => {
    const alaKul = makeRoute({ name: { ky: 'Ала-Көл', ru: 'Озеро Ала-Куль', en: 'Ala-Kul Lake' } });
    for (const query of ['алакуль', 'Алакуль', 'алакол', 'алакөл', 'alakul', 'Ala-Köl', 'озеро алакуль']) {
      expect(matchesRouteQuery(alaKul, query), query).toBe(true);
    }
    const sonKul = makeRoute({ name: { ky: 'Соң-Көл', ru: 'Сон-Куль', en: 'Son-Kul' } });
    expect(matchesRouteQuery(sonKul, 'сонкель')).toBe(true);
    expect(matchesRouteQuery(sonKul, 'Сон-Кёль')).toBe(true);
    expect(matchesRouteQuery(sonKul, 'алакуль')).toBe(false);
    // «роал» is hidden inside «Озеро Ала-Куль» once the spaces are gone.
    expect(matchesRouteQuery(alaKul, 'роал')).toBe(false);
  });

  it('groups explicit corridorIds and auto-clusters reverse/forward matching GPX & OSM variations', () => {
    const main = makeRoute({
      id: 'ala-archa-aksai',
      corridorId: 'corridor-aksai',
      sourceTag: 'curated',
      distanceKm: 3.8
    });
    const reverseGpx = makeRoute({
      id: 'gpx-aksai-reverse',
      isCustom: true,
      regionCode: 'custom',
      distanceKm: 4.1,
      // Reversed start and finish (~within 200m of main)
      trailhead: { lat: 42.5462, lon: 74.5171 },
      summit: { lat: 42.5619, lon: 74.4828 }
    });
    const unrelated = makeRoute({
      id: 'naryn-kelsuu',
      corridorId: 'corridor-kelsuu',
      regionCode: 'naryn',
      trailhead: { lat: 40.7615, lon: 76.4325 },
      summit: { lat: 40.6568, lon: 76.3909 }
    });

    const groups = groupRoutesByCorridor([reverseGpx, main, unrelated]);
    expect(groups).toHaveLength(2);
    const aksaiGroup = groups.find((g) => g.corridorKey === 'corridor-aksai');
    expect(aksaiGroup).toBeDefined();
    expect(aksaiGroup!.variants).toHaveLength(2);
    expect(aksaiGroup!.primary.id).toBe('ala-archa-aksai');
  });

  it('filters by category/difficulty/query and promotes matching variant as primary', () => {
    const easy = makeRoute({
      id: 'cor-easy',
      corridorId: 'c1',
      difficulty: 'easy',
      activityTypes: ['day_hike', 'waterfall'],
      distanceKm: 3.2,
      name: { ky: 'А', ru: 'Водопад Лёгкий', en: 'Easy Waterfall' }
    });
    const hardVariant = makeRoute({
      id: 'cor-hard',
      corridorId: 'c1',
      difficulty: 'hard',
      activityTypes: ['multi_day', 'summit_pass'],
      distanceKm: 18.5,
      maxElevationM: 4200,
      name: { ky: 'Б', ru: 'Восхождение через ледник', en: 'Glacier Summit Variant' }
    });

    const filtered = filterAndSortCorridors([easy, hardVariant], {
      regionFilter: 'all',
      categoryFilter: 'summit_pass',
      difficultyFilter: 'hard',
      searchQuery: 'ледник',
      sortBy: 'elevation_desc'
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].primary.id).toBe('cor-hard');
    expect(filtered[0].variants).toHaveLength(1);
  });
});
