import { afterEach, expect, it, vi } from 'vitest';
import type { MountainRoute } from '../data/routes';
import { db } from '../db/database';
import { checkedPacks, createPackSession, estimateTiles, packPercent } from './offlinePack';

vi.mock('../db/database', () => ({ db: { offlinePacks: { put: vi.fn(), toArray: vi.fn() } } }));

const route = { id: 'a', polyline: [[74.5, 42.55]], rescuePoints: [] } as unknown as MountainRoute;
const other = { ...route, id: 'b' };
const planet = 'https://tiles.openfreemap.org/planet';

function setup(failMetadata = false) {
  const saved = new Map<string, Response>();
  const cache = {
    keys: async () => [...saved.keys()].map(url => new Request(url)),
    match: async (url: string) => saved.get(url)?.clone(),
    put: async (url: string, response: Response) => saved.set(url, response)
  };
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('caches', { open: async () => cache, delete: vi.fn() });
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === planet) return failMetadata ? new Response(null, { status: 503 })
      : Response.json({ tiles: [planet + '/{z}/{x}/{y}.pbf'] });
    requests.push(url);
    return new Response(null, { status: requests.length === 1 ? 503 : 200 });
  });
  return { requests, saved };
}

afterEach(() => vi.unstubAllGlobals());

it('shares successful and failed requests across routes and resumes only the missing tile', async () => {
  const { requests } = setup();
  const download = createPackSession();
  const first = await download(route);
  expect(first.tileCount).toBe(first.expectedTileCount! - 1);
  expect(packPercent(first)).toBeLessThan(100);
  expect(packPercent({ ...first, expectedTileCount: undefined })).toBe(0);
  expect(db.offlinePacks.put).toHaveBeenCalledWith(first);
  expect(await download(other)).toMatchObject({ tileCount: first.tileCount });
  expect(estimateTiles([route, other])).toBe(estimateTiles([route]));
  expect(requests).toHaveLength(first.expectedTileCount!);
  const retry = createPackSession();
  expect(packPercent(await retry(route))).toBe(100);
  expect(packPercent(await retry(other))).toBe(100);
  expect(requests.slice(first.expectedTileCount)).toEqual([requests[0]]);
});

it('counts vector tiles even when metadata fails', async () => {
  const { requests } = setup(true);
  const record = await createPackSession()(route);
  expect(record.expectedTileCount).toBeGreaterThan(requests.length);
  expect(packPercent(record)).toBeLessThan(100);
});

it('downgrades a saved pack after eviction without fetching anything', async () => {
  const { requests, saved } = setup();
  await createPackSession()(route);
  const record = await createPackSession()(route);
  vi.mocked(db.offlinePacks.toArray).mockResolvedValue([record]);
  expect(packPercent((await checkedPacks([route])).a)).toBe(100);
  saved.delete(requests[0]);
  const before = requests.length;
  expect(packPercent((await checkedPacks([route])).a)).toBeLessThan(100);
  expect(requests).toHaveLength(before);
});
