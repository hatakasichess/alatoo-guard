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
    expect(html).toContain('href="/#/route/ala-archa-aksai"');
    const desc = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? '';
    expect(desc.length).toBeGreaterThan(50);
    expect(desc.length).toBeLessThanOrEqual(170);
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
    expect(sitemap.match(/<url>/g)?.length).toBe(routes.length + 3);
  });
});
