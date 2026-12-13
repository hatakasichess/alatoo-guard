import { describe, expect, it } from 'vitest';
import { computeTurnBackTime, formatTimeHM } from './weather';

describe('turn-back deadline', () => {
  // 13 Dec 2026, 15:57 in Bishkek (UTC+6) = 09:57 UTC
  const now = Date.parse('2026-12-13T09:57:00Z');

  it('computes the deadline in Bishkek time regardless of the device time zone', () => {
    // 4.5 h hike -> descent buffer 2.025 h -> 17:28 - 2:01:30 = 15:26:30 Bishkek
    const res = computeTurnBackTime('2026-12-13T17:28', 4.5, now);
    expect(res).not.toBeNull();
    expect(res?.turnBackHM).toBe('15:26');
    expect(res?.isPastDeadline).toBe(true);
  });

  it('is not past the deadline earlier in the Bishkek day', () => {
    const morning = Date.parse('2026-12-13T04:00:00Z'); // 10:00 Bishkek
    expect(computeTurnBackTime('2026-12-13T17:28', 4.5, morning)?.isPastDeadline).toBe(false);
  });

  it('applies a cached sunset time to today rather than the day it was fetched', () => {
    const res = computeTurnBackTime('2026-12-10T17:27', 2, now);
    // 17:27 - 1.5 h minimum buffer = 15:57 today, i.e. exactly now -> not yet past
    expect(res?.turnBackHM).toBe('15:57');
    expect(res?.isPastDeadline).toBe(false);
  });

  it('returns null instead of a made-up 18:00 sunset when the forecast has none', () => {
    expect(computeTurnBackTime('', 3, now)).toBeNull();
    expect(formatTimeHM('')).toBe('—');
  });
});
