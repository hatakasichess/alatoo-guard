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

export interface DownloadProgress {
  done: number;
  total: number;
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

async function precacheVectorPackForBounds(
  paddedBounds: [number, number, number, number]
): Promise<void> {
  if (!('caches' in window)) return;
  try {
    const metaCache = await caches.open(VECTOR_META_CACHE_NAME);
    const vecCache = await caches.open(VECTOR_TILE_CACHE_NAME);

    // 1. Pre-cache OpenFreeMap planet TileJSON and resolve vector tile URL template
    const planetRes = await fetchCorsTile(OPENFREEMAP_PLANET_URL);
    if (!planetRes) return;
    await metaCache.put(OPENFREEMAP_PLANET_URL, planetRes.clone());

    const tileJson = (await planetRes.json()) as { tiles?: string[] };
    const template = tileJson.tiles?.[0];
    if (template) {
      const vectorTiles = getTilesForBounds(paddedBounds, [8, 10, 12, 13, 14], 40);
      const batchSize = 8;
      for (let i = 0; i < vectorTiles.length; i += batchSize) {
        const batch = vectorTiles.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async ({ z, x, y }) => {
            const url = template
              .replace('{z}', String(z))
              .replace('{x}', String(x))
              .replace('{y}', String(y));
            if (await vecCache.match(url)) return;
            const res = await fetchCorsTile(url);
            if (res) await vecCache.put(url, res);
          })
        );
      }
    }

    // 2. Pre-cache Latin + Cyrillic (Kyrgyz/Russian) + General Punctuation Noto Sans font glyphs
    const glyphUrls: string[] = [];
    for (const stack of CORE_FONT_STACKS) {
      for (const range of CORE_FONT_RANGES) {
        glyphUrls.push(
          `https://tiles.openfreemap.org/fonts/${encodeURIComponent(stack)}/${range}.pbf`
        );
      }
    }
    await Promise.all(
      glyphUrls.map(async (url) => {
        if (await vecCache.match(url)) return;
        const res = await fetchCorsTile(url);
        if (res) await vecCache.put(url, res);
      })
    );
  } catch {
    // Best-effort vector precache; raster tiles + tactical grid remain available offline.
  }
}

/**
 * Pre-downloads CORS-compatible mountain map tiles into Cache Storage for offline MapLibre rendering.
 * Prefers crisp OpenStreetMap & multilingual vector tiles with OpenTopoMap fallback.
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
  const zooms = [12, 13, 14, 15];
  const tiles = getTilesForBounds(paddedBounds, zooms, 300);
  const total = tiles.length;
  let done = 0;
  let cachedCount = 0;

  const cache = 'caches' in window ? await caches.open(TILE_CACHE_NAME) : null;

  const batchSize = 8;
  for (let i = 0; i < tiles.length; i += batchSize) {
    const batch = tiles.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ z, x, y }) => {
        const topoUrl = `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
        const cleanUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
        try {
          const cleanRes = await fetchCorsTile(cleanUrl);
          if (cache && cleanRes) {
            await cache.put(cleanUrl, cleanRes);
            cachedCount++;
          }

          const topoRes = await fetchCorsTile(topoUrl);
          if (cache && topoRes) {
            await cache.put(topoUrl, topoRes);
            if (!cleanRes) cachedCount++;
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

  await precacheVectorPackForBounds(paddedBounds);

  await db.offlinePacks.put({
    routeId: route.id,
    tileCount: cachedCount,
    downloadedAt: Date.now(),
    zoomLevels: zooms
  });

  return cachedCount;
}
