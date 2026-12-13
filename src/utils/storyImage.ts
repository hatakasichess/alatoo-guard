import type { Language } from './geo';

export interface StoryRoute {
  id: string;
  name: Record<Language, string>;
  region: Record<Language, string>;
  difficulty: 'easy' | 'moderate' | 'hard';
  distanceKm: number;
  estimatedHours: number;
  minElevationM: number;
  maxElevationM: number;
  polyline: [number, number][];
  elevationProfile?: number[];
}

export interface StoryLabels {
  difficulty: Record<'easy' | 'moderate' | 'hard', string>;
  distance: string;
  elevation: string;
  duration: string;
}

const W = 1080;
const H = 1920;
const SITE = 'alatoo-guard.pages.dev';

const DIFF_COLOR = { easy: '#34d399', moderate: '#f59e0b', hard: '#f43f5e' } as const;

/** Projects lon/lat into a box, keeping the track's real proportions. */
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

const TILE = 256;
const TOPO_URL = (z: number, x: number, y: number) => `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
const MIN_Z = 8;
const MAX_Z = 15; // OpenTopoMap native max that offline packs also cache (12-15)

function worldPx(lon: number, lat: number, z: number): [number, number] {
  const n = TILE * 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n];
}

export interface TileId {
  z: number;
  /** Tile column for the URL (wrapped into 0..2^z-1). */
  x: number;
  y: number;
  /** Unwrapped column, used to place the tile on the canvas. */
  col: number;
}

export interface MercatorView {
  z: number;
  /** Tile magnification (1-2): picks the zoom below the fit so map labels stay readable. */
  scale: number;
  tiles: TileId[];
  toCanvas: (lon: number, lat: number) => [number, number];
  tilePlacement: (t: TileId) => [x: number, y: number, size: number];
}

/** Fits a track into a canvas box in Web Mercator and lists the topo tiles that cover the box. */
export function fitMercatorView(
  line: [number, number][],
  box: { x: number; y: number; w: number; h: number },
  padding = 0.16
): MercatorView {
  const at0 = line.map(([lon, lat]) => worldPx(lon, lat, 0));
  const xs = at0.map((p) => p[0]);
  const ys = at0.map((p) => p[1]);
  const spanX = Math.max(Math.max(...xs) - Math.min(...xs), 1e-9);
  const spanY = Math.max(Math.max(...ys) - Math.min(...ys), 1e-9);
  const usableW = box.w * (1 - 2 * padding);
  const usableH = box.h * (1 - 2 * padding);
  const fitZoom = Math.log2(Math.min(usableW / spanX, usableH / spanY));
  const z = Math.max(MIN_Z, Math.min(MAX_Z, Math.floor(fitZoom)));
  const scale = Math.max(1, Math.min(2, 2 ** (fitZoom - z)));
  const k = 2 ** z * scale;

  const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * k;
  const cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * k;
  const offX = box.x + box.w / 2 - cx;
  const offY = box.y + box.h / 2 - cy;

  const tileSize = TILE * scale;
  const n = 2 ** z;
  const x0 = Math.floor((box.x - offX) / tileSize);
  const x1 = Math.floor((box.x + box.w - offX) / tileSize);
  const y0 = Math.max(0, Math.floor((box.y - offY) / tileSize));
  const y1 = Math.min(n - 1, Math.floor((box.y + box.h - offY) / tileSize));
  const tiles: TileId[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) tiles.push({ z, x: ((tx % n) + n) % n, y: ty, col: tx });
  }

  return {
    z,
    scale,
    tiles,
    toCanvas: (lon, lat) => {
      const [wx, wy] = worldPx(lon, lat, 0);
      return [offX + wx * k, offY + wy * k];
    },
    tilePlacement: (t) => [offX + t.col * tileSize, offY + t.y * tileSize, tileSize]
  };
}

interface LoadedTile {
  tile: TileId;
  image: CanvasImageSource;
}

async function loadTile(tile: TileId, timeoutMs: number): Promise<LoadedTile | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // fetch goes through the service worker, so tiles from an offline pack work without network
    const res = await fetch(TOPO_URL(tile.z, tile.x, tile.y), { mode: 'cors', signal: controller.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    const image = await createImageBitmap(blob);
    return { tile, image };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadTiles(tiles: TileId[], timeoutMs = 4000): Promise<LoadedTile[]> {
  if (tiles.length === 0 || tiles.length > 64 || typeof createImageBitmap !== 'function') return [];
  const loaded = await Promise.all(tiles.map((t) => loadTile(t, timeoutMs)));
  return loaded.filter((t): t is LoadedTile => t !== null);
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h); // Safari < 16
}

function drawTrack(ctx: CanvasRenderingContext2D, pts: [number, number][], onMap: boolean) {
  if (pts.length < 2) return;
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = onMap ? 'rgba(15, 23, 42, 0.7)' : 'rgba(249, 115, 22, 0.25)';
  ctx.lineWidth = onMap ? 22 : 34;
  trace();
  ctx.stroke();
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = onMap ? 11 : 12;
  trace();
  ctx.stroke();

  const dot = ([x, y]: [number, number], color: string) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(pts[0], '#22c55e');
  dot(pts[pts.length - 1], '#ef4444');
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].replace(/\s*\S*$/, '')}…`;
    return kept;
  }
  return lines;
}

/** Draws a 1080×1920 Instagram-story image of the route and returns it as a PNG blob. */
export async function renderRouteStory(route: StoryRoute, lang: Language, labels: StoryLabels): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const font = (weight: number, size: number) =>
    `${weight} ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1220');
  bg.addColorStop(0.55, '#080b0f');
  bg.addColorStop(1, '#05070a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Brand
  ctx.fillStyle = '#38bdf8';
  ctx.font = font(700, 40);
  ctx.fillText('AlaToo Guard', 80, 140);
  ctx.fillStyle = '#94a3b8';
  ctx.font = font(500, 34);
  ctx.fillText(route.region[lang], 80, 200);

  // Title
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 76);
  const titleLines = wrapLines(ctx, route.name[lang], W - 160, 3);
  titleLines.forEach((line, i) => ctx.fillText(line, 80, 300 + i * 90));
  const afterTitle = 300 + (titleLines.length - 1) * 90 + 60;

  // Difficulty pill
  ctx.font = font(700, 34);
  const diffText = labels.difficulty[route.difficulty];
  const pillW = ctx.measureText(diffText).width + 76;
  ctx.fillStyle = `${DIFF_COLOR[route.difficulty]}26`;
  roundedRectPath(ctx, 80, afterTitle, pillW, 64, 32);
  ctx.fill();
  ctx.fillStyle = DIFF_COLOR[route.difficulty];
  ctx.beginPath();
  ctx.arc(112, afterTitle + 32, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText(diffText, 134, afterTitle + 44);

  // Layout is anchored to the bottom so long (3-line) titles only shrink the track area.
  const footerLineY = H - 210;
  const statTop = footerLineY - 150;
  const profH = 150;
  const profTop = statTop - 90 - profH;
  const boxTop = afterTitle + 110;

  // Track on a topographic map (falls back to the bare track when tiles cannot load)
  const mapBox = { x: 60, y: boxTop, w: W - 120, h: Math.max(320, profTop - 60 - boxTop) };
  const view = route.polyline.length > 1 ? fitMercatorView(route.polyline, mapBox) : null;
  const tiles = view ? await loadTiles(view.tiles) : [];
  const hasMap = view !== null && tiles.length >= Math.ceil(view.tiles.length * 0.7);

  let pts: [number, number][];
  if (hasMap && view) {
    ctx.save();
    roundedRectPath(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, 36);
    ctx.clip();
    ctx.fillStyle = '#d8dccf';
    ctx.fillRect(mapBox.x, mapBox.y, mapBox.w, mapBox.h);
    for (const t of tiles) {
      const [x, y, size] = view.tilePlacement(t.tile);
      ctx.drawImage(t.image, x, y, size, size);
    }
    pts = route.polyline.map(([lon, lat]) => view.toCanvas(lon, lat));
    drawTrack(ctx, pts, true);
    // Attribution required by OpenTopoMap (CC-BY-SA) and OpenStreetMap
    ctx.font = font(500, 22);
    const credit = '© OpenStreetMap, SRTM · OpenTopoMap (CC-BY-SA)';
    const cw = ctx.measureText(credit).width + 28;
    ctx.fillStyle = 'rgba(8, 11, 15, 0.72)';
    ctx.fillRect(mapBox.x + mapBox.w - cw, mapBox.y + mapBox.h - 40, cw, 40);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(credit, mapBox.x + mapBox.w - cw + 14, mapBox.y + mapBox.h - 12);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 3;
    roundedRectPath(ctx, mapBox.x, mapBox.y, mapBox.w, mapBox.h, 36);
    ctx.stroke();
  } else {
    pts = projectTrack(route.polyline, { x: 110, y: mapBox.y + 20, w: W - 220, h: mapBox.h - 40 });
    drawTrack(ctx, pts, false);
  }

  // Elevation profile
  const prof = route.elevationProfile ?? [];
  if (prof.length > 1) {
    const lo = Math.min(...prof);
    const hi = Math.max(...prof);
    const span = Math.max(hi - lo, 1);
    const px = (i: number) => 80 + (i / (prof.length - 1)) * (W - 160);
    const py = (v: number) => profTop + profH - ((v - lo) / span) * profH;
    const fill = ctx.createLinearGradient(0, profTop, 0, profTop + profH);
    fill.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
    fill.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.beginPath();
    ctx.moveTo(px(0), profTop + profH);
    prof.forEach((v, i) => ctx.lineTo(px(i), py(v)));
    ctx.lineTo(px(prof.length - 1), profTop + profH);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.beginPath();
    prof.forEach((v, i) => (i === 0 ? ctx.moveTo(px(i), py(v)) : ctx.lineTo(px(i), py(v))));
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 6;
    ctx.stroke();
  }

  // Stats
  const m = lang === 'en' ? 'm' : 'м';
  const km = lang === 'en' ? 'km' : 'км';
  const h = lang === 'en' ? 'h' : lang === 'ky' ? 'саат' : 'ч';
  const stats: [string, string][] = [
    [labels.distance, `${route.distanceKm} ${km}`],
    [labels.elevation, `${Math.round(route.maxElevationM)} ${m}`],
    [labels.duration, `~${Math.round(route.estimatedHours * 10) / 10} ${h}`]
  ];
  const colW = (W - 160) / 3;
  stats.forEach(([label, value], i) => {
    const x = 80 + i * colW;
    ctx.fillStyle = '#94a3b8';
    ctx.font = font(500, 32);
    ctx.fillText(label, x, statTop);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 56);
    ctx.fillText(value, x, statTop + 72);
  });

  // Footer
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.fillRect(80, footerLineY, W - 160, 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = font(700, 40);
  ctx.fillText(SITE, 80, H - 130);
  ctx.fillStyle = '#94a3b8';
  ctx.font = font(500, 32);
  ctx.fillText('Instagram @alatooguard · Telegram @alatooguard', 80, H - 80);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
  );
}

/** The story image as a file, ready for the share sheet. */
export function storyFile(blob: Blob, fileName: string): File {
  return new File([blob], fileName, { type: 'image/png' });
}

/** True when this browser can hand image files to the native share sheet (Instagram, Telegram…). */
export function canShareFiles(file: File): boolean {
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  return typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
}

/**
 * Opens the native share sheet with the image. Call it straight from a button tap: browsers
 * only allow sharing during a fresh user gesture. Resolves false if sharing failed.
 */
export async function shareStoryImage(file: File, title: string): Promise<boolean> {
  try {
    await navigator.share({ files: [file], title });
    return true;
  } catch (err) {
    return err instanceof Error && err.name === 'AbortError'; // user closed the sheet: not an error
  }
}

/** Saves the image through a temporary download link. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
