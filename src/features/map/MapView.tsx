import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createMap } from './createMap';
import { mapLocale, relabelMap } from './mapLabels';
import { MapUnavailable, TrackSketch } from './MapUnavailable';
import './mapControls.css';
import {
  AlertTriangle,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Check,
  Download,
  GitBranch,
  MapPinPlus,
  Maximize2,
  Navigation,
  Play,
  Search,
  Share2,
  Square,
  Trash2,
  X
} from 'lucide-react';
import { ReportPointModal, type ReportDraftPayload } from '../../components/ReportPointModal';
import { BackgroundGpsHint } from '../safety/BackgroundGpsHint';
import { buildKgGazetteerGeoJSON } from '../../data/kgMapLabels';
import {
  MOUNTAIN_ROUTES,
  type MountainRoute,
  type RescuePointType
} from '../../data/routes';
import {
  applyBasemapVisibility,
  applyMapLanguage,
  buildMapStyle,
  buildRouteGeoJSON,
  type BasemapMode
} from './mapStyle';
import {
  db,
  type BreadcrumbRecord,
  type CommunityReportRecord,
  type PendingReportRecord
} from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { isNativeApp } from '../../services/nativeGps';
import { purgeLegacyOpaqueTileCache } from '../../services/offlinePack';
import type { LiveGpsFix } from '../../types/gps';
import {
  bearingToCardinal,
  buildRouteDirectionChevrons,
  buildTacticalGridGeoJSON,
  calculateBearing,
  computeTightRouteBounds,
  distanceToPolylineMeters,
  formatDistance,
  type Language
} from '../../utils/geo';
import { splitByTrail, trailPosition } from '../../utils/noTrail';
import { exportBreadcrumbsToGpx } from '../../utils/gpx';
import { canShareFile, saveFile, shareFile } from '../../utils/fileExport';
import { BackToStart } from '../safety/BackToStart';
import { CheckInShare } from '../safety/CheckInShare';
import {
  effectiveTrailDistance,
  estimateHoursToFinish,
  isLoopTrack,
  MONITOR_RADIUS_M,
  OFF_TRAIL_M,
  summarizeBreadcrumbs,
  trackProgress
} from '../../utils/trailSafety';
import {
  getVariantDisplayLabel,
  groupRoutesByCorridor,
  groupRoutesForSelect,
  matchesRouteQuery
} from '../../utils/routeGrouping';
import { filterUnsyncedOrUnverifiedPending, isReportNearRoute } from '../../utils/reports';

const CONFIRMED_REPORTS_KEY = 'alatoo_confirmed_reports_v1';
const BASEMAP_STORAGE_KEY = 'alatoo_map_basemap_v1';

// Room on the right for half of the "Finish" label beside the map buttons.
const FIT_BOUNDS_PADDING = { top: 68, bottom: 48, left: 72, right: 104 };

function getConfirmedSet(): Set<string> {
  try {
    const raw = localStorage.getItem(CONFIRMED_REPORTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function markConfirmedLocally(id: string): void {
  const set = getConfirmedSet();
  set.add(id);
  try {
    localStorage.setItem(CONFIRMED_REPORTS_KEY, JSON.stringify([...set]));
  } catch {
    // ignore storage quota errors
  }
}

function buildEndpointElement(
  label: string,
  elevationM: number,
  dotColor: string,
  elevUnit: string
): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'route-endpoint-pill';

  const dot = document.createElement('span');
  dot.className = 'route-endpoint-dot';
  dot.style.backgroundColor = dotColor;
  el.appendChild(dot);

  const text = document.createElement('span');
  text.textContent = `${label} · ${elevationM} ${elevUnit}`;
  el.appendChild(text);

  return el;
}

/** Direction arrows, only where there is a trail to follow. */
function buildRouteArrows(route: MountainRoute) {
  return splitByTrail(route.polyline, route.noTrail).trail.flatMap((line) => buildRouteDirectionChevrons(line, 700));
}

function buildArrowsGeoJSON(route: MountainRoute) {
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'MultiLineString' as const,
      coordinates: buildRouteArrows(route)
    }
  };
}

function buildEndpointsGeoJSON(polyline: Array<[number, number]>) {
  if (polyline.length < 2) {
    return { type: 'FeatureCollection' as const, features: [] };
  }
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: { color: '#10B981' },
        geometry: { type: 'Point' as const, coordinates: polyline[0] }
      },
      {
        type: 'Feature' as const,
        properties: { color: '#FF5500' },
        geometry: { type: 'Point' as const, coordinates: polyline[polyline.length - 1] }
      }
    ]
  };
}

const GPS_SIMULATOR_ENABLED =
  import.meta.env.DEV || new URLSearchParams(window.location.search).has('gpsdebug');

interface MapViewProps {
  lang: Language;
  t: TranslationDict['map'];
  tSafety: TranslationDict['safety'];
  routes: MountainRoute[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  gpsFix: LiveGpsFix | null;
  gpsError: string | null;
  isTracking: boolean;
  onToggleTracking: () => void;
  ecoMode: boolean;
  onToggleEcoMode: () => void;
  simFix: LiveGpsFix | null;
  onSetSimFix: (fix: LiveGpsFix | null) => void;
  verifiedReports: CommunityReportRecord[];
  pendingReports: PendingReportRecord[];
  onCreateReport: (
    draft: Omit<PendingReportRecord, 'id' | 'routeId' | 'createdAt' | 'syncedToCloud'>
  ) => Promise<{ synced: boolean; rateLimited?: boolean }>;
  onConfirmReport: (id: string) => Promise<number | null>;
}

const LAYER_COLORS: Record<RescuePointType, string> = {
  signal: '#38BDF8',
  shelter: '#22C55E',
  water: '#06B6D4',
  hazard: '#FF3B30'
};

export function MapView({
  lang,
  t,
  tSafety,
  routes,
  selectedRouteId,
  onSelectRoute,
  gpsFix,
  gpsError,
  isTracking,
  onToggleTracking,
  ecoMode,
  onToggleEcoMode,
  simFix,
  onSetSimFix,
  verifiedReports,
  pendingReports,
  onCreateReport,
  onConfirmReport
}: MapViewProps) {
  const route = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0],
    [routes, selectedRouteId]
  );
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const finishMarkerRef = useRef<maplibregl.Marker | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);

  const [basemap, setBasemap] = useState<BasemapMode>(() => {
    try {
      const saved = localStorage.getItem(BASEMAP_STORAGE_KEY);
      return saved === 'topo' || saved === 'clean' ? saved : 'clean';
    } catch {
      return 'clean';
    }
  });
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [vectorFallback, setVectorFallback] = useState(false);

  const [visibleLayers, setVisibleLayers] = useState<Record<RescuePointType, boolean>>({
    signal: true,
    shelter: true,
    water: true,
    hazard: true
  });
  const [showPublicGpsTraces, setShowPublicGpsTraces] = useState(false);
  const [routeSearchFilter, setRouteSearchFilter] = useState('');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbRecord[]>([]);
  const [simOpen, setSimOpen] = useState(false);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lon: number; elevationM: number }>(
    () => ({
      lat: route.trailhead.lat,
      lon: route.trailhead.lon,
      elevationM: route.minElevationM
    })
  );
  const [modalDraft, setModalDraft] = useState<Partial<ReportDraftPayload> | undefined>(undefined);
  const [reportToast, setReportToast] = useState<string | null>(null);

  const pickModeRef = useRef(false);
  const basemapRef = useRef<BasemapMode>(basemap);
  const topoErrorsRef = useRef(0);
  const vectorErrorsRef = useRef(0);
  const langRef = useRef<Language>(lang);
  const onConfirmRef = useRef(onConfirmReport);
  const onSelectRouteRef = useRef(onSelectRoute);
  const tRef = useRef(t);
  const fallbackElevRef = useRef(route.minElevationM);
  const fittedRouteIdRef = useRef<string | null>(route.id);

  pickModeRef.current = pickMode;
  basemapRef.current = basemap;
  langRef.current = lang;
  onConfirmRef.current = onConfirmReport;
  onSelectRouteRef.current = onSelectRoute;
  tRef.current = t;
  fallbackElevRef.current =
    gpsFix?.altitudeM !== null && gpsFix?.altitudeM !== undefined
      ? Math.round(gpsFix.altitudeM)
      : route.minElevationM;

  // Compute sibling variations belonging to the active corridor
  const corridorSiblings = useMemo(() => {
    const groups = groupRoutesByCorridor(routes);
    const match = groups.find((g) => g.variants.some((v) => v.id === route.id));
    return match ? match.variants : [route];
  }, [routes, route]);

  const filteredRoutesForSelect = useMemo(() => {
    const q = routeSearchFilter.trim();
    if (!q) return routes;
    const matched = routes.filter((r) => r.id === route.id || matchesRouteQuery(r, q));
    return matched.length > 0 ? matched : [route];
  }, [routes, routeSearchFilter, route]);

  const groupedSelectOptions = useMemo(
    () => groupRoutesForSelect(filteredRoutesForSelect, lang),
    [filteredRoutesForSelect, lang]
  );

  useEffect(() => {
    void purgeLegacyOpaqueTileCache();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(BASEMAP_STORAGE_KEY, basemap);
    } catch {
      // ignore storage errors
    }
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.getCanvas().style.cursor = pickMode ? 'crosshair' : '';
  }, [pickMode, mapReady]);

  const nearbyVerified = useMemo(
    () => verifiedReports.filter((rep) => isReportNearRoute(rep, route)),
    [verifiedReports, route]
  );
  const nearbyPending = useMemo(
    () =>
      filterUnsyncedOrUnverifiedPending(pendingReports, verifiedReports).filter((rep) =>
        isReportNearRoute(rep, route)
      ),
    [pendingReports, verifiedReports, route]
  );
  const communityCount = nearbyVerified.length + nearbyPending.length;

  // Refresh breadcrumbs when tracking or GPS changes
  useEffect(() => {
    let active = true;
    const load = async () => {
      const list = await db.breadcrumbs.orderBy('timestamp').toArray();
      if (active) setBreadcrumbs(list);
    };
    void load();
    const id = window.setInterval(() => void load(), 4000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [isTracking, gpsFix?.timestamp]);

  useEffect(() => {
    if (mapContainerRef.current) relabelMap(mapContainerRef.current, lang);
  }, [lang]);

  // Clear cached/offline vector fallback flag when device regains connectivity
  useEffect(() => {
    const handleOnline = () => {
      vectorErrorsRef.current = 0;
      setVectorFallback(false);
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Initialize MapLibre once with zero-latency inline style + tight initial camera bounds
  useEffect(() => {
    const containerEl = mapContainerRef.current;
    if (!containerEl || mapRef.current) return;

    const initialBounds = computeTightRouteBounds(route.polyline, route.rescuePoints);
    const initialGrid = buildTacticalGridGeoJSON(initialBounds);
    const initialBasemap = basemapRef.current;
    const gazetteerData = buildKgGazetteerGeoJSON(MOUNTAIN_ROUTES);

    const map = createMap({
      container: containerEl,
      locale: mapLocale(langRef.current),
      bounds: initialBounds,
      fitBoundsOptions: {
        padding: FIT_BOUNDS_PADDING,
        maxZoom: 16.2
      },
      minZoom: 5,
      maxZoom: 18,
      attributionControl: false,
      style: buildMapStyle({
        lang: langRef.current,
        initialBasemap,
        initialGrid,
        initialRoutePolyline: route.polyline,
        initialNoTrail: route.noTrail,
        initialArrowsCoordinates: buildRouteArrows(route),
        gazetteerData
      })
    });
    if (!map) {
      setMapFailed(true);
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    // MapLibre opens the compact attribution on first render; on phones the expanded strip
    // covers the Crisp/Topo switch. Start collapsed: the (i) button still shows the credits.
    map.once('load', () => {
      const attrib = containerEl.querySelector('.maplibregl-ctrl-attrib');
      attrib?.classList.remove('maplibregl-compact-show');
      attrib?.removeAttribute('open');
    });

    // Interactive map handlers work immediately with inline style
    map.on('click', (e) => {
      if (!pickModeRef.current) return;
      setDraftCoords({
        lat: e.lngLat.lat,
        lon: e.lngLat.lng,
        elevationM: fallbackElevRef.current
      });
      setPickMode(false);
      setReportModalOpen(true);
    });

    map.on('click', 'rescue-points-circle', (e) => {
      if (pickModeRef.current) return;
      const feature = e.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      const coords = feature.geometry.coordinates as [number, number];
      const props = feature.properties as {
        id?: string;
        title?: string;
        note?: string;
        operatorInfo?: string;
        authorName?: string;
        elevationM?: number;
        sourceKind?: 'baseline' | 'verified' | 'pending';
        confirmations?: number;
        syncedToCloud?: boolean;
      };

      const communityT = tRef.current.community;
      const container = document.createElement('div');
      container.className = 'space-y-1.5 min-w-[180px] max-w-[240px]';

      const h = document.createElement('div');
      h.className = 'font-bold text-xs text-white';
      const popupUnit = langRef.current === 'en' ? 'm' : 'м';
      h.textContent = `${props.title ?? ''} (${props.elevationM ?? 0} ${popupUnit})`;
      container.appendChild(h);

      if (props.operatorInfo) {
        const op = document.createElement('div');
        op.className = 'text-xs font-semibold text-sky-300';
        op.textContent = props.operatorInfo;
        container.appendChild(op);
      }

      if (props.note) {
        const p = document.createElement('div');
        p.className = 'text-xs text-slate-300';
        p.textContent = props.note;
        container.appendChild(p);
      }

      if (props.authorName) {
        const auth = document.createElement('div');
        auth.className = 'text-xs text-slate-400';
        auth.textContent = props.authorName;
        container.appendChild(auth);
      }

      if (props.sourceKind === 'pending') {
        const badge = document.createElement('div');
        badge.className =
          'inline-flex items-center rounded-md bg-amber-500/15 ring-1 ring-amber-400/40 px-2 py-0.5 text-xs font-medium text-amber-200';
        badge.textContent = props.syncedToCloud
          ? communityT.pendingBadge
          : communityT.offlinePendingBadge;
        container.appendChild(badge);
      } else if (props.sourceKind === 'verified' && props.id) {
        const reportId = props.id;
        let count = Number(props.confirmations ?? 1);
        const footer = document.createElement('div');
        footer.className = 'pt-1.5 flex items-center justify-between gap-2';

        const badge = document.createElement('span');
        badge.className = 'text-xs font-medium tabular-nums text-emerald-300';
        badge.textContent = `✓ ${communityT.verifiedBadge} · +${count}`;
        footer.appendChild(badge);

        const alreadyConfirmed = getConfirmedSet().has(reportId);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = alreadyConfirmed;
        btn.className = alreadyConfirmed
          ? 'rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-300'
          : 'rounded-lg bg-sky-500 hover:bg-sky-400 px-2.5 py-1 text-xs font-semibold text-slate-950 cursor-pointer';
        btn.textContent = alreadyConfirmed ? communityT.confirmedBtn : communityT.confirmBtn;
        btn.onclick = () => {
          if (getConfirmedSet().has(reportId)) return;
          btn.disabled = true;
          void onConfirmRef.current(reportId).then((nextCount) => {
            if (nextCount !== null) {
              markConfirmedLocally(reportId);
              count = nextCount;
              badge.textContent = `✓ ${communityT.verifiedBadge} · +${count}`;
              btn.textContent = communityT.confirmedBtn;
              btn.className =
                'rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-slate-300';
            } else {
              btn.disabled = false;
            }
          });
        };
        footer.appendChild(btn);
        container.appendChild(footer);
      }

      new maplibregl.Popup({ offset: 12 }).setLngLat(coords).setDOMContent(container).addTo(map);
    });

    map.on('click', 'route-variants-line', (e) => {
      if (pickModeRef.current) return;
      const feature = e.features?.[0];
      const variantId = feature?.properties?.variantId as string | undefined;
      if (variantId) {
        onSelectRouteRef.current(variantId);
      }
    });

    map.on('mouseenter', 'route-variants-line', () => {
      if (!pickModeRef.current) {
        map.getCanvas().style.cursor = 'pointer';
      }
    });
    map.on('mouseleave', 'route-variants-line', () => {
      map.getCanvas().style.cursor = pickModeRef.current ? 'crosshair' : '';
    });

    map.on('mouseenter', 'rescue-points-circle', () => {
      if (!pickModeRef.current) {
        map.getCanvas().style.cursor = 'pointer';
      }
    });
    map.on('mouseleave', 'rescue-points-circle', () => {
      map.getCanvas().style.cursor = pickModeRef.current ? 'crosshair' : '';
    });

    // Auto-fallback from throttled OpenTopoMap tiles to crisp vector map, or to cached OSM raster offline
    map.on('error', (ev) => {
      const sourceId = (ev as { sourceId?: string }).sourceId;
      if (sourceId === 'opentopomap' && basemapRef.current === 'topo') {
        topoErrorsRef.current += 1;
        if (topoErrorsRef.current >= 3) {
          topoErrorsRef.current = 0;
          setBasemap('clean');
          setFallbackNotice(tRef.current.tileFallbackNotice);
          window.setTimeout(() => setFallbackNotice(null), 5000);
        }
      } else if (sourceId === 'openmaptiles' && basemapRef.current === 'clean') {
        vectorErrorsRef.current += 1;
        if (typeof navigator !== 'undefined' && (!navigator.onLine || vectorErrorsRef.current >= 4)) {
          setVectorFallback(true);
        }
      }
    });

    const canvas = map.getCanvas();
    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      map.resize();
      map.triggerRepaint();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.resize();
          })
        : null;
    resizeObserver?.observe(containerEl);

    mapRef.current = map;
    setMapReady(true);

    return () => {
      resizeObserver?.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      startMarkerRef.current?.remove();
      finishMarkerRef.current?.remove();
      startMarkerRef.current = null;
      finishMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // The map is created once; route changes are applied by the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toggle vector vs raster basemap visibility synchronously without blocking on streaming tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    topoErrorsRef.current = 0;

    applyBasemapVisibility(map, basemap, vectorFallback);
    map.triggerRepaint();
  }, [basemap, vectorFallback, mapReady]);

  // Switch map geographic labels dynamically when app language changes (КЫР / РУС / ENG)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    applyMapLanguage(map, lang);
    map.triggerRepaint();
  }, [lang, mapReady]);

  // Toggle Public OSM community GPS traces overlay visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('osm-gps-traces-layer')) {
      map.setLayoutProperty(
        'osm-gps-traces-layer',
        'visibility',
        showPublicGpsTraces ? 'visible' : 'none'
      );
      map.triggerRepaint();
    }
  }, [showPublicGpsTraces, mapReady]);

  // Sync route geometry, sibling variations, directional chevrons, grid, endpoint pills & camera fit
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const tightBounds = computeTightRouteBounds(route.polyline, route.rescuePoints);

    const gridSrc = map.getSource('tactical-grid-source') as maplibregl.GeoJSONSource | undefined;
    gridSrc?.setData(buildTacticalGridGeoJSON(tightBounds));

    const variantsSrc = map.getSource('route-variants-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    const siblingFeatures = corridorSiblings
      .filter((v) => v.id !== route.id)
      .map((v) => ({
        type: 'Feature' as const,
        properties: { variantId: v.id },
        geometry: {
          type: 'LineString' as const,
          coordinates: v.polyline
        }
      }));
    variantsSrc?.setData({
      type: 'FeatureCollection',
      features: siblingFeatures
    });

    const routeSrc = map.getSource('route-source') as maplibregl.GeoJSONSource | undefined;
    routeSrc?.setData(buildRouteGeoJSON(route.polyline, route.noTrail, 'trail'));

    const noTrailSrc = map.getSource('route-no-trail-source') as maplibregl.GeoJSONSource | undefined;
    noTrailSrc?.setData(buildRouteGeoJSON(route.polyline, route.noTrail, 'noTrail'));

    const arrowsSrc = map.getSource('route-arrows-source') as maplibregl.GeoJSONSource | undefined;
    arrowsSrc?.setData(buildArrowsGeoJSON(route));

    const endpointsSrc = map.getSource('route-endpoints-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    endpointsSrc?.setData(buildEndpointsGeoJSON(route.polyline));

    startMarkerRef.current?.remove();
    finishMarkerRef.current?.remove();
    startMarkerRef.current = null;
    finishMarkerRef.current = null;

    if (route.polyline.length >= 2) {
      const start = route.polyline[0];
      const finish = route.polyline[route.polyline.length - 1];
      const elevUnit = lang === 'en' ? 'm' : 'м';

      startMarkerRef.current = new maplibregl.Marker({
        element: buildEndpointElement(t.startMarker, route.minElevationM, '#10B981', elevUnit),
        anchor: 'top',
        offset: [0, 12]
      })
        .setLngLat(start)
        .addTo(map);
      // MapLibre labels every marker "Map marker"; ours show their own text, which then names them.
      startMarkerRef.current.getElement().removeAttribute('aria-label');

      finishMarkerRef.current = new maplibregl.Marker({
        element: buildEndpointElement(t.finishMarker, route.maxElevationM, '#FF5500', elevUnit),
        anchor: 'bottom',
        offset: [0, -12]
      })
        .setLngLat(finish)
        .addTo(map);
      finishMarkerRef.current.getElement().removeAttribute('aria-label');
    }

    if (fittedRouteIdRef.current !== route.id) {
      fittedRouteIdRef.current = route.id;
      map.fitBounds(tightBounds, {
        padding: FIT_BOUNDS_PADDING,
        maxZoom: 16.2,
        duration: 450
      });
    }
  }, [route, corridorSiblings, mapReady, lang, t.startMarker, t.finishMarker]);

  // Update rescue points layer (baseline + verified community + local pending)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource('rescue-points-source') as maplibregl.GeoJSONSource | undefined;
    const baselineFeatures = route.rescuePoints
      .filter((p) => visibleLayers[p.type])
      .map((p) => ({
        type: 'Feature' as const,
        properties: {
          id: p.id,
          title: p.name[lang],
          note: p.note[lang],
          elevationM: p.elevationM,
          color: LAYER_COLORS[p.type],
          strokeColor: '#080B0F',
          sourceKind: 'baseline'
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [p.lon, p.lat]
        }
      }));

    const verifiedFeatures = nearbyVerified
      .filter((p) => visibleLayers[p.type])
      .map((p) => ({
        type: 'Feature' as const,
        properties: {
          id: p.id,
          title: p.title,
          note: p.note,
          operatorInfo: p.operatorInfo,
          authorName: p.authorName,
          elevationM: p.elevationM,
          color: LAYER_COLORS[p.type],
          strokeColor: '#FFFFFF',
          sourceKind: 'verified',
          confirmations: p.confirmations
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [p.lon, p.lat]
        }
      }));

    const pendingFeatures = nearbyPending
      .filter((p) => visibleLayers[p.type])
      .map((p) => ({
        type: 'Feature' as const,
        properties: {
          id: p.id,
          title: p.title,
          note: p.note,
          operatorInfo: p.operatorInfo,
          authorName: p.authorName,
          elevationM: p.elevationM,
          color: LAYER_COLORS[p.type],
          strokeColor: '#F59E0B',
          sourceKind: 'pending',
          syncedToCloud: p.syncedToCloud
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [p.lon, p.lat]
        }
      }));

    src?.setData({
      type: 'FeatureCollection',
      features: [...baselineFeatures, ...verifiedFeatures, ...pendingFeatures]
    });
  }, [route, nearbyVerified, nearbyPending, visibleLayers, lang, mapReady]);

  // Update breadcrumbs layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource('breadcrumb-source') as maplibregl.GeoJSONSource | undefined;
    if (breadcrumbs.length < 2) {
      src?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    src?.setData({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: breadcrumbs.map((b) => [b.lon, b.lat])
      }
    });
  }, [breadcrumbs, mapReady]);

  // Update live user dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource('user-location-source') as maplibregl.GeoJSONSource | undefined;
    if (!gpsFix) {
      src?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    src?.setData({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Point',
        coordinates: [gpsFix.lon, gpsFix.lat]
      }
    });
  }, [gpsFix, mapReady]);

  const trailMetrics = useMemo(() => {
    if (!gpsFix) return null;
    const { distanceMeters, nearestPoint, noTrailHere } = trailPosition(
      { lat: gpsFix.lat, lon: gpsFix.lon },
      route.polyline,
      route.noTrail
    );
    const bearingBack = calculateBearing(gpsFix.lat, gpsFix.lon, nearestPoint[1], nearestPoint[0]);
    return {
      distanceMeters,
      noTrailHere,
      isOffTrail:
        !noTrailHere &&
        Number.isFinite(distanceMeters) &&
        effectiveTrailDistance(distanceMeters, gpsFix.accuracyM) > OFF_TRAIL_M,
      bearingBack
    };
  }, [gpsFix, route.polyline, route.noTrail]);

  // Walked so far (from the recorded track) and what is left to the finish (along the route)
  const hikeStats = useMemo(() => {
    const walked = breadcrumbs.length >= 2 ? summarizeBreadcrumbs(breadcrumbs) : null;
    let toFinish: { distanceM: number; hours: number } | null = null;
    if (gpsFix && route.polyline.length >= 2) {
      const progress = trackProgress({ lat: gpsFix.lat, lon: gpsFix.lon }, route.polyline);
      if (progress.offsetM <= MONITOR_RADIUS_M) {
        const loop = isLoopTrack(route.polyline);
        toFinish = {
          distanceM: Math.max(0, progress.totalM - progress.alongM),
          hours: estimateHoursToFinish(progress, route.estimatedHours, loop)
        };
      }
    }
    return walked || toFinish ? { walked, toFinish } : null;
  }, [breadcrumbs, gpsFix, route.polyline, route.estimatedHours]);

  const formatHours = (h: number) => {
    const totalMin = Math.max(1, Math.round(h * 60));
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    const hUnit = lang === 'en' ? 'h' : lang === 'ky' ? 'саат' : 'ч';
    const mUnit = lang === 'en' ? 'min' : lang === 'ky' ? 'мүн' : 'мин';
    return hh > 0 ? `${hh} ${hUnit} ${mm} ${mUnit}` : `${mm} ${mUnit}`;
  };

  const showOffTrailAlert = Boolean(
    trailMetrics?.isOffTrail &&
      (isTracking || gpsFix?.simulated || (trailMetrics && trailMetrics.distanceMeters <= 5000))
  );

  // Vibration + system notification for leaving the trail live in useTrailSafety (App level),
  // so they also work on other tabs and with the screen off.

  const clearTrack = async () => {
    await db.breadcrumbs.clear();
    setBreadcrumbs([]);
  };

  const [gpxSaved, setGpxSaved] = useState(false);

  // The recorded track as a GPX file, prepared ahead so "Share" opens the share sheet straight
  // from the tap (browsers refuse sharing after an await).
  const trackFile = useMemo(() => {
    if (breadcrumbs.length < 2) return null;
    const xml = exportBreadcrumbsToGpx(breadcrumbs, `${route.name[lang]} — AlaToo Guard`);
    const day = new Date(breadcrumbs[0].timestamp).toISOString().slice(0, 10);
    return new File([xml], `alatoo-${route.id}-${day}.gpx`, { type: 'application/gpx+xml' });
  }, [breadcrumbs, route.id, route.name, lang]);
  const canShareTrack = useMemo(() => (trackFile ? canShareFile(trackFile) : false), [trackFile]);

  const handleShareTrack = () => {
    if (trackFile) void shareFile(trackFile, route.name[lang]);
  };

  const handleExportGpx = async () => {
    if (breadcrumbs.length < 2) return;
    const xml = exportBreadcrumbsToGpx(breadcrumbs, `${route.name.en} — Track`);
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    // Browser: download. Android app: Documents/AlaTooGuard (WebView ignores blob downloads).
    const result = await saveFile(blob, `alatoo-${route.id}-track.gpx`, route.name[lang]);
    if (result === 'saved') {
      setGpxSaved(true);
      window.setTimeout(() => setGpxSaved(false), 2500);
    }
  };

  const fitToRoute = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const tightBounds = computeTightRouteBounds(route.polyline, route.rescuePoints);
    map.fitBounds(tightBounds, {
      padding: FIT_BOUNDS_PADDING,
      maxZoom: 16.2,
      duration: 450
    });
  }, [route]);

  const centerOnUser = () => {
    const map = mapRef.current;
    if (!map) return;
    if (gpsFix) {
      map.flyTo({ center: [gpsFix.lon, gpsFix.lat], zoom: 15, duration: 500 });
    } else {
      fitToRoute();
    }
  };

  const applySimPreset = (preset: 'trailhead' | 'offtrail' | 'summit') => {
    if (preset === 'trailhead') {
      onSetSimFix({
        lat: route.trailhead.lat,
        lon: route.trailhead.lon,
        altitudeM: route.minElevationM,
        accuracyM: 6,
        timestamp: Date.now(),
        simulated: true
      });
      mapRef.current?.flyTo({
        center: [route.trailhead.lon, route.trailhead.lat],
        zoom: 15,
        duration: 400
      });
    } else if (preset === 'offtrail') {
      const mid = route.polyline[Math.floor(route.polyline.length / 2)];
      // Test 4 orthogonal ~240m offsets and pick the one genuinely farthest from all trail switchbacks
      const candidates = [
        [mid[1] + 0.0022, mid[0]],
        [mid[1] - 0.0022, mid[0]],
        [mid[1], mid[0] + 0.0028],
        [mid[1], mid[0] - 0.0028]
      ];
      let bestLat = mid[1] + 0.0022;
      let bestLon = mid[0] - 0.0018;
      let maxDist = -1;
      for (const [cLat, cLon] of candidates) {
        const d = distanceToPolylineMeters({ lat: cLat, lon: cLon }, route.polyline).distanceMeters;
        if (d > maxDist) {
          maxDist = d;
          bestLat = cLat;
          bestLon = cLon;
        }
      }
      onSetSimFix({
        lat: bestLat,
        lon: bestLon,
        altitudeM: Math.round((route.minElevationM + route.maxElevationM) / 2),
        accuracyM: 8,
        timestamp: Date.now(),
        simulated: true
      });
      mapRef.current?.flyTo({ center: [bestLon, bestLat], zoom: 15, duration: 400 });
    } else {
      onSetSimFix({
        lat: route.summit.lat,
        lon: route.summit.lon,
        altitudeM: route.maxElevationM,
        accuracyM: 7,
        timestamp: Date.now(),
        simulated: true
      });
      mapRef.current?.flyTo({
        center: [route.summit.lon, route.summit.lat],
        zoom: 15,
        duration: 400
      });
    }
  };

  const openReportModal = () => {
    const initial = gpsFix
      ? {
          lat: gpsFix.lat,
          lon: gpsFix.lon,
          elevationM: gpsFix.altitudeM !== null ? Math.round(gpsFix.altitudeM) : route.minElevationM
        }
      : {
          lat: route.trailhead.lat,
          lon: route.trailhead.lon,
          elevationM: route.minElevationM
        };
    setDraftCoords(initial);
    setModalDraft(undefined);
    setPickMode(false);
    setReportModalOpen(true);
  };

  const handleModalSubmit = async (draft: ReportDraftPayload) => {
    const res = await onCreateReport(draft);
    setReportModalOpen(false);
    setModalDraft(undefined);
    setReportToast(
      res.rateLimited
        ? t.community.toastRateLimited
        : res.synced
          ? t.community.toastSentModeration
          : t.community.toastQueuedOffline
    );
    window.setTimeout(() => setReportToast(null), 6000);
  };

  return (
    <div className="space-y-3 pb-6">
      {reportModalOpen && (
        <ReportPointModal
          t={t}
          initialCoords={draftCoords}
          initialDraft={modalDraft}
          onRequestPickOnMap={
            mapFailed
              ? null
              : (currentDraft) => {
                  setModalDraft(currentDraft);
                  setReportModalOpen(false);
                  setPickMode(true);
                }
          }
          onUseGps={
            gpsFix
              ? () => ({
                  lat: gpsFix.lat,
                  lon: gpsFix.lon,
                  elevationM:
                    gpsFix.altitudeM !== null ? Math.round(gpsFix.altitudeM) : route.minElevationM
                })
              : null
          }
          onSubmit={handleModalSubmit}
          onClose={() => {
            setReportModalOpen(false);
            setModalDraft(undefined);
          }}
        />
      )}

      <h1 className="sr-only">
        {t.selectRoute}: {route.name[lang]}
      </h1>

      {/* Quick Search + Grouped Route Selector */}
      <div className="space-y-2">
        <div className="grid grid-cols-[125px_minmax(0,1fr)] sm:grid-cols-[170px_minmax(0,1fr)] gap-2">
          <div className="relative min-w-0">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={routeSearchFilter}
              onChange={(e) => setRouteSearchFilter(e.target.value)}
              placeholder={t.routeFilterPlaceholder}
              aria-label={t.routeFilterPlaceholder}
              className="field-input w-full min-h-11 pl-8 pr-2 text-xs"
            />
          </div>

          <select
            value={route.id}
            onChange={(e) => onSelectRoute(e.target.value)}
            aria-label={t.selectRoute}
            className="field-input w-full min-w-0 min-h-11 px-3 font-medium truncate"
          >
            {groupedSelectOptions.map((grp) => (
              <optgroup key={grp.regionCode} label={grp.label}>
                {grp.items.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name[lang]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Corridor Variations Bar on Map */}
        {corridorSiblings.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain no-scrollbar pb-0.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 shrink-0 pr-0.5">
              <GitBranch className="w-3.5 h-3.5 text-sky-400" />
              <span>
                {t.variantsBarLabel} ({corridorSiblings.length}):
              </span>
            </span>
            {corridorSiblings.map((variant, idx) => {
              const activeVar = variant.id === route.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={activeVar}
                  onClick={() => onSelectRoute(variant.id)}
                  className={`btn-tactile tap-target min-h-9 shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium tabular-nums inline-flex items-center gap-1.5 cursor-pointer ${
                    activeVar
                      ? 'bg-[#FF5500]/20 ring-1 ring-inset ring-[#FF5500]/70 text-white font-semibold'
                      : 'bg-surface ring-1 ring-inset ring-white/[0.08] text-slate-300 hover:text-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      activeVar ? 'bg-[#FF5500]' : 'bg-sky-400'
                    }`}
                  />
                  <span>{getVariantDisplayLabel(variant, idx, lang)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {reportToast && (
        <div className="rounded-xl bg-emerald-500/12 ring-1 ring-emerald-500/30 px-3.5 py-2.5 text-xs font-medium text-emerald-200 flex items-center justify-between gap-2">
          <span>{reportToast}</span>
          <button
            type="button"
            onClick={() => setReportToast(null)}
            aria-label={tSafety.dismiss}
            className="text-emerald-300 hover:text-white cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {fallbackNotice && (
        <div className="rounded-xl bg-amber-500/12 ring-1 ring-amber-500/30 px-3.5 py-2 text-xs font-medium text-amber-200 flex items-center justify-between gap-2">
          <span>{fallbackNotice}</span>
          <button
            type="button"
            onClick={() => setFallbackNotice(null)}
            aria-label={tSafety.dismiss}
            className="text-amber-300 hover:text-white cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {simFix && (
        <div className="rounded-xl bg-amber-500/15 ring-1 ring-amber-500/35 px-3.5 py-2 text-xs font-medium text-amber-200 flex items-center justify-between gap-2">
          <span>[{t.simulatedBadge}]</span>
          <button
            type="button"
            onClick={() => onSetSimFix(null)}
            className="underline underline-offset-4 text-amber-100 cursor-pointer"
          >
            {t.simDisable}
          </button>
        </div>
      )}

      {isNativeApp() && isTracking && (
        <div className="rounded-xl bg-emerald-500/12 ring-1 ring-emerald-500/30 px-3.5 py-2 text-xs font-medium text-emerald-300">
          {t.bgGpsActiveBadge}
        </div>
      )}
      {isTracking && <BackgroundGpsHint t={tSafety} />}

      {showOffTrailAlert && trailMetrics && (
        <div className="rounded-xl bg-[#FF3B30]/15 ring-1 ring-[#FF3B30]/60 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-danger shrink-0" />
            <div>
              <div className="text-sm font-semibold text-white">{t.offTrailAlert}</div>
              <div className="text-xs text-red-200 mt-0.5">
                {t.backToTrail}:{' '}
                <span className="font-mono font-semibold tabular-nums">
                  {formatDistance(trailMetrics.distanceMeters, lang)} ·{' '}
                  {Math.round(trailMetrics.bearingBack)}° (
                  {bearingToCardinal(trailMetrics.bearingBack, lang)})
                </span>
              </div>
            </div>
          </div>
          <Navigation
            className="w-5 h-5 text-amber-300 shrink-0"
            style={{ transform: `rotate(${trailMetrics.bearingBack}deg)` }}
          />
        </div>
      )}

      {trailMetrics?.noTrailHere && (
        <div className="rounded-xl bg-amber-500/12 ring-1 ring-amber-400/40 p-3.5 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-white">{tSafety.noTrailTitle}</div>
            <div className="text-xs text-amber-100 mt-0.5">{tSafety.noTrailBody}</div>
          </div>
        </div>
      )}

      {/* Map container */}
      <div className="relative h-[max(20rem,calc(100svh-19.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] lg:h-[max(31rem,calc(100svh-18rem))] w-full rounded-2xl overflow-hidden ring-1 ring-white/[0.08] bg-[#0B1219]">
        <div ref={mapContainerRef} className={mapFailed ? 'hidden' : 'w-full h-full'} />
        {mapFailed && (
          <div className="on-dark h-full">
            <MapUnavailable title={t.noMapTitle} body={`${t.noMapBody} ${t.noMapSketch}`}>
              <TrackSketch
                route={route}
                user={
                  gpsFix && trailMetrics && trailMetrics.distanceMeters <= MONITOR_RADIUS_M
                    ? [gpsFix.lon, gpsFix.lat]
                    : null
                }
                label={t.sketchLabel}
              />
            </MapUnavailable>
          </div>
        )}

        {/* Controls of the map: nothing to control without it */}
        {!mapFailed && (
          <>
            <div className="on-dark absolute right-2.5 top-[142px] flex flex-col overflow-hidden rounded bg-surface/90 ring-1 ring-white/[0.1] shadow-lg">
              <button
                type="button"
                onClick={centerOnUser}
                aria-label={t.centerOnMe}
                title={t.centerOnMe}
                className="grid h-11 w-10 cursor-pointer place-items-center text-sky-400 hover:bg-white/10"
              >
                <Crosshair className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={fitToRoute}
                aria-label={t.fitRoute}
                title={t.fitRoute}
                className="grid h-11 w-10 cursor-pointer place-items-center border-t border-white/[0.1] text-[#ff7a33] hover:bg-white/10"
              >
                <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>

            {/* Translucent Glass Layer Filter Chips */}
            <div className="on-dark absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 max-w-[76%]">
              {(['signal', 'shelter', 'water', 'hazard'] as RescuePointType[]).map((type) => {
                const active = visibleLayers[type];
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setVisibleLayers((prev) => ({ ...prev, [type]: !prev[type] }))}
                    className={`btn-tactile tap-target min-h-8 rounded-full px-2.5 py-1 text-xs font-medium backdrop-blur-md flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-canvas/82 text-white ring-1 ring-white/[0.14]'
                        : 'bg-canvas/55 text-slate-400 ring-1 ring-white/[0.05] opacity-75'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: LAYER_COLORS[type] }}
                    />
                    <span>{t.layers[type]}</span>
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={showPublicGpsTraces}
                onClick={() => setShowPublicGpsTraces((v) => !v)}
                className={`btn-tactile tap-target min-h-8 rounded-full px-2.5 py-1 text-xs font-medium backdrop-blur-md flex items-center gap-1.5 cursor-pointer ${
                  showPublicGpsTraces
                    ? 'bg-canvas/86 text-cyan-200 ring-1 ring-cyan-400/50'
                    : 'bg-canvas/55 text-slate-400 ring-1 ring-white/[0.05] opacity-80'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: '#22D3EE' }}
                />
                <span>{t.publicGpsTracesChip}</span>
              </button>
            </div>

            {/* Basemap segmented pill (Crisp / Topo) */}
            {!pickMode && (
              <div
                role="group"
                aria-label={t.basemapLabel}
                className="on-dark absolute bottom-3 left-2.5 inline-flex rounded-xl bg-canvas/85 backdrop-blur-md ring-1 ring-white/[0.12] p-0.5 text-xs font-medium shadow-lg"
              >
                <button
                  type="button"
                  aria-pressed={basemap === 'clean'}
                  onClick={() => {
                    vectorErrorsRef.current = 0;
                    if (typeof navigator === 'undefined' || navigator.onLine) {
                      setVectorFallback(false);
                    }
                    setBasemap('clean');
                  }}
                  className={`btn-tactile tap-target min-h-8 px-3 rounded-lg cursor-pointer ${
                    basemap === 'clean'
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.basemapClean}
                </button>
                <button
                  type="button"
                  aria-pressed={basemap === 'topo'}
                  onClick={() => setBasemap('topo')}
                  className={`btn-tactile tap-target min-h-8 px-3 rounded-lg cursor-pointer ${
                    basemap === 'topo'
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.basemapTopo}
                </button>
              </div>
            )}

            {pickMode && (
              <div className="on-dark absolute bottom-3 inset-x-3 rounded-xl bg-canvas/92 backdrop-blur-md ring-1 ring-sky-400/50 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-xl">
                <span className="text-xs font-medium text-sky-100">{t.community.pickingBanner}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPickMode(false);
                    setReportModalOpen(true);
                  }}
                  className="btn-tactile rounded-lg bg-white/[0.1] px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  {t.community.cancelPick}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* GPS & Backtrack Deck */}
      <div className="surface-card p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onToggleTracking}
            className={`btn-tactile flex-1 sm:flex-none sm:min-w-56 min-h-11 rounded-xl px-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
              isTracking
                ? 'on-dark bg-[#FF3B30] hover:bg-[#e5352b] text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            {isTracking ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isTracking ? t.stopTracking : t.startTracking}</span>
          </button>

          <button
            type="button"
            onClick={openReportModal}
            className="btn-tactile min-h-11 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 ring-1 ring-inset ring-sky-400/30 px-3 text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer"
          >
            <MapPinPlus className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>{t.community.addPointBtn}</span>
            {communityCount > 0 && (
              <span className="rounded-full bg-sky-400/20 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-sky-200">
                {communityCount}
              </span>
            )}
          </button>

          {breadcrumbs.length > 0 && (
            <button
              type="button"
              onClick={() => void clearTrack()}
              className="btn-tactile hover-surface min-h-11 rounded-xl bg-white/[0.05] ring-1 ring-inset ring-white/[0.09] px-3 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-slate-400" />
              <span>{t.clearTrack}</span>
            </button>
          )}

          {breadcrumbs.length >= 2 && (
            <button
              type="button"
              onClick={() => void handleExportGpx()}
              className="btn-tactile min-h-11 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 ring-1 ring-inset ring-sky-400/30 px-3 text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              {gpxSaved ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Download className="w-3.5 h-3.5 text-sky-400" />
              )}
              <span>{gpxSaved ? t.gpxSaved : t.exportGpx}</span>
            </button>
          )}

          {canShareTrack && (
            <button
              type="button"
              onClick={handleShareTrack}
              className="btn-tactile min-h-11 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 ring-1 ring-inset ring-sky-400/30 px-3 text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-sky-400" />
              <span>{t.shareTrack}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-300">
            {gpsFix ? (
              <span className="font-mono tabular-nums text-emerald-300">
                {gpsFix.lat.toFixed(5)}, {gpsFix.lon.toFixed(5)}
                {gpsFix.altitudeM !== null
                  ? ` · ${Math.round(gpsFix.altitudeM)} ${lang === 'en' ? 'm' : 'м'}`
                  : ''}
              </span>
            ) : gpsError ? (
              <span className="text-amber-300">{t.gpsError}</span>
            ) : (
              <span className="text-slate-400">{t.gpsWaiting}</span>
            )}
          </div>
          <div className="text-slate-400 tabular-nums">
            {t.pointsRecorded}:{' '}
            <span className="font-mono font-semibold text-white">{breadcrumbs.length}</span>
          </div>
        </div>

        {(isTracking || hikeStats) && (
          <CheckInShare fix={gpsFix} routeName={route.name[lang]} lang={lang} t={tSafety} />
        )}

        {gpsFix && (isTracking || hikeStats) && (
          <BackToStart
            fix={gpsFix}
            trackStart={breadcrumbs.length > 0 ? { lat: breadcrumbs[0].lat, lon: breadcrumbs[0].lon } : null}
            trailhead={route.trailhead}
            lang={lang}
            t={tSafety}
          />
        )}

        {hikeStats && (
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2">
              <div className="text-slate-400">{t.statWalked}</div>
              <div className="font-semibold text-white tabular-nums mt-0.5">
                {hikeStats.walked ? formatDistance(hikeStats.walked.distanceM, lang) : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2">
              <div className="text-slate-400">{t.statClimb}</div>
              <div className="font-semibold text-white tabular-nums mt-0.5">
                {hikeStats.walked ? `+${hikeStats.walked.gainM} ${lang === 'en' ? 'm' : 'м'}` : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-white/[0.04] ring-1 ring-inset ring-white/[0.06] px-2.5 py-2">
              <div className="text-slate-400">{t.statToFinish}</div>
              <div className="font-semibold text-white tabular-nums mt-0.5">
                {hikeStats.toFinish ? formatDistance(hikeStats.toFinish.distanceM, lang) : '—'}
              </div>
              {hikeStats.toFinish && hikeStats.toFinish.distanceM > 50 && (
                <div className="text-xs text-slate-400 tabular-nums">~{formatHours(hikeStats.toFinish.hours)}</div>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={ecoMode}
          onClick={onToggleEcoMode}
          className="surface-inset w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-white">{t.ecoMode}</div>
              <div className="text-xs text-slate-400">{isNativeApp() ? t.ecoDescNative : t.ecoDesc}</div>
            </div>
          </div>
          <span
            aria-hidden="true"
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
              ecoMode ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
          >
            <span
              className={`on-dark inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
                ecoMode ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>

      {/* Collapsible Indoor GPS Simulator: dev builds or ?gpsdebug only, so real users can
          never end up sending simulated coordinates in an SOS SMS. */}
      {GPS_SIMULATOR_ENABLED && (
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          aria-expanded={simOpen}
          onClick={() => setSimOpen((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span>{t.simTitle}</span>
          {simOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {simOpen && (
          <div className="px-4 pb-3.5 pt-0.5 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => applySimPreset('trailhead')}
              className="btn-tactile hover-surface min-h-10 rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] text-xs font-medium text-slate-200 px-2 cursor-pointer"
            >
              {t.simTrailhead}
            </button>
            <button
              type="button"
              onClick={() => applySimPreset('offtrail')}
              className="btn-tactile min-h-10 rounded-lg bg-[#FF3B30]/15 hover:bg-[#FF3B30]/25 ring-1 ring-inset ring-[#FF3B30]/35 text-xs font-medium text-red-200 px-2 cursor-pointer"
            >
              {t.simOffTrail}
            </button>
            <button
              type="button"
              onClick={() => applySimPreset('summit')}
              className="btn-tactile hover-surface min-h-10 rounded-lg bg-white/[0.05] ring-1 ring-inset ring-white/[0.08] text-xs font-medium text-slate-200 px-2 cursor-pointer"
            >
              {t.simSummit}
            </button>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
