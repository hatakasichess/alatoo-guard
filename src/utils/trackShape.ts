import { splitByTrail, type NoTrailRanges } from './noTrail';

/** Projects [lon, lat] points into a box (equirectangular, aspect preserved, centred). */
export function projectTrack(
  line: [number, number][],
  box: { x: number; y: number; w: number; h: number }
): [number, number][] {
  if (line.length === 0) return [];
  const midLat = line.reduce((s, p) => s + p[1], 0) / line.length;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = line.map((p) => p[0] * kx);
  const ys = line.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min(box.w / spanX, box.h / spanY);
  const offX = box.x + (box.w - spanX * scale) / 2;
  const offY = box.y + (box.h - spanY * scale) / 2;
  return line.map((_, i) => [offX + (xs[i] - minX) * scale, offY + (maxY - ys[i]) * scale]);
}

const pathOf = (lines: [number, number][][]) =>
  lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')).join('');

/** SVG paths for points already in drawing units: the trail, and the stretches without one (drawn dashed). */
export function trackPaths(points: [number, number][], noTrail?: NoTrailRanges): { trail: string; gaps: string } {
  const parts = splitByTrail(points, noTrail);
  return { trail: pathOf(parts.trail), gaps: pathOf(parts.noTrail) };
}
