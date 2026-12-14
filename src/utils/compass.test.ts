import { describe, expect, it } from 'vitest';
import { arrowRotation, headingFromOrientation } from './compass';

describe('compass', () => {
  it('reads iOS and Android headings', () => {
    expect(headingFromOrientation({ alpha: 10, webkitCompassHeading: 270 })).toBe(270);
    expect(headingFromOrientation({ absolute: true, alpha: 90 })).toBe(270); // phone facing west
    expect(headingFromOrientation({ absolute: true, alpha: 0 })).toBe(0);
    expect(headingFromOrientation({ absolute: false, alpha: 90 })).toBeNull(); // relative only
    expect(headingFromOrientation({ alpha: null })).toBeNull();
  });

  it('turns the arrow relative to the phone, or north-up without a compass', () => {
    expect(arrowRotation(200, null)).toBe(200);
    expect(arrowRotation(200, 200)).toBe(0); // straight ahead
    expect(arrowRotation(10, 350)).toBe(20);
    expect(arrowRotation(350, 10)).toBe(340);
  });
});
