/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import atlasRoutes from '../data/atlasRoutes.json';
import { decodePolyline, encodePolyline } from './polylineCodec';

describe('polyline codec', () => {
  it('round-trips coordinates with 5 decimals', () => {
    const line: [number, number][] = [
      [74.48316, 42.56187],
      [74.48403, 42.56085],
      [-0.00001, -12.3],
      [179.99999, 85]
    ];
    expect(decodePolyline(encodePolyline(line))).toEqual(line);
  });

  it('the app gets exactly the tracks stored in atlasRoutes.json', () => {
    const raw = JSON.parse(readFileSync(new URL('../data/atlasRoutes.json', import.meta.url), 'utf-8')) as {
      id: string;
      polyline: [number, number][];
    }[];
    const loaded = atlasRoutes as unknown as { id: string; polyline: [number, number][] }[];
    expect(loaded.length).toBe(raw.length);
    raw.forEach((r, i) => {
      expect(loaded[i].id).toBe(r.id);
      expect(loaded[i].polyline).toEqual(r.polyline);
      // and the encoded form survives a round trip for every real track
      expect(decodePolyline(encodePolyline(r.polyline))).toEqual(r.polyline);
    });
  });
});
