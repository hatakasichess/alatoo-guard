import type { Feature, FeatureCollection, MultiLineString, Point } from 'geojson';
import type maplibregl from 'maplibre-gl';
import type {
  ExpressionSpecification,
  LayerSpecification,
  StyleSpecification
} from 'maplibre-gl';
import type { Language } from '../../utils/geo';
import { splitByTrail, type NoTrailRanges } from '../../utils/noTrail';

export const OPENFREEMAP_PLANET_URL = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export type BasemapMode = 'clean' | 'topo';

const GAZETTEER_ELEVATION_LAYER_IDS = new Set([
  'vec-kg-water',
  'vec-kg-peak-pass'
]);

const GAZETTEER_LAYER_IDS = [
  'vec-kg-trail-dest',
  'vec-kg-country',
  'vec-kg-region',
  'vec-kg-range',
  'vec-kg-water',
  'vec-kg-gorge',
  'vec-kg-peak-pass',
  'vec-kg-settlement-town',
  'vec-kg-settlement-city'
];

const OSM_SYMBOL_LAYER_IDS = [
  'vec-label-waterway',
  'vec-label-water',
  'vec-label-road',
  'vec-label-park',
  'vec-label-poi',
  'vec-label-place-minor',
  'vec-label-place-major',
  'vec-label-country'
];

const OSM_PEAK_SYMBOL_LAYER_IDS = ['vec-label-peak'];

export const VECTOR_BASEMAP_LAYER_IDS = [
  'vec-landcover-grass',
  'vec-landcover-wood',
  'vec-landcover-ice',
  'vec-park-fill',
  'vec-park-outline',
  'vec-landuse-residential',
  'vec-water',
  'vec-waterway',
  'vec-building',
  'vec-boundary-sub',
  'vec-boundary-country',
  'vec-road-track',
  'vec-road-path',
  'vec-road-minor-casing',
  'vec-road-minor',
  'vec-road-major-casing',
  'vec-road-major',
  'vec-road-highway-casing',
  'vec-road-highway',
  'vec-peak-dot',
  'vec-place-dot',
  ...OSM_SYMBOL_LAYER_IDS,
  ...OSM_PEAK_SYMBOL_LAYER_IDS,
  ...GAZETTEER_LAYER_IDS
];

export function buildOsmLabelExpression(lang: Language): ExpressionSpecification {
  if (lang === 'en') {
    return [
      'coalesce',
      ['get', 'name:en'],
      ['get', 'name_en'],
      ['get', 'name:latin'],
      ['get', 'name_int'],
      ['get', 'name']
    ];
  }
  if (lang === 'ru') {
    return [
      'coalesce',
      ['get', 'name:ru'],
      ['get', 'name:nonlatin'],
      ['get', 'name'],
      ['get', 'name:en']
    ];
  }
  return [
    'coalesce',
    ['get', 'name:ky'],
    ['get', 'name_ky'],
    ['get', 'name'],
    ['get', 'name:ru'],
    ['get', 'name:nonlatin']
  ];
}

export function buildOsmPeakLabelExpression(lang: Language): ExpressionSpecification {
  const nameExpr = buildOsmLabelExpression(lang);
  const unit = lang === 'en' ? ' m' : ' м';
  const eleNum: ExpressionSpecification = ['to-number', ['get', 'ele'], 0];
  return [
    'case',
    ['>', eleNum, 0],
    ['concat', nameExpr, '\n', ['to-string', ['round', eleNum]], unit],
    nameExpr
  ];
}

export function buildGazetteerLabelExpression(
  lang: Language,
  withElevation: boolean
): ExpressionSpecification {
  const nameExpr: ExpressionSpecification = [
    'coalesce',
    ['get', lang],
    ['get', 'ru'],
    ['get', 'en']
  ];
  if (!withElevation) {
    return nameExpr;
  }
  const unit = lang === 'en' ? ' m' : ' м';
  const eleNum: ExpressionSpecification = ['to-number', ['get', 'ele'], 0];
  return [
    'case',
    ['>', eleNum, 0],
    ['concat', nameExpr, '\n', ['to-string', ['round', eleNum]], unit],
    nameExpr
  ];
}

/** The route line without its no-trail stretches, or only those (drawn dashed). */
export function buildRouteGeoJSON(
  polyline: Array<[number, number]>,
  noTrail: NoTrailRanges | undefined,
  part: 'trail' | 'noTrail'
): Feature<MultiLineString> {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'MultiLineString', coordinates: splitByTrail(polyline, noTrail)[part] }
  };
}

export interface BuildMapStyleOptions {
  lang: Language;
  initialBasemap: BasemapMode;
  initialGrid: FeatureCollection;
  initialRoutePolyline: Array<[number, number]>;
  initialNoTrail?: NoTrailRanges;
  initialArrowsCoordinates: Array<Array<[number, number]>>;
  gazetteerData: FeatureCollection<Point>;
}

/**
 * Builds the zero-latency inline MapLibre style combining:
 * - OpenFreeMap multilingual vector tiles (offline-cached via Workbox & offlinePack)
 * - Curated trilingual Kyrgyzstan Gazetteer GeoJSON overlay
 * - Offline raster fallbacks (osm-clean & opentopomap)
 * - High-contrast Blaze Orange tactical route & rescue overlays
 */
export function buildMapStyle(options: BuildMapStyleOptions): StyleSpecification {
  const {
    lang,
    initialBasemap,
    initialGrid,
    initialRoutePolyline,
    initialNoTrail,
    initialArrowsCoordinates,
    gazetteerData
  } = options;

  const isCleanVector = initialBasemap === 'clean';
  const vecVis = isCleanVector ? 'visible' : 'none';
  const osmLabel = buildOsmLabelExpression(lang);
  const osmPeakLabel = buildOsmPeakLabelExpression(lang);

  const endpointsFeatures: Feature<Point>[] =
    initialRoutePolyline.length >= 2
      ? [
          {
            type: 'Feature',
            properties: { color: '#10B981' },
            geometry: { type: 'Point', coordinates: initialRoutePolyline[0] }
          },
          {
            type: 'Feature',
            properties: { color: '#FF5500' },
            geometry: {
              type: 'Point',
              coordinates: initialRoutePolyline[initialRoutePolyline.length - 1]
            }
          }
        ]
      : [];

  const layers: LayerSpecification[] = [
    {
      id: 'background',
      type: 'background',
      paint: {
        'background-color': isCleanVector ? '#EFECE4' : '#0B1219'
      }
    },
    {
      id: 'tactical-grid-line',
      type: 'line',
      source: 'tactical-grid-source',
      paint: {
        'line-color': isCleanVector ? 'rgba(15, 23, 42, 0.06)' : 'rgba(56, 189, 248, 0.09)',
        'line-width': 1
      }
    },
    {
      id: 'osm-clean-layer',
      type: 'raster',
      source: 'osm-clean',
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': 1,
        'raster-fade-duration': 120
      }
    },
    {
      id: 'topo-tiles',
      type: 'raster',
      source: 'opentopomap',
      layout: {
        visibility: initialBasemap === 'topo' ? 'visible' : 'none'
      },
      paint: {
        'raster-opacity': 1,
        'raster-fade-duration': 120
      }
    },

    // --- Vector Alpine Terrain & Basemap ---
    {
      id: 'vec-landcover-grass',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'grass'],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#E3EAD8',
        'fill-opacity': 0.55
      }
    },
    {
      id: 'vec-landcover-wood',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'wood'],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#C9DFBE',
        'fill-opacity': 0.72
      }
    },
    {
      id: 'vec-landcover-ice',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'ice'],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#DCEFF7',
        'fill-opacity': 0.85,
        'fill-outline-color': '#A5CFE3'
      }
    },
    {
      id: 'vec-park-fill',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#CBE2BE',
        'fill-opacity': 0.38
      }
    },
    {
      id: 'vec-park-outline',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'park',
      filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
      layout: { visibility: vecVis },
      paint: {
        'line-color': '#65A35D',
        'line-width': 1.2,
        'line-dasharray': [3, 2],
        'line-opacity': 0.7
      }
    },
    {
      id: 'vec-landuse-residential',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#E3DFD6',
        'fill-opacity': 0.7
      }
    },
    {
      id: 'vec-water',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      filter: ['match', ['geometry-type'], ['MultiPolygon', 'Polygon'], true, false],
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#8AC4EC'
      }
    },
    {
      id: 'vec-waterway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#69B1E3',
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 13, 2, 16, 3.2]
      }
    },
    {
      id: 'vec-building',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 13,
      layout: { visibility: vecVis },
      paint: {
        'fill-color': '#D7D1C7',
        'fill-outline-color': '#BDB6AA',
        'fill-opacity': 0.75
      }
    },
    {
      id: 'vec-boundary-sub',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['>=', ['get', 'admin_level'], 4],
      layout: { visibility: vecVis },
      paint: {
        'line-color': '#A59CB4',
        'line-width': 1,
        'line-dasharray': [4, 3],
        'line-opacity': 0.6
      }
    },
    {
      id: 'vec-boundary-country',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'boundary',
      filter: ['==', ['get', 'admin_level'], 2],
      layout: { visibility: vecVis },
      paint: {
        'line-color': '#7C6C92',
        'line-width': ['interpolate', ['linear'], ['zoom'], 4, 1.2, 10, 2.2],
        'line-dasharray': [5, 2, 1.5, 2],
        'line-opacity': 0.85
      }
    },

    // --- Mountain Trails, 4x4 Tracks & Roads ---
    {
      id: 'vec-road-track',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['==', ['get', 'class'], 'track'],
      minzoom: 10,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#9E7B56',
        'line-dasharray': [3, 1.5],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.9, 14, 1.9, 17, 2.8]
      }
    },
    {
      id: 'vec-road-path',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['path', 'footway', 'steps', 'bridleway', 'cycleway']]],
      minzoom: 11,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#854D27',
        'line-dasharray': [1.6, 1.6],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.9, 14, 1.7, 17, 2.6]
      }
    },
    {
      id: 'vec-road-minor-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
      minzoom: 11,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#CBC4B6',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.8, 15, 5, 17, 8]
      }
    },
    {
      id: 'vec-road-minor',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
      minzoom: 11,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#FFFFFF',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 15, 3.2, 17, 5.5]
      }
    },
    {
      id: 'vec-road-major-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      minzoom: 8,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#C5B89C',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 14, 6.5, 17, 10]
      }
    },
    {
      id: 'vec-road-major',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      minzoom: 8,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#FFF7D6',
        'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.9, 14, 4.5, 17, 7.5]
      }
    },
    {
      id: 'vec-road-highway-casing',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      minzoom: 5,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#D99E4C',
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.5, 12, 6, 16, 11]
      }
    },
    {
      id: 'vec-road-highway',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      minzoom: 5,
      layout: {
        visibility: vecVis,
        'line-cap': 'round',
        'line-join': 'round'
      },
      paint: {
        'line-color': '#FDE69E',
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 4, 16, 8]
      }
    },

    // Public GPS Traces overlay
    {
      id: 'osm-gps-traces-layer',
      type: 'raster',
      source: 'osm-gps-traces',
      layout: { visibility: 'none' },
      paint: {
        'raster-opacity': 0.88,
        'raster-fade-duration': 120
      }
    },

    // --- Vector Symbol Dots ---
    {
      id: 'vec-peak-dot',
      type: 'circle',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 9,
      layout: { visibility: vecVis },
      paint: {
        'circle-radius': 2.5,
        'circle-color': '#78350F',
        'circle-stroke-width': 1,
        'circle-stroke-color': '#FFFFFF'
      }
    },
    {
      id: 'vec-place-dot',
      type: 'circle',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      minzoom: 5,
      maxzoom: 11,
      layout: { visibility: vecVis },
      paint: {
        'circle-radius': 2.5,
        'circle-color': '#1E293B',
        'circle-stroke-width': 1.2,
        'circle-stroke-color': '#FFFFFF'
      }
    },

    // --- Multilingual OpenMapTiles Labels (ordered from local -> regional; KY/RU/EN gazetteer sits above for collision priority) ---
    {
      id: 'vec-label-road',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'transportation_name',
      minzoom: 12,
      layout: {
        visibility: vecVis,
        'symbol-placement': 'line',
        'text-field': osmLabel,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.5, 16, 11.5],
        'text-max-angle': 30
      },
      paint: {
        'text-color': '#334155',
        'text-halo-color': 'rgba(255, 255, 255, 0.92)',
        'text-halo-width': 1.4
      }
    },
    {
      id: 'vec-label-waterway',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'waterway',
      minzoom: 10,
      layout: {
        visibility: vecVis,
        'symbol-placement': 'line',
        'text-field': osmLabel,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9.5, 15, 11.5]
      },
      paint: {
        'text-color': '#1D5D8F',
        'text-halo-color': 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1.4
      }
    },
    {
      id: 'vec-label-water',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'water_name',
      minzoom: 7,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 10.5, 14, 13],
        'text-max-width': 8
      },
      paint: {
        'text-color': '#1E5B88',
        'text-halo-color': 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1.5
      }
    },
    {
      id: 'vec-label-park',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'park',
      minzoom: 9,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 12.5],
        'text-max-width': 9
      },
      paint: {
        'text-color': '#2E6234',
        'text-halo-color': 'rgba(244, 249, 241, 0.92)',
        'text-halo-width': 1.5
      }
    },
    {
      id: 'vec-label-poi',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'poi',
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['campsite', 'alpine_hut', 'shelter', 'lodging', 'park', 'attraction', 'drinking_water', 'hospital', 'bus', 'fuel']]
      ],
      minzoom: 12.5,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Regular'],
        'text-size': 10.5,
        'text-max-width': 8,
        'text-padding': 4
      },
      paint: {
        'text-color': '#475569',
        'text-halo-color': 'rgba(255, 255, 255, 0.92)',
        'text-halo-width': 1.4
      }
    },
    {
      id: 'vec-label-peak',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 9,
      layout: {
        visibility: vecVis,
        'text-field': osmPeakLabel,
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 10, 14, 12],
        'text-offset': [0, 0.55],
        'text-anchor': 'top',
        'text-max-width': 8
      },
      paint: {
        'text-color': '#6B3F1D',
        'text-halo-color': 'rgba(255, 255, 255, 0.94)',
        'text-halo-width': 1.6
      }
    },
    {
      id: 'vec-label-place-minor',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['village', 'hamlet', 'suburb', 'neighbourhood', 'isolated_dwelling']]],
      minzoom: 9.5,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9.5, 10, 14, 12.5],
        'text-max-width': 8
      },
      paint: {
        'text-color': '#334155',
        'text-halo-color': 'rgba(255, 255, 255, 0.94)',
        'text-halo-width': 1.5
      }
    },
    {
      id: 'vec-label-place-major',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      minzoom: 4,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Bold'],
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          4,
          ['match', ['get', 'class'], 'city', 11.5, 10],
          11,
          ['match', ['get', 'class'], 'city', 16, 13.5]
        ],
        'text-anchor': 'bottom',
        'text-offset': [0, -0.25],
        'text-max-width': 8
      },
      paint: {
        'text-color': '#0F172A',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 1.8
      }
    },
    {
      id: 'vec-label-country',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['all', ['==', ['get', 'class'], 'country'], ['!=', ['get', 'iso_a2'], 'KG']],
      minzoom: 3,
      maxzoom: 7,
      layout: {
        visibility: vecVis,
        'text-field': osmLabel,
        'text-font': ['Noto Sans Bold'],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.14,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 11, 6, 15],
        'text-max-width': 8
      },
      paint: {
        'text-color': '#334155',
        'text-halo-color': 'rgba(255, 255, 255, 0.94)',
        'text-halo-width': 1.8
      }
    },

    // --- Curated Trilingual Kyrgyzstan Gazetteer (Top collision priority!) ---
    {
      id: 'vec-kg-trail-dest',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'trail_dest'],
      minzoom: 11.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Italic'],
        'text-size': 11,
        'text-max-width': 9,
        'text-padding': 6,
        'symbol-sort-key': 12
      },
      paint: {
        'text-color': '#334155',
        'text-halo-color': 'rgba(255, 255, 255, 0.94)',
        'text-halo-width': 1.5
      }
    },
    {
      id: 'vec-kg-range',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'range'],
      minzoom: 6,
      maxzoom: 11,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Italic'],
        'text-letter-spacing': 0.14,
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10.5, 10, 12.5],
        'text-max-width': 10,
        'text-padding': 6
      },
      paint: {
        'text-color': '#6D543E',
        'text-halo-color': 'rgba(255, 252, 245, 0.9)',
        'text-halo-width': 1.6
      }
    },
    {
      id: 'vec-kg-water',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'lake'],
      minzoom: 5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, true),
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 11, 13.5],
        'text-max-width': 9,
        'text-padding': 6,
        'symbol-sort-key': ['coalesce', ['get', 'minzoom'], 7]
      },
      paint: {
        'text-color': '#0F4C81',
        'text-halo-color': 'rgba(255, 255, 255, 0.95)',
        'text-halo-width': 1.8
      }
    },
    {
      id: 'vec-kg-gorge',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'gorge'],
      minzoom: 7.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 10.5, 13, 12.5],
        'text-max-width': 9,
        'text-padding': 5,
        'symbol-sort-key': ['coalesce', ['get', 'minzoom'], 9]
      },
      paint: {
        'text-color': '#1F5E3B',
        'text-halo-color': 'rgba(255, 255, 255, 0.95)',
        'text-halo-width': 1.7
      }
    },
    {
      id: 'vec-kg-peak-pass',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['in', ['get', 'kind'], ['literal', ['peak', 'pass']]],
      minzoom: 6.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, true),
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6.5, 10.5, 13, 12.5],
        'text-max-width': 9,
        'text-padding': 5,
        'symbol-sort-key': ['coalesce', ['get', 'minzoom'], 8]
      },
      paint: {
        'text-color': '#78350F',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 1.8
      }
    },
    {
      id: 'vec-kg-region',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'region'],
      minzoom: 5.5,
      maxzoom: 8.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Italic'],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.12,
        'text-size': ['interpolate', ['linear'], ['zoom'], 5.5, 10, 8.5, 12.5],
        'text-max-width': 9,
        'text-padding': 8
      },
      paint: {
        'text-color': '#475569',
        'text-halo-color': 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1.6
      }
    },
    {
      id: 'vec-kg-country',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'country'],
      minzoom: 3,
      maxzoom: 6.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Bold'],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.16,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 12, 6, 16],
        'text-padding': 8
      },
      paint: {
        'text-color': '#0F172A',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 2
      }
    },
    {
      id: 'vec-kg-settlement-town',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'town'],
      minzoom: 7.5,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 7.5, 10.5, 13, 12.5],
        'text-max-width': 8,
        'text-padding': 5,
        'symbol-sort-key': ['coalesce', ['get', 'minzoom'], 8]
      },
      paint: {
        'text-color': '#1E293B',
        'text-halo-color': 'rgba(255, 255, 255, 0.96)',
        'text-halo-width': 1.7
      }
    },
    {
      id: 'vec-kg-settlement-city',
      type: 'symbol',
      source: 'kg-gazetteer-source',
      filter: ['==', ['get', 'kind'], 'city'],
      minzoom: 4,
      layout: {
        visibility: vecVis,
        'text-field': buildGazetteerLabelExpression(lang, false),
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 4, 12, 9, 14.5, 13, 16.5],
        'text-max-width': 8,
        'text-padding': 6,
        'symbol-sort-key': ['coalesce', ['get', 'minzoom'], 5]
      },
      paint: {
        'text-color': '#0F172A',
        'text-halo-color': 'rgba(255, 255, 255, 0.98)',
        'text-halo-width': 2
      }
    },

    // --- Tactical Route, Variations, Breadcrumb & Rescue Overlays (Always on Top) ---
    {
      id: 'route-variants-casing',
      type: 'line',
      source: 'route-variants-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#060B11',
        'line-opacity': 0.72,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 7, 17, 9]
      }
    },
    {
      id: 'route-variants-line',
      type: 'line',
      source: 'route-variants-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#38BDF8',
        'line-opacity': 0.9,
        'line-dasharray': [2.2, 1.8],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 14, 3.8, 17, 5]
      }
    },
    // No trail on the map here: dashed, so it does not look like a path to follow
    {
      id: 'route-no-trail-casing',
      type: 'line',
      source: 'route-no-trail-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#060B11',
        'line-opacity': 0.75,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 7, 17, 9]
      }
    },
    {
      id: 'route-no-trail-line',
      type: 'line',
      source: 'route-no-trail-source',
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': '#FFB020',
        'line-dasharray': [1.6, 1.4],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.8, 14, 4, 17, 5.5]
      }
    },
    {
      id: 'route-casing',
      type: 'line',
      source: 'route-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#060B11',
        'line-opacity': 0.92,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 8, 14, 11, 17, 15]
      }
    },
    {
      id: 'route-border',
      type: 'line',
      source: 'route-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-opacity': 0.96,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5.5, 14, 8, 17, 11]
      }
    },
    {
      id: 'route-line',
      type: 'line',
      source: 'route-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FF5500',
        'line-opacity': 1,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.5, 14, 5.2, 17, 7.5]
      }
    },
    {
      id: 'route-arrows-casing',
      type: 'line',
      source: 'route-arrows-source',
      minzoom: 12,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#060B11',
        'line-width': 4
      }
    },
    {
      id: 'route-arrows-line',
      type: 'line',
      source: 'route-arrows-source',
      minzoom: 12,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-width': 2
      }
    },
    {
      id: 'breadcrumb-casing',
      type: 'line',
      source: 'breadcrumb-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#060B11',
        'line-width': 5.5,
        'line-opacity': 0.85
      }
    },
    {
      id: 'breadcrumb-line',
      type: 'line',
      source: 'breadcrumb-source',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFD60A',
        'line-width': 3.5,
        'line-dasharray': [2, 1.5]
      }
    },
    {
      id: 'route-endpoints-circle',
      type: 'circle',
      source: 'route-endpoints-source',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6.5, 14, 8, 17, 10],
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#FFFFFF'
      }
    },
    {
      id: 'rescue-points-circle',
      type: 'circle',
      source: 'rescue-points-source',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 6.5, 14, 8.5, 17, 10.5],
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': ['coalesce', ['get', 'strokeColor'], '#080B0F']
      }
    },
    {
      id: 'user-location-halo',
      type: 'circle',
      source: 'user-location-source',
      paint: {
        'circle-radius': 15,
        'circle-color': '#38BDF8',
        'circle-opacity': 0.25
      }
    },
    {
      id: 'user-location-dot',
      type: 'circle',
      source: 'user-location-source',
      paint: {
        'circle-radius': 7,
        'circle-color': '#FFFFFF',
        'circle-stroke-width': 3,
        'circle-stroke-color': '#0284C7'
      }
    }
  ];

  return {
    version: 8,
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      'tactical-grid-source': {
        type: 'geojson',
        data: initialGrid
      },
      openmaptiles: {
        type: 'vector',
        url: OPENFREEMAP_PLANET_URL
      },
      'kg-gazetteer-source': {
        type: 'geojson',
        data: gazetteerData
      },
      'osm-clean': {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© OpenStreetMap • OpenFreeMap'
      },
      opentopomap: {
        type: 'raster',
        tiles: ['https://tile.opentopomap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 15,
        attribution: '© OpenTopoMap (CC-BY-SA) • © OpenStreetMap'
      },
      'osm-gps-traces': {
        type: 'raster',
        tiles: ['https://gps-tile.openstreetmap.org/lines/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 18
      },
      'route-variants-source': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'route-source': {
        type: 'geojson',
        data: buildRouteGeoJSON(initialRoutePolyline, initialNoTrail, 'trail')
      },
      'route-no-trail-source': {
        type: 'geojson',
        data: buildRouteGeoJSON(initialRoutePolyline, initialNoTrail, 'noTrail')
      },
      'route-arrows-source': {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'MultiLineString', coordinates: initialArrowsCoordinates }
        }
      },
      'route-endpoints-source': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: endpointsFeatures }
      },
      'breadcrumb-source': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'rescue-points-source': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      },
      'user-location-source': {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      }
    },
    layers
  };
}

/**
 * Dynamically updates every vector & Kyrgyzstan gazetteer symbol layer's `text-field`
 * in-place (<10ms) when the user switches app language (КЫР / РУС / ENG).
 */
export function applyMapLanguage(map: maplibregl.Map, lang: Language): void {
  const osmExpr = buildOsmLabelExpression(lang);
  for (const id of OSM_SYMBOL_LAYER_IDS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, 'text-field', osmExpr);
    }
  }

  const peakExpr = buildOsmPeakLabelExpression(lang);
  for (const id of OSM_PEAK_SYMBOL_LAYER_IDS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, 'text-field', peakExpr);
    }
  }

  for (const id of GAZETTEER_LAYER_IDS) {
    if (map.getLayer(id)) {
      const withElev = GAZETTEER_ELEVATION_LAYER_IDS.has(id);
      map.setLayoutProperty(id, 'text-field', buildGazetteerLabelExpression(lang, withElev));
    }
  }
}

/**
 * Switches cleanly between Alpine Multilingual Vector mode, Offline Raster Fallback, and OpenTopoMap.
 */
export function applyBasemapVisibility(
  map: maplibregl.Map,
  basemap: BasemapMode,
  useRasterFallback: boolean
): void {
  const showVector = basemap === 'clean' && !useRasterFallback;
  const showOsmRasterFallback = basemap === 'clean' && useRasterFallback;
  const showTopo = basemap === 'topo';

  const vecVis = showVector ? 'visible' : 'none';
  for (const id of VECTOR_BASEMAP_LAYER_IDS) {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, 'visibility', vecVis);
    }
  }

  if (map.getLayer('osm-clean-layer')) {
    map.setLayoutProperty('osm-clean-layer', 'visibility', showOsmRasterFallback ? 'visible' : 'none');
  }
  if (map.getLayer('topo-tiles')) {
    map.setLayoutProperty('topo-tiles', 'visibility', showTopo ? 'visible' : 'none');
  }
  if (map.getLayer('background')) {
    map.setPaintProperty('background', 'background-color', showVector ? '#EFECE4' : '#0B1219');
  }
  if (map.getLayer('tactical-grid-line')) {
    map.setPaintProperty(
      'tactical-grid-line',
      'line-color',
      showVector ? 'rgba(15, 23, 42, 0.06)' : 'rgba(56, 189, 248, 0.09)'
    );
  }
}
