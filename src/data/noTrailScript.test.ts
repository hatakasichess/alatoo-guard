import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS script without types
import { findNoTrail } from '../../scripts/mark-no-trail.mjs';

type Line = Array<[number, number]>;
const find = findNoTrail as (line: Line, ways: Line[]) => Array<[number, number]>;

// 0.01° of latitude is 1.1 km, 0.001° is 111 m.
const WAY: Line = [
  [75, 42],
  [75, 42.03]
];

describe('scripts/mark-no-trail.mjs', () => {
  it('leaves a line along a trail alone, also when it is simplified', () => {
    expect(find([[75, 42], [75.0015, 42.015], [75, 42.03]], [WAY])).toEqual([]);
  });

  it('marks the straight end that leaves the trail', () => {
    expect(find([[75, 42], [75, 42.01], [75, 42.03], [75.02, 42.04]], [WAY])).toEqual([[2, 3]]);
  });

  it('marks a spur in the middle once', () => {
    expect(find([[75, 42], [75, 42.01], [75.02, 42.01], [75, 42.01], [75, 42.03]], [WAY])).toEqual([[1, 3]]);
  });

  it('marks the whole line when the map has nothing there', () => {
    expect(find([[75, 42], [75, 42.01]], [])).toEqual([[0, 1]]);
  });
});
