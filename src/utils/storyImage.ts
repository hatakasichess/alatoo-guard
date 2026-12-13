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
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(80, afterTitle, pillW, 64, 32);
  else ctx.rect(80, afterTitle, pillW, 64); // Safari < 16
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
  const boxTop = afterTitle + 120;

  // Track
  const box = { x: 110, y: boxTop, w: W - 220, h: Math.max(300, profTop - 70 - boxTop) };
  const pts = projectTrack(route.polyline, box);
  if (pts.length > 1) {
    const trace = () => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    };
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.25)';
    ctx.lineWidth = 34;
    trace();
    ctx.stroke();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 12;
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

/** Opens the native share sheet with the image (Instagram, Telegram…) or downloads it. */
export async function shareRouteStory(blob: Blob, fileName: string, title: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (typeof nav.share === 'function' && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
