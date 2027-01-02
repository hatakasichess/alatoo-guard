import { useEffect, useMemo, useRef, useState } from 'react';
import type { Feature, FeatureCollection } from 'geojson';
import maplibregl, { type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './mapControls.css';
import { buildKgGazetteerGeoJSON } from '../../data/kgMapLabels';
import type { MountainRoute } from '../../data/routes';
import { computeTightRouteBounds, type Language } from '../../utils/geo';
import { splitByTrail } from '../../utils/noTrail';
import { createMap } from './createMap';
import { mapLocale, relabelMap } from './mapLabels';
import { MapUnavailable } from './MapUnavailable';
import { applyMapLanguage, buildMapStyle } from './mapStyle';

interface RoutesOverviewMapProps {
  routes: MountainRoute[];
  lang: Language;
  label: string;
  /** Shown in place of the map on a device that cannot draw it. */
  noMap: { title: string; body: string };
  /** The route whose details are open in the list: the map flies to it. */
  openId: string | null;
  hoverId: string | null;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const PICKABLE = ['overview-starts', 'overview-lines-hit'];
const PADDING = 70;

function toGeoJSON(routes: MountainRoute[]): { lines: FeatureCollection; starts: FeatureCollection } {
  const lines: Feature[] = [];
  const starts: Feature[] = [];
  for (const r of routes) {
    const parts = splitByTrail(r.polyline, r.noTrail);
    for (const [gap, coordinates] of [[false, parts.trail], [true, parts.noTrail]] as const) {
      if (coordinates.length) {
        lines.push({ type: 'Feature', properties: { id: r.id, gap }, geometry: { type: 'MultiLineString', coordinates } });
      }
    }
    starts.push({
      type: 'Feature',
      properties: { id: r.id },
      geometry: { type: 'Point', coordinates: [r.trailhead.lon, r.trailhead.lat] }
    });
  }
  return { lines: { type: 'FeatureCollection', features: lines }, starts: { type: 'FeatureCollection', features: starts } };
}

function boundsOf(routes: MountainRoute[]): [number, number, number, number] {
  const boxes = routes.map((r) => r.bbox);
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3]))
  ];
}

/** All routes of the list on one map, beside it on a wide screen. The list gives the same choice by keyboard. */
export function RoutesOverviewMap({ routes, lang, label, noMap, openId, hoverId, onHover, onPick }: RoutesOverviewMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const data = useMemo(() => toGeoJSON(routes), [routes]);
  const callbacks = useRef({ onHover, onPick });
  useEffect(() => {
    callbacks.current = { onHover, onPick };
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const style = buildMapStyle({
      lang,
      initialBasemap: 'clean',
      initialGrid: EMPTY,
      initialRoutePolyline: [],
      initialArrowsCoordinates: [],
      gazetteerData: buildKgGazetteerGeoJSON()
    });
    const lit: maplibregl.FilterSpecification = ['in', ['get', 'id'], ['literal', []]];
    style.sources['overview-lines'] = { type: 'geojson', data: EMPTY };
    style.sources['overview-starts'] = { type: 'geojson', data: EMPTY };
    const line = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const width: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 7, 1.5, 12, 3.5];
    style.layers.push(
      {
        id: 'overview-lines',
        type: 'line',
        source: 'overview-lines',
        filter: ['!', ['get', 'gap']],
        layout: line,
        paint: { 'line-color': '#E8480C', 'line-width': width, 'line-opacity': 0.8 }
      },
      {
        id: 'overview-gaps',
        type: 'line',
        source: 'overview-lines',
        filter: ['get', 'gap'],
        paint: { 'line-color': '#E8480C', 'line-width': width, 'line-dasharray': [1, 1.6] }
      },
      {
        id: 'overview-lit-casing',
        type: 'line',
        source: 'overview-lines',
        filter: lit,
        layout: line,
        paint: { 'line-color': '#ffffff', 'line-width': 9 }
      },
      {
        id: 'overview-lit',
        type: 'line',
        source: 'overview-lines',
        filter: lit,
        layout: line,
        paint: { 'line-color': '#0369A1', 'line-width': 5 }
      },
      // Wide and invisible: a thin line is hard to hit with a mouse.
      {
        id: 'overview-lines-hit',
        type: 'line',
        source: 'overview-lines',
        paint: { 'line-color': '#000000', 'line-width': 16, 'line-opacity': 0 }
      },
      {
        id: 'overview-starts',
        type: 'circle',
        source: 'overview-starts',
        paint: {
          'circle-color': '#E8480C',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 5, 12, 7]
        }
      },
      {
        id: 'overview-starts-lit',
        type: 'circle',
        source: 'overview-starts',
        filter: lit,
        paint: { 'circle-color': '#0369A1', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5, 'circle-radius': 9 }
      }
    );

    const map = createMap({
      container,
      locale: mapLocale(lang),
      style,
      bounds: routes.length ? boundsOf(routes) : [69.2, 39.1, 80.3, 43.3],
      fitBoundsOptions: { padding: PADDING },
      minZoom: 5,
      maxZoom: 17,
      attributionControl: false
    });
    if (!map) {
      setFailed(true);
      return;
    }
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

    const idAt = (point: maplibregl.Point): string | null =>
      (map.queryRenderedFeatures(point, { layers: PICKABLE })[0]?.properties.id as string | undefined) ?? null;
    let over: string | null = null;
    map.on('mousemove', (e) => {
      const id = idAt(e.point);
      if (id === over) return;
      over = id;
      map.getCanvas().style.cursor = id ? 'pointer' : '';
      callbacks.current.onHover(id);
    });
    map.on('mouseout', () => {
      if (over) callbacks.current.onHover(null);
      over = null;
    });
    map.on('click', (e) => {
      const id = idAt(e.point);
      if (id) callbacks.current.onPick(id);
    });
    map.once('style.load', () => setReady(true));

    const observer = new ResizeObserver(() => map.resize());
    observer.observe(container);
    mapRef.current = map;
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // Created once; the effects below bring it up to date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    applyMapLanguage(mapRef.current, lang);
    relabelMap(mapRef.current.getContainer(), lang);
  }, [ready, lang]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('overview-lines') as GeoJSONSource | undefined)?.setData(data.lines);
    (map.getSource('overview-starts') as GeoJSONSource | undefined)?.setData(data.starts);
  }, [ready, data]);

  // Highlight the route under the mouse (in the list or on the map) and the open one.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const ids = [openId, hoverId].filter((id) => id !== null);
    for (const layer of ['overview-lit-casing', 'overview-lit', 'overview-starts-lit']) {
      map.setFilter(layer, ['in', ['get', 'id'], ['literal', ids]]);
    }
    // With a route open, its neighbours step back.
    map.setPaintProperty('overview-lines', 'line-opacity', openId ? 0.35 : 0.8);
    map.setPaintProperty('overview-gaps', 'line-opacity', openId ? 0.35 : 0.8);
    popupRef.current?.remove();
    const route = routes.find((r) => r.id === hoverId);
    if (route) {
      popupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: '260px' })
        .setLngLat([route.trailhead.lon, route.trailhead.lat])
        .setText(route.name[lang])
        .addTo(map);
    }
  }, [ready, routes, openId, hoverId, lang]);

  // Fly to the open route; back to all the routes when it is closed or the filters change.
  const openRoute = routes.find((r) => r.id === openId);
  const viewKey = openRoute ? `${openRoute.id}:${openRoute.polyline.length}` : routes.map((r) => r.id).join();
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || routes.length === 0) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.fitBounds(openRoute?.polyline.length ? computeTightRouteBounds(openRoute.polyline) : boundsOf(routes), {
      padding: PADDING,
      maxZoom: 14.5,
      duration: still ? 0 : 700
    });
    // viewKey stands for the open route and the filtered list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, viewKey]);

  return (
    <>
      <div ref={containerRef} role="region" aria-label={label} className={failed ? 'hidden' : 'h-full w-full'} />
      {failed && <MapUnavailable {...noMap} />}
    </>
  );
}
