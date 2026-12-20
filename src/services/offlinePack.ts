import { db, type OfflinePackRecord } from '../db/database';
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
  done: number; // saved, including existing hits
  total: number;
}

interface CacheDownloadTask {
  url: string;
  kind: 'vector' | 'topo';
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
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
    if (res.ok && res.status === 200 && res.type !== 'opaque') {
      return res;
    }
  } catch {
    // Ignore transient network errors
  }
  return null;
}

async function readTemplate(response?: Response | null): Promise<string | null> {
  try {
    const template = (await response?.json())?.tiles?.[0];
    if (typeof template === 'string' && ['{z}', '{x}', '{y}'].every(key => template.includes(key))) {
      return template;
    }
  } catch {
    // Invalid metadata cannot establish vector coverage.
  }
  return null;
}

async function resolveVectorTileTemplate(metaCache: Cache): Promise<string | null> {
  const response = await fetchCorsTile(OPENFREEMAP_PLANET_URL);
  const template = await readTemplate(response?.clone());
  if (template && response) {
    await metaCache.put(OPENFREEMAP_PLANET_URL, response);
    return template;
  }
  return readTemplate(await metaCache.match(OPENFREEMAP_PLANET_URL));
}

// Use a stable placeholder so the estimate and missing metadata still include vector tiles.
function routeTasks(route: MountainRoute): CacheDownloadTask[] {
  if (!route.polyline.length) throw new Error('Missing route track');
  const [west, south, east, north] = computeTightRouteBounds(route.polyline, route.rescuePoints);
  const bounds: [number, number, number, number] = [west - 0.008, south - 0.008, east + 0.008, north + 0.008];
  const tasks: CacheDownloadTask[] = [];
  for (const { z, x, y } of getTilesForBounds(bounds, VECTOR_ZOOMS, 180)) {
    tasks.push({ kind: 'vector', url: `vector/${z}/${x}/${y}` });
  }
  for (const stack of CORE_FONT_STACKS) {
    for (const range of CORE_FONT_RANGES) {
      tasks.push({
        kind: 'vector',
        url: `https://tiles.openfreemap.org/fonts/${encodeURIComponent(stack)}/${range}.pbf`
      });
    }
  }
  for (const { z, x, y } of getTilesForBounds(bounds, TOPO_ZOOMS, 220)) {
    tasks.push({ kind: 'topo', url: `https://tile.opentopomap.org/${z}/${x}/${y}.png` });
  }
  return tasks;
}

export function estimateTiles(routes: MountainRoute[]) {
  if (routes.some(route => !route.polyline.length)) return null;
  const urls = new Set(routes.flatMap(route => routeTasks(route).map(task => task.url)));
  return urls.size ? urls.size - CORE_FONT_RANGES.length * CORE_FONT_STACKS.length : 0;
}

export function packPercent(pack?: OfflinePackRecord) {
  if (!pack?.expectedTileCount || pack.tileCount > pack.expectedTileCount) return 0;
  return Math.floor(pack.tileCount * 100 / pack.expectedTileCount);
}

async function openPackCaches() {
  await purgeLegacyOpaqueTileCache();
  const [topo, vector, metadata] = await Promise.all([
    caches.open(TILE_CACHE_NAME), caches.open(VECTOR_TILE_CACHE_NAME), caches.open(VECTOR_META_CACHE_NAME)
  ]);
  const template = await resolveVectorTileTemplate(metadata);
  return { topo, vector, template };
}

function tileUrl({ url }: CacheDownloadTask, template: string | null) {
  if (!url.startsWith('vector/')) return url;
  const [, z, x, y] = url.split('/');
  return template?.replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

// Cache Storage can be evicted independently of IndexedDB. Reconcile old and
// current records locally, without fetching tiles or loading their bodies.
export async function checkedPacks(routes: MountainRoute[]) {
  const records = await db.offlinePacks.toArray();
  const packs: Record<string, OfflinePackRecord> = {};
  if (!records.length) return packs;
  const [topo, vector, metadata] = await Promise.all([
    caches.open(TILE_CACHE_NAME), caches.open(VECTOR_TILE_CACHE_NAME), caches.open(VECTOR_META_CACHE_NAME)
  ]);
  const template = await readTemplate(await metadata.match(OPENFREEMAP_PLANET_URL));
  const keys = async (cache: Cache) => new Set((await cache.keys()).map(request => request.url));
  const urls = { topo: await keys(topo), vector: await keys(vector) };
  for (const record of records) {
    const route = routes.find(r => r.id === record.routeId);
    if (!route?.polyline.length) continue;
    const tasks = routeTasks(route);
    const saved = tasks.filter(task => urls[task.kind].has(tileUrl(task, template) ?? ''));
    packs[route.id] = { ...record, tileCount: saved.length, expectedTileCount: tasks.length };
  }
  return packs;
}

async function saveTask(task: CacheDownloadTask, storage: Awaited<ReturnType<typeof openPackCaches>>) {
  const cache = storage[task.kind];
  const url = tileUrl(task, storage.template);
  if (!url) return false;
  try {
    if ((await cache.match(url))?.status === 200) return true;
    const response = await fetchCorsTile(url);
    if (!response) return false;
    await cache.put(url, response);
    return true;
  } catch {
    return false;
  }
}

// One session per area. Remember failures too so overlapping routes don't retry
// a missing tile until the user resumes. Persist each route before moving on.
export function createPackSession() {
  const results = new Map<string, Promise<boolean>>();
  let storage: ReturnType<typeof openPackCaches> | undefined;
  return async (route: MountainRoute, onProgress?: (p: DownloadProgress) => void) => {
    const tasks = routeTasks(route);
    const opened = await (storage ??= openPackCaches());
    let done = 0;
    for (let i = 0; i < tasks.length; i += 8) {
      await Promise.all(tasks.slice(i, i + 8).map(async task => {
        const saved = results.get(task.url) ?? saveTask(task, opened);
        results.set(task.url, saved);
        if (await saved) done++;
      }));
      onProgress?.({ done, total: tasks.length });
    }
    const record: OfflinePackRecord = {
      routeId: route.id,
      tileCount: done,
      expectedTileCount: tasks.length,
      downloadedAt: Date.now(),
      zoomLevels: [...new Set([...VECTOR_ZOOMS, ...TOPO_ZOOMS])]
    };
    await db.offlinePacks.put(record);
    return record;
  };
}

export async function downloadRouteOfflinePack(route: MountainRoute, onProgress?: (p: DownloadProgress) => void) {
  return (await createPackSession()(route, onProgress)).tileCount;
}
