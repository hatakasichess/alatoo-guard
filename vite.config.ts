/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodePolyline } from './src/utils/polylineCodec';
import { MOUNTAIN_ROUTES } from './src/data/routes';
import {
  hubPagePath,
  PAGE_LANGS,
  publicRoutes,
  renderRobots,
  renderRoutePage,
  renderRoutesHub,
  renderSitemap,
  routePagePath
} from './src/seo/routePages';
import { buildHomeOgSvg, buildOgSvg, OG_HOME_PATH, ogImagePath } from './src/seo/ogImage';

const POLYLINE_CODEC = fileURLToPath(new URL('./src/utils/polylineCodec.ts', import.meta.url));
const ATLAS_ROUTES_JSON = fileURLToPath(new URL('./src/data/atlasRoutes.json', import.meta.url));
const ATLAS_TRACKS_ID = 'virtual:atlas-tracks';
const ATLAS_ROUTES_ID = 'virtual:atlas-routes';

/**
 * atlasRoutes.json stays plain JSON for the data scripts. In the app bundle its track coordinates
 * ship as encoded-polyline strings (about 4x less to download). In a production build the atlas
 * leaves the first load altogether: the routes, without their tracks, go to `virtual:atlas-routes`
 * and the tracks to `virtual:atlas-tracks`, which the app loads one after the other right after
 * the first screen (see loadAtlasRoutes and loadRouteTracks). The SOS screen and the flagship
 * routes do not need them. The route list keeps each track's point count and ends meanwhile.
 * In dev and tests the atlas stays inline and both virtual modules are empty.
 */
function compactAtlasTracks(): Plugin {
  let lazyTracks = false;
  const readRoutes = () => JSON.parse(readFileSync(ATLAS_ROUTES_JSON, 'utf-8')) as { id: string; polyline?: [number, number][] }[];
  return {
    name: 'alatoo-compact-atlas-tracks',
    enforce: 'post',
    configResolved(config) {
      lazyTracks = config.command === 'build';
    },
    resolveId(id) {
      return id === ATLAS_TRACKS_ID || id === ATLAS_ROUTES_ID ? `\0${id}` : null;
    },
    load(id) {
      if (id !== `\0${ATLAS_TRACKS_ID}` && id !== `\0${ATLAS_ROUTES_ID}`) return null;
      if (!lazyTracks) return 'export default null;';
      const routes = readRoutes();
      if (id === `\0${ATLAS_ROUTES_ID}`) {
        const light = routes.map((r) => {
          const line = r.polyline ?? [];
          return {
            ...r,
            polyline: [],
            trackPointCount: line.length,
            trackEnds: line.length > 0 ? [line[0], line[line.length - 1]] : undefined
          };
        });
        return `export default JSON.parse(${JSON.stringify(JSON.stringify(light))});`;
      }
      const tracks = Object.fromEntries(routes.map((r) => [r.id, encodePolyline(r.polyline ?? [])]));
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(tracks))});`;
    },
    transform(_code, id) {
      if (!/[\\/]src[\\/]data[\\/]atlasRoutes\.json$/.test(id)) return null;
      // Production build: the atlas comes from virtual:atlas-routes after the first screen.
      if (lazyTracks) return { code: 'export default [];', map: null };
      const routes = readRoutes();
      const compact = routes.map((r) => ({ ...r, polyline: encodePolyline(r.polyline ?? []) }));
      return {
        code: [
          `import { decodePolyline } from ${JSON.stringify(POLYLINE_CODEC.replace(/\\/g, '/'))};`,
          `const routes = JSON.parse(${JSON.stringify(JSON.stringify(compact))});`,
          'for (const r of routes) r.polyline = decodePolyline(r.polyline);',
          'export default routes;'
        ].join('\n'),
        map: null
      };
    }
  };
}

const OG_FONTS = ['NotoSans-Regular.ttf', 'NotoSans-Bold.ttf'].map((f) =>
  fileURLToPath(new URL(`./scripts/og-fonts/${f}`, import.meta.url))
);
const OG_CACHE = fileURLToPath(new URL('./node_modules/.cache/og-images/', import.meta.url));

/** Rasterises a link-preview SVG to PNG; unchanged images come from a local cache. */
async function renderOgPng(svg: string): Promise<Buffer> {
  const hash = createHash('sha1').update(svg).digest('hex');
  const cached = `${OG_CACHE}${hash}.png`;
  if (existsSync(cached)) return readFileSync(cached);
  const { Resvg } = await import('@resvg/resvg-js');
  const png = new Resvg(svg, {
    font: { fontFiles: OG_FONTS, loadSystemFonts: false, defaultFontFamily: 'Noto Sans' }
  })
    .render()
    .asPng();
  mkdirSync(OG_CACHE, { recursive: true });
  writeFileSync(cached, png);
  return png;
}

/**
 * Emits crawlable /route/<id>/ pages in Russian and Kyrgyz (/ky/route/<id>/), the /routes/
 * hubs, a link-preview image per route and language (/og/...), sitemap.xml and robots.txt.
 */
function seoRoutePages(): Plugin {
  return {
    name: 'alatoo-seo-route-pages',
    // Web build only: the Android app (vite build --mode app) needs neither the pages nor ~40 MB of images.
    apply: (_config, env) => env.command === 'build' && env.mode !== 'app',
    async generateBundle() {
      const routes = publicRoutes(MOUNTAIN_ROUTES);
      const emit = (fileName: string, source: string | Uint8Array) =>
        this.emitFile({ type: 'asset', fileName, source });
      for (const lang of PAGE_LANGS) {
        for (const route of routes) {
          emit(`${routePagePath(route.id, lang)}index.html`, renderRoutePage(route, lang, routes));
          emit(ogImagePath(route.id, lang), await renderOgPng(buildOgSvg(route, lang)));
        }
        emit(`${hubPagePath(lang)}index.html`, renderRoutesHub(routes, lang));
      }
      emit(OG_HOME_PATH, await renderOgPng(buildHomeOgSvg(routes)));
      emit('sitemap.xml', renderSitemap(routes, new Date().toISOString().slice(0, 10)));
      emit('robots.txt', renderRobots());
    }
  };
}

/** Short commit id (Cloudflare Pages / GitHub Actions) or the build date, shown in error reports. */
const APP_VERSION =
  (process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 7) ||
  new Date().toISOString().slice(0, 10);

const DEFAULT_API_ORIGIN = 'https://alatoo-guard-api.hatakasichess.workers.dev';

/**
 * public/_headers with the API's origin in the Content-Security-Policy taken from
 * VITE_API_BASE_URL (the same variable src/services/cloudSync.ts reads), so a build against
 * another API is not blocked by its own policy.
 */
function headersFile(): string {
  const text = readFileSync(fileURLToPath(new URL('./public/_headers', import.meta.url)), 'utf-8');
  const configured = process.env.VITE_API_BASE_URL?.trim();
  const origin = configured ? new URL(configured).origin : DEFAULT_API_ORIGIN;
  return text.split(DEFAULT_API_ORIGIN).join(origin);
}

/** Writes headersFile() over the copy of public/_headers in the build. */
function apiOriginInHeaders(): Plugin {
  let outDir = 'dist';
  return {
    name: 'alatoo-api-origin-in-headers',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const file = fileURLToPath(new URL(`./${outDir}/_headers`, import.meta.url));
      if (existsSync(file)) writeFileSync(file, headersFile());
    }
  };
}

/**
 * The site-wide headers from public/_headers (the "/*" block), so `vite preview`, which the browser
 * tests use, serves the page with the same Content-Security-Policy as Cloudflare Pages. HSTS is left
 * out: on localhost it would pin the test browser to https.
 */
function previewHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  let inAll = false;
  for (const line of headersFile().split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      inAll = line.trim() === '/*';
      continue;
    }
    const m = inAll ? line.trim().match(/^([A-Za-z-]+):\s*(.+)$/) : null;
    if (m && m[1] !== 'Strict-Transport-Security') headers[m[1]] = m[2];
  }
  return headers;
}

export default defineConfig({
  preview: { headers: previewHeaders() },
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    // Android build number (CI run number), set only when the APK workflow builds the app
    __APP_BUILD__: JSON.stringify(Number(process.env.VITE_APP_BUILD) || 0)
  },
  // Unit tests only; the browser tests in e2e/ run with Playwright
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'cloudflare/**/*.test.{ts,tsx}']
  },
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        manualChunks: {
          maplibre: ['maplibre-gl'],
          vendor: ['react', 'react-dom', 'dexie', 'lucide-react'],
          'trail-geometries': ['./src/data/trailGeometries.json']
        }
      }
    }
  },
  plugins: [
    react(),
    compactAtlasTracks(),
    apiOriginInHeaders(),
    tailwindcss(),
    seoRoutePages(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'favicon-32x32.png', 'apple-touch-icon.png', 'privacy.html'],
      manifest: {
        name: 'AlaToo Guard',
        short_name: 'AlaTooGuard',
        lang: 'ru',
        description: 'Offline-first mountain safety navigator, Dead Man’s Switch timer, and SOS beacon for Kyrgyzstan',
        theme_color: '#080B0F',
        background_color: '#080B0F',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}'],
        // SEO pages are for search engines and first visits, not for the offline app shell.
        globIgnores: ['**/bot-avatar.png', 'route/**', 'routes/**', 'ky/**', 'en/**', 'og/**'],
        // Let the static route pages load as themselves instead of the cached app shell.
        navigateFallbackDenylist: [/^\/routes?\//, /^\/ky\//, /^\/en\//, /^\/og\//, /^\/privacy/, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        // Weather uses timestamped Dexie fallback. A cached HTTP response would reset its age.
        runtimeCaching: [
          // Explicit packs write to Cache Storage themselves. Keep bulk requests
          // out of Workbox's bounded runtime LRU so large areas don't evict themselves.
          {
            urlPattern: ({ request, url }) => request.cache === 'no-store' &&
              ['tiles.openfreemap.org', 'tile.opentopomap.org'].includes(url.hostname),
            handler: 'NetworkOnly'
          },
          {
            urlPattern: /^https:\/\/([a-c]\.)?tile\.opentopomap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mountain-map-tiles-v2',
              expiration: {
                maxEntries: 4000,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/([a-c]\.)?tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mountain-map-tiles-v2',
              expiration: {
                maxEntries: 4000,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/gps-tile\.openstreetmap\.org\/lines\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mountain-map-tiles-v2',
              expiration: {
                maxEntries: 4000,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/planet$/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'mountain-vector-meta-v1',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 7
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/(planet\/|fonts\/|natural_earth\/|sprites\/).*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'mountain-vector-tiles-v1',
              expiration: {
                maxEntries: 3500,
                maxAgeSeconds: 60 * 60 * 24 * 30
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          }
        ]
      }
    })
  ]
});
