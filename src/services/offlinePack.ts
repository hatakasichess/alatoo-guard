import { db } from '../db/database';
import type { MountainRoute } from '../data/routes';
import { getTilesForBounds } from '../utils/geo';

const TILE_CACHE_NAME = 'mountain-map-tiles';

export interface DownloadProgress {
  done: number;
  total: number;
}

/**
 * Pre-downloads OpenTopoMap raster tiles into Cache Storage for offline MapLibre rendering.
 */
export async function downloadRouteOfflinePack(
  route: MountainRoute,
  onProgress?: (p: DownloadProgress) => void
): Promise<number> {
  const zooms = [12, 13, 14];
  const tiles = getTilesForBounds(route.bbox, zooms, 280);
  const total = tiles.length;
  let done = 0;
  let cachedCount = 0;

  const cache = 'caches' in window ? await caches.open(TILE_CACHE_NAME) : null;

  const batchSize = 8;
  for (let i = 0; i < tiles.length; i += batchSize) {
    const batch = tiles.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ z, x, y }) => {
        const sub = ['a', 'b', 'c'][(x + y) % 3];
        const url = `https://${sub}.tile.opentopomap.org/${z}/${x}/${y}.png`;
        try {
          const req = new Request(url, { mode: 'no-cors' });
          const res = await fetch(req);
          if (cache && (res.ok || res.type === 'opaque')) {
            await cache.put(url, res.clone());
            cachedCount++;
          }
        } catch {
          // Ignore individual tile network error; vector trail + rescue points still work offline.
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
