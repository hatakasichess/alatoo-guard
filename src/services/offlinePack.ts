import { db } from '../db/database';
import type { MountainRoute } from '../data/routes';
import { computeTightRouteBounds, getTilesForBounds } from '../utils/geo';

export const TILE_CACHE_NAME = 'mountain-map-tiles-v2';
export const VECTOR_TILE_CACHE_NAME = 'mountain-vector-tiles-v1';
export const VECTOR_META_CACHE_NAME = 'mountain-vector-meta-v1';
const LEGACY_TILE_CACHE_NAME = 'mountain-map-tiles';

const OPENFREEMAP_PLANET_URL = 'https://tiles.openfreemap.org/planet';
const CORE_FONT_RANGES = ['0-255', '1024-1279', '8192-8447'];
const CORE_FONT_STACKS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'];
const VECTOR_ZOOMS = [8, 10, 12, 13, 14];
const TOPO_ZOOMS = [12, 13, 14, 15];

export interface DownloadProgress {
  done: number;
  total: number;
}

interface CacheDownloadTask {
  url: string;
  cache: Cache;
}

/**
 * Removes legacy `no-cors` opaque tile cache that could break WebGL CORS tile rendering.
 */
export async function purgeLegacyOpaqueTileCache(): Promise<void> {
  if (!('caches' in window)) return;
  try {
    await caches.delete(LEGACY_TILE_CACHE_NAME);
  } catch {
    // Ignore storage restriction errors
  }
}

async function fetchCorsTile(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (res.ok && res.status === 200 && res.type !== 'opaque') {
      return res;
    }
  } catch {
    // Ignore transient network errors
  }
  return null;
}

async function resolveVectorTileTemplate(metaCache: Cache): Promise<string | null> {
  let planetRes = await fetchCorsTile(OPENFREEMAP_PLANET_URL);
  if (planetRes) {
    await metaCache.put(OPENFREEMAP_PLANET_URL, planetRes.clone());
  } else {
    planetRes = (await metaCache.match(OPENFREEMAP_PLANET_URL)) ?? null;
  }
  if (!planetRes) return null;

  try {
    const tileJson = (await planetRes.json()) as { tiles?: string[] };
    return tileJson.tiles?.[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Pre-downloads CORS-compatible mountain map assets into Cache Storage for offline MapLibre rendering:
 * - OpenFreeMap multilingual vector tiles (zooms 8-14, up to 180 tiles) + Noto Sans glyphs for Crisp mode
 * - OpenTopoMap raster tiles (zooms 12-15, up to 220 tiles) for Topo mode
 */
export async function downloadRouteOfflinePack(
  route: MountainRoute,
  onProgress?: (p: DownloadProgress) => void
): Promise<number> {
  await purgeLegacyOpaqueTileCache();

  const tight = computeTightRouteBounds(route.polyline, route.rescuePoints);
  const paddedBounds: [number, number, number, number] = [
    tight[0] - 0.008,
    tight[1] - 0.008,
    tight[2] + 0.008,
    tight[3] + 0.008
  ];

  const tasks: CacheDownloadTask[] = [];
  const hasCaches = 'caches' in window;

  if (hasCaches) {
    const [topoCache, vecCache, metaCache] = await Promise.all([
      caches.open(TILE_CACHE_NAME),
      caches.open(VECTOR_TILE_CACHE_NAME),
      caches.open(VECTOR_META_CACHE_NAME)
    ]);

    const template = await resolveVectorTileTemplate(metaCache);
    if (template) {
      const vectorTiles = getTilesForBounds(paddedBounds, VECTOR_ZOOMS, 180);
      for (const { z, x, y } of vectorTiles) {
        const url = template
          .replace('{z}', String(z))
          .replace('{x}', String(x))
          .replace('{y}', String(y));
        tasks.push({ url, cache: vecCache });
      }
    }

    for (const stack of CORE_FONT_STACKS) {
      for (const range of CORE_FONT_RANGES) {
        tasks.push({
          url: `https://tiles.openfreemap.org/fonts/${encodeURIComponent(stack)}/${range}.pbf`,
          cache: vecCache
        });
      }
    }

    const topoTiles = getTilesForBounds(paddedBounds, TOPO_ZOOMS, 220);
    for (const { z, x, y } of topoTiles) {
      tasks.push({
        url: `https://tile.opentopomap.org/${z}/${x}/${y}.png`,
        cache: topoCache
      });
    }
  }

  const total = Math.max(1, tasks.length);
  let done = 0;
  let cachedCount = 0;

  const batchSize = 8;
  for (let i = 0; i < tasks.length; i += batchSize) {
    const batch = tasks.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ url, cache }) => {
        try {
          const existing = await cache.match(url);
          if (existing) {
            cachedCount++;
            return;
          }
          const res = await fetchCorsTile(url);
          if (res) {
            await cache.put(url, res);
            cachedCount++;
          }
        } catch {
          // Ignore individual tile error; vector trail + grid + rescue points always work offline.
        } finally {
          done++;
          onProgress?.({ done, total });
        }
      })
    );
  }

  if (tasks.length === 0) {
    onProgress?.({ done: 1, total: 1 });
  }

  await db.offlinePacks.put({
    routeId: route.id,
    tileCount: cachedCount,
    downloadedAt: Date.now(),
    zoomLevels: [...new Set([...VECTOR_ZOOMS, ...TOPO_ZOOMS])]
  });

  return cachedCount;
}
