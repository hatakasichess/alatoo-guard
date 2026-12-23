/**
 * Drawings for the static route pages: the track over topographic map tiles, the elevation
 * profile and small track pictures. Plain SVG without scripts; the tiles are fetched by the
 * visitor's browser from the same server the app uses (it is in the Content-Security-Policy).
 */
import type { MountainRoute } from '../data/routes';
import { projectTrack, trackPaths } from '../utils/trackShape';

const TILE = 256;
const MAP_W = 720;
const MAP_H = 540;
const MAP_PAD = 56;
const MAX_ZOOM = 15;
const MIN_ZOOM = 7;

const world = (z: number) => TILE * 2 ** z;
const mercator = ([lon, lat]: [number, number], z: number): [number, number] => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * world(z), (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world(z)];
};

const at = (n: number) => n.toFixed(1);

/** The closest zoom at which the whole track fits, and the map tiles that cover the picture. */
export function mapView(line: [number, number][]) {
  let z = MAX_ZOOM;
  let pts = line.map((p) => mercator(p, z));
  const span = (i: 0 | 1) => {
    const v = pts.map((p) => p[i]);
    return [Math.min(...v), Math.max(...v)];
  };
  while (z > MIN_ZOOM) {
    const [x0, x1] = span(0);
    const [y0, y1] = span(1);
    if (x1 - x0 <= MAP_W - MAP_PAD * 2 && y1 - y0 <= MAP_H - MAP_PAD * 2) break;
    z -= 1;
    pts = line.map((p) => mercator(p, z));
  }
  const [x0, x1] = span(0);
  const [y0, y1] = span(1);
  const left = (x0 + x1 - MAP_W) / 2;
  const top = (y0 + y1 - MAP_H) / 2;
  const tiles: { href: string; x: number; y: number }[] = [];
  for (let ty = Math.floor(top / TILE); ty * TILE < top + MAP_H; ty++) {
    for (let tx = Math.floor(left / TILE); tx * TILE < left + MAP_W; tx++) {
      tiles.push({ href: `https://tile.opentopomap.org/${z}/${tx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    }
  }
  return { zoom: z, tiles, points: pts.map(([x, y]): [number, number] => [x - left, y - top]) };
}

/** The track over the topographic map. Without a connection to the tile server the line still shows. */
export function routeMapSvg(route: Pick<MountainRoute, 'polyline' | 'noTrail'>, label: string): string {
  if (route.polyline.length < 2) return '';
  const { tiles, points } = mapView(route.polyline);
  const { trail, gaps } = trackPaths(points, route.noTrail);
  const dot = ([x, y]: [number, number], fill: string) =>
    `<circle cx="${at(x)}" cy="${at(y)}" r="8" fill="${fill}" stroke="#fff" stroke-width="3"/>`;
  return `<svg class="map" viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="${label}">
${tiles.map((t) => `<image href="${t.href}" x="${at(t.x)}" y="${at(t.y)}" width="256.5" height="256.5"/>`).join('')}
<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${trail}" stroke="#fff" stroke-width="9"/><path d="${trail}" stroke="#e8480c" stroke-width="5"/>${
    gaps ? `<path d="${gaps}" stroke="#fff" stroke-width="8" stroke-dasharray="1 12"/><path d="${gaps}" stroke="#e8480c" stroke-width="5" stroke-dasharray="1 12"/>` : ''
  }</g>
${dot(points[points.length - 1], '#dc2626')}${dot(points[0], '#059669')}
</svg>`;
}

/** Elevation along the route. It stretches to the page width, so the numbers stay outside the drawing. */
export function profileSvg(profile: number[]): string {
  if (profile.length < 2) return '';
  const lo = Math.min(...profile);
  const span = Math.max(Math.max(...profile) - lo, 1);
  const line = profile
    .map((v, i) => `${i ? 'L' : 'M'}${at((i / (profile.length - 1)) * 1000)} ${at(96 - ((v - lo) / span) * 92)}`)
    .join('');
  return `<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${line}L1000 100L0 100Z" fill="#38bdf8" fill-opacity=".16"/><path d="${line}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

/** A small picture of the track for the list of nearby routes. */
export function thumbSvg(route: Pick<MountainRoute, 'polyline' | 'noTrail'>): string {
  if (route.polyline.length < 2) return '';
  const pts = projectTrack(route.polyline, { x: 8, y: 8, w: 48, h: 48 });
  const { trail, gaps } = trackPaths(pts, route.noTrail);
  const [x, y] = pts[0];
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"><g fill="none" stroke="#ff7a33" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="${trail}"/>${
    gaps ? `<path d="${gaps}" stroke-dasharray="1 4"/>` : ''
  }</g><circle cx="${at(x)}" cy="${at(y)}" r="3" fill="#10b981"/></svg>`;
}
