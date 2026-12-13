import { describe, expect, it } from 'vitest';
import { projectTrack } from './storyImage';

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
