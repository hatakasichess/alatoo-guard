import { describe, expect, it } from 'vitest';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { KG_MAP_LABELS, buildKgGazetteerGeoJSON } from '../../data/kgMapLabels';
import { MOUNTAIN_ROUTES } from '../../data/routes';
import {
  OPENFREEMAP_GLYPHS_URL,
  buildGazetteerLabelExpression,
  buildMapStyle,
  buildOsmLabelExpression
} from './mapStyle';

const ALLOWED_FONTS = new Set(['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']);

describe('KG_MAP_LABELS gazetteer integrity', () => {
  it('provides non-empty ky/ru/en labels inside Kyrgyzstan bounds for all entries', () => {
    expect(KG_MAP_LABELS.length).toBeGreaterThanOrEqual(80);
    for (const item of KG_MAP_LABELS) {
      expect(item.ky.trim().length).toBeGreaterThan(0);
      expect(item.ru.trim().length).toBeGreaterThan(0);
      expect(item.en.trim().length).toBeGreaterThan(0);
      expect(item.lat).toBeGreaterThanOrEqual(39.1);
      expect(item.lat).toBeLessThanOrEqual(43.35);
      expect(item.lon).toBeGreaterThanOrEqual(69.2);
      expect(item.lon).toBeLessThanOrEqual(80.35);
    }
  });

  it('includes iconic Kyrgyzstan landmarks across all 3 languages', () => {
    const issykKul = KG_MAP_LABELS.find((l) => l.id === 'lake-issyk-kul');
    expect(issykKul).toMatchObject({
      ky: 'Ысык-Көл',
      ru: 'Озеро Иссык-Куль',
      en: 'Lake Issyk-Kul'
    });

    const bishkek = KG_MAP_LABELS.find((l) => l.id === 'city-bishkek');
    expect(bishkek).toMatchObject({ ky: 'Бишкек', ru: 'Бишкек', en: 'Bishkek' });

    const pobeda = KG_MAP_LABELS.find((l) => l.id === 'peak-pobeda');
    expect(pobeda?.ky).toContain('Жеңиш');
    expect(pobeda?.ru).toContain('Победы');
    expect(pobeda?.en).toContain('Victory Peak');
  });

  it('builds a deduplicated GeoJSON gazetteer with curated routes included', () => {
    const fc = buildKgGazetteerGeoJSON(MOUNTAIN_ROUTES);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBeGreaterThanOrEqual(KG_MAP_LABELS.length);
  });
});

describe('multilingual MapLibre style builder', () => {
  it('builds an inline v8 style with valid Noto Sans symbol fonts and no sprites', () => {
    const gazetteerData = buildKgGazetteerGeoJSON(MOUNTAIN_ROUTES);
    const style = buildMapStyle({
      lang: 'ky',
      initialBasemap: 'clean',
      initialGrid: { type: 'FeatureCollection', features: [] },
      initialRoutePolyline: [
        [74.48, 42.56],
        [74.51, 42.54]
      ],
      initialArrowsCoordinates: [],
      gazetteerData
    });

    expect(style.version).toBe(8);
    expect(validateStyleMin(style as never)).toEqual([]);
    for (const lang of ['ru', 'en'] as const) {
      const alt = buildMapStyle({
        lang,
        initialBasemap: 'topo',
        initialGrid: { type: 'FeatureCollection', features: [] },
        initialRoutePolyline: [
          [74.48, 42.56],
          [74.51, 42.54]
        ],
        initialArrowsCoordinates: [],
        gazetteerData
      });
      expect(validateStyleMin(alt as never)).toEqual([]);
    }
    expect(style.glyphs).toBe(OPENFREEMAP_GLYPHS_URL);
    expect(style.sources).toHaveProperty('openmaptiles');
    expect(style.sources).toHaveProperty('kg-gazetteer-source');
    expect(style.sources).toHaveProperty('osm-clean');
    expect(style.sources).toHaveProperty('opentopomap');

    const symbolLayers = style.layers.filter((l) => l.type === 'symbol');
    expect(symbolLayers.length).toBeGreaterThan(10);

    for (const layer of symbolLayers) {
      const layout = layer.layout as Record<string, unknown> | undefined;
      expect(layout?.['icon-image']).toBeUndefined();
      const textFont = layout?.['text-font'] as string[] | undefined;
      expect(Array.isArray(textFont)).toBe(true);
      expect(textFont?.length).toBe(1);
      expect(ALLOWED_FONTS.has(textFont?.[0] ?? '')).toBe(true);
    }

    const lastVecIdx = style.layers.reduce(
      (acc, l, idx) => (l.id.startsWith('vec-') ? idx : acc),
      -1
    );
    const routeLineIdx = style.layers.findIndex((l) => l.id === 'route-line');
    expect(routeLineIdx).toBeGreaterThan(lastVecIdx);
  });

  it('produces distinct label expressions for ky, ru, and en', () => {
    const kyOsm = JSON.stringify(buildOsmLabelExpression('ky'));
    const ruOsm = JSON.stringify(buildOsmLabelExpression('ru'));
    const enOsm = JSON.stringify(buildOsmLabelExpression('en'));

    expect(kyOsm).toContain('name:ky');
    expect(ruOsm).toContain('name:ru');
    expect(enOsm).toContain('name:en');
    expect(new Set([kyOsm, ruOsm, enOsm]).size).toBe(3);

    const kyGaz = JSON.stringify(buildGazetteerLabelExpression('ky', true));
    const enGaz = JSON.stringify(buildGazetteerLabelExpression('en', true));
    expect(kyGaz).toContain('"ky"');
    expect(kyGaz).toContain('" м"');
    expect(enGaz).toContain('"en"');
    expect(enGaz).toContain('" m"');
  });
});
