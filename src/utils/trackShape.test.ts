import { describe, expect, it } from 'vitest';
import { trackPaths } from './trackShape';

describe('trackPaths', () => {
  const pts: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0]];

  it('draws one line when the whole route follows a trail', () => {
    expect(trackPaths(pts)).toEqual({ trail: 'M0.0 0.0L1.0 0.0L2.0 0.0L3.0 0.0', gaps: '' });
  });

  it('keeps the stretch without a trail apart, so it can be dashed', () => {
    expect(trackPaths(pts, [[1, 2]])).toEqual({
      trail: 'M0.0 0.0L1.0 0.0M2.0 0.0L3.0 0.0',
      gaps: 'M1.0 0.0L2.0 0.0'
    });
  });

  it('draws nothing until the tracks file has loaded', () => {
    expect(trackPaths([], [[1, 2]])).toEqual({ trail: '', gaps: '' });
  });
});
