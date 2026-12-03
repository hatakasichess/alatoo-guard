import { db } from '../db/database';
import type { MountainRoute } from '../data/routes';
import { computeTightRouteBounds, getTilesForBounds } from '../utils/geo';

export const TILE_CACHE_NAME = 'mountain-map-tiles-v2';
const LEGACY_TILE_CACHE_NAME = 'mountain-map-tiles';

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

/**
 * Pre-downloads CORS-compatible mountain map tiles into Cache Storage for offline MapLibre rendering.
 * Prefers crisp OpenStreetMap tiles (fast CDN, zoom 12..15) with OpenTopoMap fallback.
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

  await db.offlinePacks.put({
    routeId: route.id,
    tileCount: cachedCount,
    downloadedAt: Date.now(),
    zoomLevels: zooms
  });

  return cachedCount;
}
