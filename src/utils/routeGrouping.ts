import type { MountainRoute, RegionCode, RouteCategory } from '../data/routes';
import { haversineMeters, type Language } from './geo';

export type RouteSortOption =
  | 'featured'
  | 'distance_asc'
  | 'distance_desc'
  | 'elevation_desc'
  | 'duration_asc';

export interface RouteCorridorGroup {
  corridorKey: string;
  primary: MountainRoute;
  variants: MountainRoute[];
}

const CHAR_NORMALIZE_MAP: Record<string, string> = {
  ё: 'е',
  ө: 'о',
  ү: 'у',
  ң: 'н',
  қ: 'к',
  ғ: 'г',
  ұ: 'у',
  ә: 'а',
  і: 'и',
  й: 'и'
};

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .split('')
    .map((ch) => CHAR_NORMALIZE_MAP[ch] ?? ch)
    .join('')
    .replace(/[-–—_./()«»"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Names people write in many ways: «Ала-Куль», «алакуль», «Сон-Кёль», «сонкуль», "Issykkul". */
function foldName(input: string): string {
  return normalizeSearchText(input)
    .replace(/[\sьъ]/g, '')
    .replace(/к[уое]л/g, 'кул')
    .replace(/k[uoöe]l/g, 'kul');
}

export function matchesRouteQuery(route: MountainRoute, query: string): boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return true;
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalizeSearchText(
    [
      route.name.ky,
      route.name.ru,
      route.name.en,
      route.region.ky,
      route.region.ru,
      route.region.en,
      route.summary.ky,
      route.summary.ru,
      route.summary.en,
      route.variantLabel?.ky ?? '',
      route.variantLabel?.ru ?? '',
      route.variantLabel?.en ?? '',
      route.smsCode,
      String(route.maxElevationM),
      String(route.minElevationM),
      route.id
    ].join(' ')
  );

  if (tokens.every((tok) => haystack.includes(tok))) return true;

  // Then the names without spaces and hyphens. Short words are left out: joined names contain them by chance.
  const names = [route.name.ky, route.name.ru, route.name.en].map(foldName);
  const inNames = (text: string) => {
    const folded = foldName(text);
    return folded.length >= 5 && names.some((name) => name.includes(folded));
  };
  return inNames(query) || tokens.every((tok) => haystack.includes(tok) || inNames(tok));
}

function areEndpointsClose(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
  thresholdMeters = 1300
): boolean {
  return haversineMeters(a.lat, a.lon, b.lat, b.lon) <= thresholdMeters;
}

function isSameCorridorByEndpoints(a: MountainRoute, b: MountainRoute): boolean {
  const forwardMatch =
    areEndpointsClose(a.trailhead, b.trailhead) && areEndpointsClose(a.summit, b.summit);
  const reverseMatch =
    areEndpointsClose(a.trailhead, b.summit) && areEndpointsClose(a.summit, b.trailhead);
  return forwardMatch || reverseMatch;
}

function variantSortScore(r: MountainRoute): number {
  if (r.isCustom) return 1;
  if (r.guideTrack) return -1;
  if (r.sourceTag === 'curated') return 0;
  if (r.sourceTag === 'osm') return 2;
  return 1;
}

/**
 * Groups routes sharing the same corridorId OR nearly identical start/end trailheads
 * (forward or reverse) into expandable variation cards.
 * Uses 2 passes so explicit corridorId groups always exist before matching unkeyed GPX/OSM tracks.
 */
export function groupRoutesByCorridor(routes: MountainRoute[]): RouteCorridorGroup[] {
  const explicitGroups: RouteCorridorGroup[] = [];
  const customStandaloneGroups: RouteCorridorGroup[] = [];
  const unkeyedGroups: RouteCorridorGroup[] = [];
  const byCorridorId = new Map<string, RouteCorridorGroup>();

  // Pass 1: Build explicit corridorId groups
  for (const route of routes) {
    if (!route.corridorId) continue;
    const existing = byCorridorId.get(route.corridorId);
    if (existing) {
      existing.variants.push(route);
      continue;
    }
    const created: RouteCorridorGroup = {
      corridorKey: route.corridorId,
      primary: route,
      variants: [route]
    };
    byCorridorId.set(route.corridorId, created);
    explicitGroups.push(created);
  }

  // Pass 2: Attach unkeyed routes (OSM or user-imported GPX) to matching corridors or new groups
  const candidateTargets = () => [...explicitGroups, ...unkeyedGroups, ...customStandaloneGroups];
  for (const route of routes) {
    if (route.corridorId) continue;
    const exactMatch = candidateTargets().find((g) => isSameCorridorByEndpoints(g.primary, route));
    if (exactMatch) {
      exactMatch.variants.push(route);
    } else {
      const created: RouteCorridorGroup = {
        corridorKey: route.id,
        primary: route,
        variants: [route]
      };
      if (route.isCustom) {
        customStandaloneGroups.push(created);
      } else {
        unkeyedGroups.push(created);
      }
    }
  }

  const groups = [...customStandaloneGroups, ...explicitGroups, ...unkeyedGroups];

  for (const g of groups) {
    g.variants.sort((a, b) => {
      const scoreDiff = variantSortScore(a) - variantSortScore(b);
      if (scoreDiff !== 0) return scoreDiff;
      return a.distanceKm - b.distanceKm;
    });
    g.primary = g.variants[0];
  }

  return groups;
}

export function getVariantDisplayLabel(
  route: MountainRoute,
  index: number,
  lang: Language
): string {
  const explicit = route.variantLabel?.[lang];
  if (explicit) return explicit;
  if (route.isCustom) {
    return `GPX · ${route.distanceKm} ${lang === 'en' ? 'km' : 'км'}`;
  }
  const prefix = lang === 'en' ? 'Option' : lang === 'ky' ? 'Вариант' : 'Вариант';
  const unit = lang === 'en' ? 'km' : 'км';
  return `${prefix} ${index + 1} · ${route.distanceKm} ${unit}`;
}

export interface CorridorFilterParams {
  regionFilter: 'all' | RegionCode;
  categoryFilter: 'all' | RouteCategory;
  difficultyFilter: 'all' | MountainRoute['difficulty'];
  searchQuery: string;
  sortBy: RouteSortOption;
}

function matchesNonSearchFilters(
  r: MountainRoute,
  regionFilter: 'all' | RegionCode,
  categoryFilter: 'all' | RouteCategory,
  difficultyFilter: 'all' | MountainRoute['difficulty']
): boolean {
  if (regionFilter !== 'all' && r.regionCode !== regionFilter) {
    return false;
  }
  if (difficultyFilter !== 'all' && r.difficulty !== difficultyFilter) {
    return false;
  }
  if (categoryFilter !== 'all') {
    const cats = r.activityTypes ?? inferDefaultCategories(r);
    if (!cats.includes(categoryFilter)) {
      return false;
    }
  }
  return true;
}

export function inferDefaultCategories(r: Pick<MountainRoute, 'name' | 'distanceKm' | 'estimatedHours' | 'maxElevationM'>): RouteCategory[] {
  const cats = new Set<RouteCategory>();
  const txt = normalizeSearchText(`${r.name.en} ${r.name.ru} ${r.name.ky}`);
  if (r.estimatedHours > 7.5 || r.distanceKm >= 14) {
    cats.add('multi_day');
  } else {
    cats.add('day_hike');
  }
  if (/(lake|озер|кол|kul|kol|кель)/.test(txt)) cats.add('lake');
  if (/(waterfall|водопад|шаркырат)/.test(txt)) cats.add('waterfall');
  if (/(pass|peak|пик|перевал|ашуу|чоку|summit|глац)/.test(txt) || r.maxElevationM >= 3600) {
    cats.add('summit_pass');
  }
  if (/(canyon|gorge|каньон|ущел|капчыгай)/.test(txt)) cats.add('canyon_gorge');
  if (/(hot spring|warm spring|source|терм|источник|курорт|арашан|ысык ата)/.test(txt)) {
    cats.add('hot_spring');
  }
  if (/(horse|mtb|конн|вело|байк|ат)/.test(txt)) cats.add('horse_mtb');
  return [...cats];
}

export function filterAndSortCorridors(
  routes: MountainRoute[],
  params: CorridorFilterParams
): RouteCorridorGroup[] {
  const allGroups = groupRoutesByCorridor(routes);
  const hasQuery = params.searchQuery.trim().length > 0;
  const matchedGroups: RouteCorridorGroup[] = [];

  for (const group of allGroups) {
    const matchingVariants = group.variants.filter(
      (v) =>
        matchesNonSearchFilters(
          v,
          params.regionFilter,
          params.categoryFilter,
          params.difficultyFilter
        ) && (!hasQuery || matchesRouteQuery(v, params.searchQuery))
    );

    if (matchingVariants.length === 0) continue;

    matchedGroups.push({
      corridorKey: group.corridorKey,
      primary: matchingVariants[0],
      variants: matchingVariants
    });
  }

  if (params.sortBy === 'featured') {
    return matchedGroups;
  }

  return [...matchedGroups].sort((a, b) => {
    switch (params.sortBy) {
      case 'distance_asc':
        return a.primary.distanceKm - b.primary.distanceKm;
      case 'distance_desc':
        return b.primary.distanceKm - a.primary.distanceKm;
      case 'elevation_desc':
        return b.primary.maxElevationM - a.primary.maxElevationM;
      case 'duration_asc':
        return a.primary.estimatedHours - b.primary.estimatedHours;
      default:
        return 0;
    }
  });
}

export const REGION_ORDER: RegionCode[] = [
  'custom',
  'chuy',
  'issykkul',
  'naryn',
  'jalalabad',
  'osh',
  'talas',
  'batken'
];

const REGION_GROUP_TITLES: Record<RegionCode, Record<Language, string>> = {
  custom: { ky: 'Менин GPX тректерим', ru: 'Мои GPX-треки', en: 'My GPX Tracks' },
  chuy: { ky: 'Чүй облусу', ru: 'Чуйская область', en: 'Chuy Region' },
  issykkul: { ky: 'Ысык-Көл облусу', ru: 'Иссык-Кульская область', en: 'Issyk-Kul Region' },
  naryn: { ky: 'Нарын облусу', ru: 'Нарынская область', en: 'Naryn Region' },
  jalalabad: { ky: 'Жалал-Абад облусу', ru: 'Джалал-Абадская область', en: 'Jalal-Abad Region' },
  osh: { ky: 'Ош / Алай', ru: 'Ош / Алай', en: 'Osh / Alay' },
  talas: { ky: 'Талас облусу', ru: 'Таласская область', en: 'Talas Region' },
  batken: { ky: 'Баткен облусу', ru: 'Баткенская область', en: 'Batken Region' }
};

export function groupRoutesForSelect(
  routes: MountainRoute[],
  lang: Language
): Array<{ regionCode: RegionCode; label: string; items: MountainRoute[] }> {
  const byRegion = new Map<RegionCode, MountainRoute[]>();
  for (const r of routes) {
    const bucket = byRegion.get(r.regionCode);
    if (bucket) bucket.push(r);
    else byRegion.set(r.regionCode, [r]);
  }
  const result: Array<{ regionCode: RegionCode; label: string; items: MountainRoute[] }> = [];
  for (const code of REGION_ORDER) {
    const items = byRegion.get(code);
    if (items && items.length > 0) {
      result.push({ regionCode: code, label: REGION_GROUP_TITLES[code][lang], items });
    }
  }
  return result;
}

