// Draws a guide's GPS track over map tiles as a PNG, so the moderator sees in Telegram where the
// line goes before opening the GPX. No dependencies: PNG is decoded and encoded here, deflate
// comes from the platform's DecompressionStream; the output is not compressed, to save CPU. Runs in the worker and in Node 22+.
// A few tiles per submission, cached at the edge, with a User-Agent, as the tile policies ask.

const TILE = 256;
export const IMAGE_SIZE = 2 * TILE;
const MAX_ZOOM = 16;
/** Pixels kept free between the track and the picture's edge. */
const MARGIN = 28;
export const TILE_SOURCES = [
  { url: (z, x, y) => `https://tile.opentopomap.org/${z}/${x}/${y}.png`, credit: 'OpenTopoMap (CC-BY-SA), © OpenStreetMap' },
  { url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, credit: '© OpenStreetMap' }
];

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

// CRC-32, eight bytes at a time.
const CRC = (() => {
  const t = new Uint32Array(8 * 256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  for (let n = 0; n < 256; n++) for (let k = 1; k < 8; k++) t[k * 256 + n] = (t[(k - 1) * 256 + n] >>> 8) ^ t[t[(k - 1) * 256 + n] & 255];
  return t;
})();

export function crc32(bytes, start = 0, end = bytes.length) {
  let c = ~0;
  let i = start;
  for (; i + 8 <= end; i += 8) {
    c ^= bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24);
    c =
      CRC[1792 + (c & 255)] ^
      CRC[1536 + ((c >>> 8) & 255)] ^
      CRC[1280 + ((c >>> 16) & 255)] ^
      CRC[1024 + (c >>> 24)] ^
      CRC[768 + bytes[i + 4]] ^
      CRC[512 + bytes[i + 5]] ^
      CRC[256 + bytes[i + 6]] ^
      CRC[bytes[i + 7]];
  }
  for (; i < end; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/**
 * Decodes an 8-bit, non-interlaced PNG (what tile servers send) to RGB. With maxRows, stops after
 * that many rows: the rest is outside the picture.
 */
export async function decodePng(bytes, maxRows = Infinity, into = null) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  let palette = null;
  const idat = [];
  while (pos < bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      colorType = data[9];
      if (data[8] !== 8 || data[12] !== 0 || !(colorType in CHANNELS)) throw new Error('unsupported PNG');
    } else if (type === 'PLTE') palette = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (colorType === 3 && !palette) throw new Error('PNG without a palette');
  const raw = await pipe(idat.length === 1 ? idat[0] : new Uint8Array(await new Blob(idat).arrayBuffer()), new DecompressionStream('deflate'));
  const bpp = CHANNELS[colorType];
  const stride = width * bpp;
  const rows = Math.min(height, maxRows);
  const px = new Uint8Array(rows * stride);
  for (let y = 0; y < rows; y++) {
    const filter = raw[y * (stride + 1)];
    const s = y * (stride + 1) + 1;
    const r = y * stride;
    const u = r - stride;
    if (filter === 0 || (filter === 2 && y === 0)) {
      px.set(raw.subarray(s, s + stride), r);
    } else if (filter === 1) {
      for (let i = 0; i < bpp; i++) px[r + i] = raw[s + i];
      for (let i = bpp; i < stride; i++) px[r + i] = (raw[s + i] + px[r + i - bpp]) & 255;
    } else if (filter === 2) {
      for (let i = 0; i < stride; i++) px[r + i] = (raw[s + i] + px[u + i]) & 255;
    } else if (filter === 3) {
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? px[r + i - bpp] : 0;
        const b = y > 0 ? px[u + i] : 0;
        px[r + i] = (raw[s + i] + ((a + b) >> 1)) & 255;
      }
    } else {
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? px[r + i - bpp] : 0;
        const b = y > 0 ? px[u + i] : 0;
        const c = y > 0 && i >= bpp ? px[u + i - bpp] : 0;
        let pa = b - c;
        let pb = a - c;
        let pc = pa + pb;
        if (pa < 0) pa = -pa;
        if (pb < 0) pb = -pb;
        if (pc < 0) pc = -pc;
        px[r + i] = (raw[s + i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
  }
  // Into the picture at (ox, oy), clipped to it, or into a new RGB array of the tile's size.
  const dst = into ? into.rgb : new Uint8Array(width * rows * 3);
  const dw = into ? into.size : width;
  const dh = into ? into.size : rows;
  const ox = into ? into.ox : 0;
  const oy = into ? into.oy : 0;
  const x0 = Math.max(0, -ox);
  const x1 = Math.min(width, dw - ox);
  for (let y = Math.max(0, -oy); y < Math.min(rows, dh - oy); y++) {
    let j = ((y + oy) * dw + ox + x0) * 3;
    const r = y * stride;
    if (colorType === 3) {
      for (let x = x0; x < x1; x++, j += 3) {
        const k = px[r + x] * 3;
        dst[j] = palette[k];
        dst[j + 1] = palette[k + 1];
        dst[j + 2] = palette[k + 2];
      }
    } else if (colorType === 2) {
      dst.set(px.subarray(r + x0 * 3, r + x1 * 3), j);
    } else {
      for (let x = x0; x < x1; x++, j += 3) {
        const o = r + x * bpp;
        if (colorType === 6) {
          dst[j] = px[o];
          dst[j + 1] = px[o + 1];
          dst[j + 2] = px[o + 2];
        } else {
          dst[j] = dst[j + 1] = dst[j + 2] = px[o];
        }
      }
    }
  }
  return { width, height: rows, rgb: into ? null : dst };
}

/** zlib "stored" blocks: no compression, so almost no CPU. Telegram takes photos up to 10 MB. */
function zlibStored(data) {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const len = Math.min(65535, data.length - start);
    out[o] = b === blocks - 1 ? 1 : 0;
    out[o + 1] = len & 255;
    out[o + 2] = len >> 8;
    out[o + 3] = ~len & 255;
    out[o + 4] = (~len >> 8) & 255;
    out.set(data.subarray(start, start + len), o + 5);
    o += 5 + len;
  }
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; ) {
    const end = Math.min(data.length, i + 2600); // keeps b under 2^30
    for (; i < end; i++) {
      a += data[i];
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  new DataView(out.buffer).setUint32(o, ((b << 16) | a) >>> 0);
  return out;
}

/** Encodes RGB pixels as a PNG (uncompressed: CPU is what the worker is short of). */
export function encodePng(width, height, rgb) {
  const raw = new Uint8Array(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  const idat = zlibStored(raw);
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const worldX = (lon, z) => ((lon + 180) / 360) * TILE * 2 ** z;
const worldY = (lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z;
};

/**
 * The zoom and top-left world pixel of the picture: two by two tiles, aligned to the tile grid so
 * that only four tiles are fetched and decoded, at the largest zoom where the track fits with a
 * margin.
 */
export function frameTrack(track) {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of track) {
    minLon = Math.min(minLon, lon);
    maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  // One axis: the first of the two tile columns (or rows) that hold [lo, hi] with the margin.
  const pick = (lo, hi) => {
    const a = Math.floor((lo - MARGIN) / TILE);
    const b = Math.floor((hi + MARGIN) / TILE);
    if (b - a > 1) return null;
    if (b - a === 1) return a;
    // The track is inside one tile: put the second tile on the side it is closer to.
    return (lo + hi) / 2 - a * TILE < TILE / 2 ? a - 1 : a;
  };
  for (let z = MAX_ZOOM; z >= 3; z--) {
    const tx = pick(worldX(minLon, z), worldX(maxLon, z));
    const ty = pick(worldY(maxLat, z), worldY(minLat, z));
    if (tx !== null && ty !== null) return { z, left: tx * TILE, top: ty * TILE };
  }
  return { z: 3, left: Math.floor(worldX(minLon, 3) / TILE) * TILE, top: Math.floor(worldY(maxLat, 3) / TILE) * TILE };
}

function fillBackground(rgb, size) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = x % 60 === 0 || y % 60 === 0 ? 222 : 240;
      const j = (y * size + x) * 3;
      rgb[j] = rgb[j + 1] = rgb[j + 2] = v;
    }
  }
}

function disc(rgb, size, cx, cy, r, color) {
  const r2 = r * r;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(size - 1, Math.ceil(cy + r)); y++) {
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(size - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r2) continue;
      const j = (y * size + x) * 3;
      rgb[j] = color[0];
      rgb[j + 1] = color[1];
      rgb[j + 2] = color[2];
    }
  }
}

function polyline(rgb, size, pts, r, color) {
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (r * 0.6)));
    for (let s = 0; s <= steps; s++) disc(rgb, size, x0 + ((x1 - x0) * s) / steps, y0 + ((y1 - y0) * s) / steps, r, color);
  }
}

/**
 * The track ([lon, lat, ...] points) over map tiles. Returns { png, credit }; credit is null when
 * no tiles could be loaded and the line is drawn on a plain grid.
 */
export async function renderTrackImage(track, { fetchImpl = fetch } = {}) {
  const size = IMAGE_SIZE;
  const pts0 = track.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts0.length < 2) throw new Error('track too short');
  const { z, left, top } = frameTrack(pts0);
  const rgb = new Uint8Array(size * size * 3);
  let credit = null;
  for (const source of TILE_SOURCES) {
    try {
      const jobs = [];
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size - 1) / TILE); ty++) {
        for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size - 1) / TILE); tx++) {
          jobs.push(
            (async () => {
              const res = await fetchImpl(source.url(z, tx, ty), {
                headers: { 'User-Agent': 'alatoo-guard-api/1.0 (+https://alatoo-guard.pages.dev)' },
                cf: { cacheTtl: 604800, cacheEverything: true },
                signal: AbortSignal.timeout(8000)
              });
              if (!res.ok) throw new Error(`tile ${res.status}`);
              return new Uint8Array(await res.arrayBuffer());
            })()
          );
        }
      }
      const fetched = await Promise.all(jobs);
      let n = 0;
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size - 1) / TILE); ty++) {
        for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size - 1) / TILE); tx++) {
          await decodePng(fetched[n++], Infinity, { rgb, size, ox: tx * TILE - left, oy: ty * TILE - top });
        }
      }
      credit = source.credit;
      break;
    } catch {
      // try the next source, then the plain grid
    }
  }
  if (!credit) fillBackground(rgb, size);

  const pts = pts0.map(([lon, lat]) => [worldX(lon, z) - left, worldY(lat, z) - top]);
  polyline(rgb, size, pts, 4.5, [255, 255, 255]);
  polyline(rgb, size, pts, 2.5, [220, 38, 38]);
  const [sx, sy] = pts[0];
  const [ex, ey] = pts[pts.length - 1];
  disc(rgb, size, ex, ey, 8, [255, 255, 255]);
  disc(rgb, size, ex, ey, 6, [30, 41, 59]);
  disc(rgb, size, sx, sy, 8, [255, 255, 255]);
  disc(rgb, size, sx, sy, 6, [16, 185, 129]);
  return { png: encodePng(size, size, rgb), credit, zoom: z };
}

/** Sends a PNG to a Telegram chat. Never throws. */
export async function sendTelegramPhoto(botToken, chatId, png, caption) {
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', caption.slice(0, 1000));
    form.append('photo', new Blob([png], { type: 'image/png' }), 'track.png');
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, { method: 'POST', body: form });
    return Boolean((await res.json())?.ok);
  } catch {
    return false;
  }
}

/** The moderator's picture of a track: the map, then a caption with the colours and the credit. */
export async function sendTrackPicture(env, track, title) {
  try {
    const { png, credit } = await renderTrackImage(track);
    const caption = `${title}\nЗелёная точка — старт, тёмная — финиш.${credit ? `\nКарта: ${credit}` : ''}`;
    return await sendTelegramPhoto(env.TELEGRAM_BOT_TOKEN, env.ADMIN_CHAT_ID, png, caption);
  } catch {
    return false;
  }
}
