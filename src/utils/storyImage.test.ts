import { describe, expect, it } from 'vitest';
import { fitMercatorView } from './storyImage';
import { projectTrack } from './trackShape';

describe('story image track projection', () => {
  it('fits the track inside the box, north up, keeping proportions', () => {
    const box = { x: 100, y: 200, w: 800, h: 600 };
    const pts = projectTrack(
      [
        [74.48, 42.56],
        [74.5, 42.54]
      ],
      box
    );
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThanOrEqual(box.x - 1e-6);
      expect(x).toBeLessThanOrEqual(box.x + box.w + 1e-6);
      expect(y).toBeGreaterThanOrEqual(box.y - 1e-6);
      expect(y).toBeLessThanOrEqual(box.y + box.h + 1e-6);
    }
    // the northern start is drawn above the southern end, the western start left of the eastern end
    expect(pts[0][1]).toBeLessThan(pts[1][1]);
    expect(pts[0][0]).toBeLessThan(pts[1][0]);
  });

  it('handles an empty track', () => {
    expect(projectTrack([], { x: 0, y: 0, w: 10, h: 10 })).toEqual([]);
  });
});

describe('story map view', () => {
  const box = { x: 60, y: 500, w: 960, h: 800 };
  const akSai: [number, number][] = [
    [74.4832, 42.5619],
    [74.5, 42.548],
    [74.5131, 42.5364]
  ];

  it('fits the track inside the map box with padding', () => {
    const view = fitMercatorView(akSai, box);
    for (const [lon, lat] of akSai) {
      const [x, y] = view.toCanvas(lon, lat);
      expect(x).toBeGreaterThan(box.x + box.w * 0.1);
      expect(x).toBeLessThan(box.x + box.w * 0.9);
      expect(y).toBeGreaterThan(box.y + box.h * 0.1);
      expect(y).toBeLessThan(box.y + box.h * 0.9);
    }
    expect(view.z).toBeGreaterThanOrEqual(12);
    expect(view.z).toBeLessThanOrEqual(15);
    expect(view.scale).toBeGreaterThanOrEqual(1);
    expect(view.scale).toBeLessThanOrEqual(2);
  });

  it('lists tiles that fully cover the box and no more than needed', () => {
    const view = fitMercatorView(akSai, box);
    const placed = view.tiles.map((t) => view.tilePlacement(t));
    const minX = Math.min(...placed.map((p) => p[0]));
    const minY = Math.min(...placed.map((p) => p[1]));
    const maxX = Math.max(...placed.map((p) => p[0] + p[2]));
    const maxY = Math.max(...placed.map((p) => p[1] + p[2]));
    expect(minX).toBeLessThanOrEqual(box.x);
    expect(minY).toBeLessThanOrEqual(box.y);
    expect(maxX).toBeGreaterThanOrEqual(box.x + box.w);
    expect(maxY).toBeGreaterThanOrEqual(box.y + box.h);
    expect(view.tiles.length).toBeLessThanOrEqual(30);
  });

  it('zooms out for a long multi-day route', () => {
    const long: [number, number][] = [
      [78.39, 42.49],
      [78.6, 42.35],
      [78.75, 42.53]
    ];
    expect(fitMercatorView(long, box).z).toBeLessThan(fitMercatorView(akSai, box).z);
  });
});
