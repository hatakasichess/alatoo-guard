import { describe, expect, it } from 'vitest';
import { buildGpx } from './routeChecks.js';
import { parseGpx } from '../src/utils/guideTrackImport';

describe('buildGpx', () => {
  it('writes a GPX that scripts/apply-guide-track.mjs reads back, metadata included', () => {
    const track: Array<[number, number, number | null]> = [
      [74.48, 42.56, 2100],
      [74.49, 42.57, null],
      [74.5, 42.58, 2300]
    ];
    const xml = buildGpx('Ала-Арча — Бакыт, 2026-12-10', track, {
      id: 'c1',
      route: 'ala-archa-aksai',
      guide: 'Бакыт "Бака"\nАсанов',
      org: 'Альпклуб <Тянь-Шань> & Co',
      walkedOn: '2026-12-10',
      verdict: 'differs'
    });
    expect(parseGpx(xml)).toEqual({
      points: track,
      meta: {
        id: 'c1',
        route: 'ala-archa-aksai',
        guide: 'Бакыт "Бака" Асанов',
        org: 'Альпклуб <Тянь-Шань> & Co',
        walkedOn: '2026-12-10',
        verdict: 'differs'
      }
    });
  });

  it('leaves out empty fields and works without metadata', () => {
    expect(parseGpx(buildGpx('x', [[74.5, 42.5, null]], { route: 'r', org: '' })).meta).toEqual({ route: 'r' });
    const plain = buildGpx('x', [[74.5, 42.5, null]]);
    expect(plain).not.toContain('<metadata>');
    expect(parseGpx(plain)).toEqual({ points: [[74.5, 42.5, null]], meta: {} });
  });
});
