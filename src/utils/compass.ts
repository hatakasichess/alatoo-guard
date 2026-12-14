/**
 * Compass helpers for "back to start": heading from DeviceOrientation events and the angle to
 * turn an arrow so it points at a target.
 */

/** Device heading in degrees clockwise from north, or null when the event has no absolute heading. */
export function headingFromOrientation(e: {
  absolute?: boolean;
  alpha: number | null;
  webkitCompassHeading?: number;
}): number | null {
  // iOS Safari: compass heading already clockwise from magnetic north
  if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
    return ((e.webkitCompassHeading % 360) + 360) % 360;
  }
  // Android Chrome / WebView: deviceorientationabsolute, alpha counter-clockwise from north
  if (e.absolute && typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
    return (((360 - e.alpha) % 360) + 360) % 360;
  }
  return null;
}

/** Arrow rotation for a target bearing: relative to where the phone points, or north-up without a compass. */
export function arrowRotation(bearingDeg: number, headingDeg: number | null): number {
  const r = headingDeg === null ? bearingDeg : bearingDeg - headingDeg;
  return ((r % 360) + 360) % 360;
}
