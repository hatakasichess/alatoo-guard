import { buildHomeOgSvg, buildOgSvg, wrapByWidth } from './ogImage';
import { mapView } from './routeMap';
import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from '../data/routes';
import {
  escapeHtml,
  nearbyRoutes,
  publicRoutes,
  renderRoutePage,
  renderRoutesHub,
  renderSitemap,
  routePagePath
} from './routePages';

describe('SEO route pages', () => {
  const route = MOUNTAIN_ROUTES.find((r) => r.id === 'ala-archa-aksai')!;

  it('gives each route a page with its own title, description, canonical URL and app link', () => {
    const html = renderRoutePage(route);
    expect(html).toContain(`<title>${escapeHtml(route.name.ru)} — маршрут, карта и высота | AlaToo Guard</title>`);
    expect(html).toContain('<link rel="canonical" href="https://alatoo-guard.pages.dev/route/ala-archa-aksai/">');
    expect(html).toContain('href="/?ref=page#/route/ala-archa-aksai"');
    const desc = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? '';
    expect(desc.length).toBeGreaterThan(50);
    expect(desc.length).toBeLessThanOrEqual(170);
  });

  it('renders an English page for hikers searching in English, linked to the other two', () => {
    const en = renderRoutePage(route, 'en');
    expect(en).toContain('<html lang="en">');
    expect(en).toContain(escapeHtml(route.name.en));
    expect(en).toContain('Open the route map');
    expect(en).toContain('<link rel="canonical" href="https://alatoo-guard.pages.dev/en/route/ala-archa-aksai/">');
    expect(en).toContain('href="/?lang=en&ref=page#/route/ala-archa-aksai"');
    expect(en).toContain('content="https://alatoo-guard.pages.dev/og/en/ala-archa-aksai.png"');
    expect(en).toContain('<a href="/route/ala-archa-aksai/" hreflang="ru" lang="ru">Русский</a>');
    expect(en).toContain('<a href="/ky/route/ala-archa-aksai/" hreflang="ky" lang="ky">Кыргызча</a>');
    expect(en).toContain('og:locale" content="en_US"');
  });

  it('shows the track over a map, the elevation profile and routes nearby', () => {
    const html = renderRoutePage(route, 'ru', publicRoutes(MOUNTAIN_ROUTES));
    expect(html.match(/<image href="https:\/\/tile\.opentopomap\.org\/\d+\/\d+\/\d+\.png"/g)!.length).toBeGreaterThan(5);
    expect(html).toContain('aria-label="Карта маршрута: Ала-Арча — Водопад Ак-Сай"');
    expect(html).toContain('OpenTopoMap</a> (CC-BY-SA)');
    expect(html).toContain('<h2>Профиль высоты</h2>');
    expect(html.match(/<ul class="near">.*<\/ul>/)![0].match(/<li>/g)).toHaveLength(6);
    expect(html).not.toContain('Пунктиром');
    const dashed = MOUNTAIN_ROUTES.find((r) => r.noTrail?.length)!;
    expect(renderRoutePage(dashed)).toContain('Пунктиром');
  });

  it('keeps the whole track inside the map picture', () => {
    for (const r of MOUNTAIN_ROUTES) {
      const { points, tiles } = mapView(r.polyline);
      expect(points.every(([x, y]) => x > 50 && x < 670 && y > 50 && y < 490)).toBe(true);
      expect(tiles.length).toBeLessThanOrEqual(16);
    }
  });

  it('offers other routes that start close by, not variants of the same one', () => {
    const near = nearbyRoutes(route, MOUNTAIN_ROUTES);
    expect(near).toHaveLength(6);
    expect(near.map((r) => r.corridorId)).not.toContain(route.corridorId);
    expect(new Set(near.map((r) => r.id)).size).toBe(6);
  });

  it('escapes HTML in route text', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });

  it('lists every public route in the hub and the sitemap', () => {
    const routes = publicRoutes(MOUNTAIN_ROUTES);
    const hub = renderRoutesHub(routes);
    const sitemap = renderSitemap(routes, '2026-12-13');
    for (const r of routes) {
      expect(hub).toContain(`href="/${routePagePath(r.id)}"`);
      expect(sitemap).toContain(`/${routePagePath(r.id)}</loc>`);
    }
    // home, privacy, and per language: hub + every route
    expect(sitemap.match(/<url>/g)?.length).toBe(2 + 3 * (routes.length + 1));
    expect(sitemap).toContain(`/${routePagePath(routes[0].id, 'en')}</loc>`);
    expect(sitemap).toContain(`/${routePagePath(routes[0].id, 'ky')}</loc>`);
  });

  it('renders a Kyrgyz page linked to its Russian twin, with a preview image', () => {
    const route = MOUNTAIN_ROUTES.find((r) => r.id === 'ala-archa-aksai')!;
    const ky = renderRoutePage(route, 'ky');
    expect(ky).toContain('<html lang="ky">');
    expect(ky).toContain(escapeHtml(route.name.ky));
    expect(ky).toContain(`<link rel="canonical" href="https://alatoo-guard.pages.dev/ky/route/ala-archa-aksai/">`);
    expect(ky).toContain('hreflang="ru" href="https://alatoo-guard.pages.dev/route/ala-archa-aksai/"');
    expect(ky).toContain('href="/?lang=ky&ref=page#/route/ala-archa-aksai"');
    expect(ky).toContain('content="https://alatoo-guard.pages.dev/og/ky/ala-archa-aksai.png"');
    expect(ky).toContain('summary_large_image');
    const ru = renderRoutePage(route, 'ru');
    expect(ru).toContain('content="https://alatoo-guard.pages.dev/og/ala-archa-aksai.png"');
    expect(ru).toContain('<a href="/ky/route/ala-archa-aksai/" hreflang="ky" lang="ky">Кыргызча</a>');
  });
});

describe('link preview image', () => {
  it('draws the country wider than tall on the picture of the site itself', () => {
    const starts = [...buildHomeOgSvg(MOUNTAIN_ROUTES).matchAll(/cx="([\d.]+)" cy="([\d.]+)"/g)];
    const size = (i: number) => {
      const values = starts.map((m) => Number(m[i]));
      return Math.max(...values) - Math.min(...values);
    };
    expect(starts.length).toBeGreaterThan(100);
    expect(size(1)).toBeGreaterThan(size(2) * 1.5);
  });

  it('wraps long names and escapes text', () => {
    expect(wrapByWidth('Каракольское ущелье — Ала-Куль — Алтын-Арашан — с. Ак-Суу', 46, 560, 3).length).toBeLessThanOrEqual(3);
    expect(wrapByWidth('Short', 54, 560, 3)).toEqual(['Short']);
    const route = MOUNTAIN_ROUTES.find((r) => r.id === 'ala-archa-aksai')!;
    const svg = buildOgSvg({ ...route, name: { ...route.name, ru: 'A & <B>' } }, 'ru');
    expect(svg).toContain('A &amp; &lt;B&gt;');
    expect(svg).toMatch(/^<svg [^>]*width="1200" height="630"/);
  });
});
