import { describe, expect, it } from 'vitest';
import { crc32 as nodeCrc32, deflateSync, inflateSync } from 'node:zlib';
import { IMAGE_SIZE, crc32, decodePng, encodePng, frameTrack, renderTrackImage } from './trackImage.js';

/** A palette PNG made with Node's zlib, with every filter type, like a tile server sends. */
function palettePng(w: number, h: number, palette: number[][], index: (x: number, y: number) => number) {
  const rows: number[] = [];
  for (let y = 0; y < h; y++) {
    const filter = y % 5;
    const line = Array.from({ length: w }, (_, x) => index(x, y));
    const prev = y > 0 ? Array.from({ length: w }, (_, x) => index(x, y - 1)) : Array(w).fill(0);
    rows.push(filter);
    for (let x = 0; x < w; x++) {
      const a = x > 0 ? line[x - 1] : 0;
      const b = prev[x];
      const c = x > 0 ? prev[x - 1] : 0;
      const p = a + b - c;
      const pr = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const pred = [0, a, b, (a + b) >> 1, pr][filter];
      rows.push((line[x] - pred) & 255);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(nodeCrc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 3, 0, 0, 0], 8);
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('PLTE', Buffer.from(palette.flat())),
      chunk('IDAT', deflateSync(Buffer.from(rows))),
      chunk('IEND', Buffer.alloc(0))
    ])
  );
}

const PALETTE = [
  [240, 235, 220],
  [120, 170, 90],
  [60, 90, 200],
  [200, 30, 30]
];

describe('track picture', () => {
  it('computes CRC-32 like zlib', () => {
    const bytes = new Uint8Array(1000).map((_, i) => (i * 31 + 7) & 255);
    expect(crc32(bytes)).toBe(nodeCrc32(Buffer.from(bytes)));
    expect(crc32(bytes, 3, 997)).toBe(nodeCrc32(Buffer.from(bytes.subarray(3, 997))));
  });

  it('decodes palette PNGs with every filter', async () => {
    const index = (x: number, y: number) => (x * 3 + y * 7 + ((x * y) >> 3)) % 4;
    const png = palettePng(37, 23, PALETTE, index);
    const { width, height, rgb } = await decodePng(png);
    expect([width, height]).toEqual([37, 23]);
    for (const [x, y] of [[0, 0], [36, 0], [5, 7], [20, 22], [36, 22]]) {
      const j = (y * 37 + x) * 3;
      expect([...rgb!.subarray(j, j + 3)]).toEqual(PALETTE[index(x, y)]);
    }
  });

  it('writes a PNG that zlib and the decoder read back', async () => {
    const rgb = new Uint8Array(70 * 40 * 3).map((_, i) => (i * 13) & 255);
    const png = encodePng(70, 40, rgb);
    // Every chunk's CRC is right and the data inflates (Adler-32 included).
    let p = 8;
    const view = Buffer.from(png);
    while (p < view.length) {
      const len = view.readUInt32BE(p);
      expect(view.readUInt32BE(p + 8 + len)).toBe(nodeCrc32(view.subarray(p + 4, p + 8 + len)));
      if (view.toString('latin1', p + 4, p + 8) === 'IDAT') expect(inflateSync(view.subarray(p + 8, p + 8 + len)).length).toBe(40 * 211);
      p += 12 + len;
    }
    expect((await decodePng(png)).rgb).toEqual(rgb);
  });

  it('frames the track in two by two tiles at the largest zoom that fits', () => {
    const track = [
      [74.62, 42.66],
      [74.64, 42.625]
    ];
    const { z, left, top } = frameTrack(track);
    expect(left % 256).toBe(0);
    expect(top % 256).toBe(0);
    const px = (lon: number) => ((lon + 180) / 360) * 256 * 2 ** z - left;
    expect(px(74.62)).toBeGreaterThan(20);
    expect(px(74.64)).toBeLessThan(IMAGE_SIZE - 20);
    // One zoom closer would not fit.
    const closer = 2 ** (z + 1) * 256;
    const span = Math.abs((((74.64 - 74.62) / 360) * closer));
    const h = Math.abs(Math.log(Math.tan(Math.PI / 4 + (42.66 * Math.PI) / 360)) - Math.log(Math.tan(Math.PI / 4 + (42.625 * Math.PI) / 360))) / (2 * Math.PI) * closer;
    expect(Math.max(span, h)).toBeGreaterThan(IMAGE_SIZE - 2 * 28 - 256);
  });

  it('draws the line over four tiles, or on a grid when there are none', async () => {
    const track = Array.from({ length: 40 }, (_, i) => [74.62 + i * 0.0005, 42.66 - i * 0.0009, 2000]);
    const urls: string[] = [];
    const tile = palettePng(256, 256, PALETTE, () => 1);
    const withTiles = await renderTrackImage(track, {
      fetchImpl: (async (url: string) => {
        urls.push(url);
        return new Response(tile);
      }) as typeof fetch
    });
    expect(urls).toHaveLength(4);
    expect(urls[0]).toMatch(/^https:\/\/tile\.opentopomap\.org\/\d+\/\d+\/\d+\.png$/);
    expect(withTiles.credit).toMatch(/OpenTopoMap/);
    const { rgb } = await decodePng(withTiles.png);
    const colours = new Set<string>();
    for (let i = 0; i < rgb!.length; i += 3) colours.add(`${rgb![i]},${rgb![i + 1]},${rgb![i + 2]}`);
    expect(colours).toContain('120,170,90'); // the map
    expect(colours).toContain('220,38,38'); // the track
    expect(colours).toContain('16,185,129'); // the start

    const offline = await renderTrackImage(track, { fetchImpl: (async () => new Response('down', { status: 503 })) as unknown as typeof fetch });
    expect(offline.credit).toBeNull();
    expect((await decodePng(offline.png)).width).toBe(IMAGE_SIZE);
  });
});
