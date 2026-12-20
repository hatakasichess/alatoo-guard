import { buildOgSvg, wrapByWidth } from './ogImage';
import { describe, expect, it } from 'vitest';
import { MOUNTAIN_ROUTES } from '../data/routes';
import {
  escapeHtml,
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
  it('wraps long names and escapes text', () => {
    expect(wrapByWidth('Каракольское ущелье — Ала-Куль — Алтын-Арашан — с. Ак-Суу', 46, 560, 3).length).toBeLessThanOrEqual(3);
    expect(wrapByWidth('Short', 54, 560, 3)).toEqual(['Short']);
    const route = MOUNTAIN_ROUTES.find((r) => r.id === 'ala-archa-aksai')!;
    const svg = buildOgSvg({ ...route, name: { ...route.name, ru: 'A & <B>' } }, 'ru');
    expect(svg).toContain('A &amp; &lt;B&gt;');
    expect(svg).toMatch(/^<svg [^>]*width="1200" height="630"/);
  });
});
