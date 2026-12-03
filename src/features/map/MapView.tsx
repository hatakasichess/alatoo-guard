import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import {
  AlertTriangle,
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Download,
  MapPinPlus,
  Navigation,
  Play,
  Square,
  Trash2,
  X
} from 'lucide-react';
import { ReportPointModal, type ReportDraftPayload } from '../../components/ReportPointModal';
import {
  type MountainRoute,
  type RescuePointType
} from '../../data/routes';
import {
  db,
  type BreadcrumbRecord,
  type CommunityReportRecord,
  type PendingReportRecord
} from '../../db/database';
import type { TranslationDict } from '../../i18n/translations';
import { isNativeApp } from '../../services/nativeGps';
import type { LiveGpsFix } from '../../types/gps';
import {
  bearingToCardinal,
  calculateBearing,
  distanceToPolylineMeters,
  formatDistance,
  type Language
} from '../../utils/geo';
import { exportBreadcrumbsToGpx } from '../../utils/gpx';
import { filterUnsyncedOrUnverifiedPending, isReportNearRoute } from '../../utils/reports';

const CONFIRMED_REPORTS_KEY = 'alatoo_confirmed_reports_v1';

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

interface MapViewProps {
  lang: Language;
  t: TranslationDict['map'];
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
  const [mapReady, setMapReady] = useState(false);

  const [visibleLayers, setVisibleLayers] = useState<Record<RescuePointType, boolean>>({
    signal: true,
    shelter: true,
    water: true,
    hazard: true
  });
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
  const onConfirmRef = useRef(onConfirmReport);
  const tRef = useRef(t);
  const fallbackElevRef = useRef(route.minElevationM);

  pickModeRef.current = pickMode;
  onConfirmRef.current = onConfirmReport;
  tRef.current = t;
  fallbackElevRef.current =
    gpsFix?.altitudeM !== null && gpsFix?.altitudeM !== undefined
      ? Math.round(gpsFix.altitudeM)
      : route.minElevationM;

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

  // Refresh breadcrumbs when tracking or route changes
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

  // Initialize MapLibre once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: {
        version: 8,
        sources: {
          opentopomap: {
            type: 'raster',
            tiles: [
              'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
              'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
              'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'
            ],
            tileSize: 256,
            maxzoom: 16,
            attribution: '© OpenTopoMap (CC-BY-SA) • © OpenStreetMap'
          }
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#0B0F14' }
          },
          {
            id: 'topo-tiles',
            type: 'raster',
            source: 'opentopomap',
            paint: { 'raster-opacity': 0.92 }
          }
        ]
      },
      center: [route.trailhead.lon, route.trailhead.lat],
      zoom: 12.5
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');

    map.on('load', () => {
      map.addSource('route-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route-source',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#38BDF8',
          'line-width': 4,
          'line-opacity': 0.9
        }
      });

      map.addSource('route-endpoints-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'route-endpoints-circle',
        type: 'circle',
        source: 'route-endpoints-source',
        paint: {
          'circle-radius': 10,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF'
        }
      });
      map.addLayer({
        id: 'route-endpoints-label',
        type: 'symbol',
        source: 'route-endpoints-source',
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 11,
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold']
        },
        paint: {
          'text-color': '#FFFFFF'
        }
      });

      map.addSource('breadcrumb-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'breadcrumb-line',
        type: 'line',
        source: 'breadcrumb-source',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#FFD60A',
          'line-width': 3.5,
          'line-dasharray': [2, 1.5]
        }
      });

      map.addSource('rescue-points-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'rescue-points-circle',
        type: 'circle',
        source: 'rescue-points-source',
        paint: {
          'circle-radius': 8,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': ['coalesce', ['get', 'strokeColor'], '#0B0F14']
        }
      });

      map.addSource('user-location-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });
      map.addLayer({
        id: 'user-location-halo',
        type: 'circle',
        source: 'user-location-source',
        paint: {
          'circle-radius': 14,
          'circle-color': '#38BDF8',
          'circle-opacity': 0.25
        }
      });
      map.addLayer({
        id: 'user-location-dot',
        type: 'circle',
        source: 'user-location-source',
        paint: {
          'circle-radius': 7,
          'circle-color': '#FFFFFF',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#0284C7'
        }
      });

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
        h.textContent = `${props.title ?? ''} (${props.elevationM ?? 0} м)`;
        container.appendChild(h);

        if (props.operatorInfo) {
          const op = document.createElement('div');
          op.className = 'text-[11px] font-semibold text-sky-300';
          op.textContent = props.operatorInfo;
          container.appendChild(op);
        }

        if (props.note) {
          const p = document.createElement('div');
          p.className = 'text-[11px] text-slate-300';
          p.textContent = props.note;
          container.appendChild(p);
        }

        if (props.authorName) {
          const auth = document.createElement('div');
          auth.className = 'text-[10px] text-slate-400';
          auth.textContent = props.authorName;
          container.appendChild(auth);
        }

        if (props.sourceKind === 'pending') {
          const badge = document.createElement('div');
          badge.className =
            'inline-block rounded-md bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-bold text-amber-200';
          badge.textContent = props.syncedToCloud
            ? communityT.pendingBadge
            : communityT.offlinePendingBadge;
          container.appendChild(badge);
        } else if (props.sourceKind === 'verified' && props.id) {
          const reportId = props.id;
          let count = Number(props.confirmations ?? 1);
          const footer = document.createElement('div');
          footer.className = 'pt-1 flex items-center justify-between gap-2';

          const badge = document.createElement('span');
          badge.className = 'text-[10px] font-bold text-emerald-300';
          badge.textContent = `${communityT.verifiedBadge} • 👍 ${count}`;
          footer.appendChild(badge);

          const alreadyConfirmed = getConfirmedSet().has(reportId);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = alreadyConfirmed;
          btn.className = alreadyConfirmed
            ? 'rounded-lg bg-slate-700 px-2 py-1 text-[10px] font-bold text-slate-300'
            : 'rounded-lg bg-sky-600 hover:bg-sky-500 px-2 py-1 text-[10px] font-bold text-white cursor-pointer';
          btn.textContent = alreadyConfirmed ? communityT.confirmedBtn : communityT.confirmBtn;
          btn.onclick = () => {
            if (getConfirmedSet().has(reportId)) return;
            btn.disabled = true;
            void onConfirmRef.current(reportId).then((nextCount) => {
              if (nextCount !== null) {
                markConfirmedLocally(reportId);
                count = nextCount;
                badge.textContent = `${communityT.verifiedBadge} • 👍 ${count}`;
                btn.textContent = communityT.confirmedBtn;
                btn.className =
                  'rounded-lg bg-slate-700 px-2 py-1 text-[10px] font-bold text-slate-300';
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

      map.on('mouseenter', 'rescue-points-circle', () => {
        if (!pickModeRef.current) {
          map.getCanvas().style.cursor = 'pointer';
        }
      });
      map.on('mouseleave', 'rescue-points-circle', () => {
        map.getCanvas().style.cursor = pickModeRef.current ? 'crosshair' : '';
      });

      setMapReady(true);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Update route geometry & fit bounds on route change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const routeSrc = map.getSource('route-source') as maplibregl.GeoJSONSource | undefined;
    routeSrc?.setData({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: route.polyline
      }
    });

    const endpointsSrc = map.getSource('route-endpoints-source') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (route.polyline.length >= 2) {
      const start = route.polyline[0];
      const finish = route.polyline[route.polyline.length - 1];
      endpointsSrc?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { label: 'S', color: '#16A34A' },
            geometry: { type: 'Point', coordinates: start }
          },
          {
            type: 'Feature',
            properties: { label: 'F', color: '#DC2626' },
            geometry: { type: 'Point', coordinates: finish }
          }
        ]
      });
    } else {
      endpointsSrc?.setData({ type: 'FeatureCollection', features: [] });
    }

    map.fitBounds(
      [
        [route.bbox[0], route.bbox[1]],
        [route.bbox[2], route.bbox[3]]
      ],
      { padding: 32, duration: 500 }
    );
  }, [route, mapReady]);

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
          strokeColor: '#0B0F14',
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
    const { distanceMeters, nearestPoint } = distanceToPolylineMeters(
      { lat: gpsFix.lat, lon: gpsFix.lon },
      route.polyline
    );
    const bearingBack = calculateBearing(gpsFix.lat, gpsFix.lon, nearestPoint[1], nearestPoint[0]);
    return {
      distanceMeters,
      isOffTrail: distanceMeters > 100,
      bearingBack
    };
  }, [gpsFix, route.polyline]);

  // Trigger subtle haptic alert if user drifts off-trail while tracking
  const lastAlertRef = useRef<number>(0);
  useEffect(() => {
    if (isTracking && trailMetrics?.isOffTrail && Date.now() - lastAlertRef.current > 20000) {
      lastAlertRef.current = Date.now();
      if ('vibrate' in navigator) {
        navigator.vibrate([150, 80, 150]);
      }
    }
  }, [isTracking, trailMetrics?.isOffTrail]);

  const clearTrack = async () => {
    await db.breadcrumbs.clear();
    setBreadcrumbs([]);
  };

  const handleExportGpx = () => {
    if (breadcrumbs.length < 2) return;
    const xml = exportBreadcrumbsToGpx(breadcrumbs, `${route.name.en} — Track`);
    const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alatoo-${route.id}-track.gpx`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const centerOnUser = () => {
    const map = mapRef.current;
    if (!map) return;
    if (gpsFix) {
      map.flyTo({ center: [gpsFix.lon, gpsFix.lat], zoom: 14.5, duration: 500 });
    } else {
      map.flyTo({ center: [route.trailhead.lon, route.trailhead.lat], zoom: 13, duration: 500 });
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
        zoom: 14,
        duration: 400
      });
    } else if (preset === 'offtrail') {
      const mid = route.polyline[Math.floor(route.polyline.length / 2)];
      // ~220m north-west off trail
      const offLat = mid[1] + 0.002;
      const offLon = mid[0] - 0.0015;
      onSetSimFix({
        lat: offLat,
        lon: offLon,
        altitudeM: Math.round((route.minElevationM + route.maxElevationM) / 2),
        accuracyM: 8,
        timestamp: Date.now(),
        simulated: true
      });
      mapRef.current?.flyTo({ center: [offLon, offLat], zoom: 14.5, duration: 400 });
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
        zoom: 14,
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
          onRequestPickOnMap={(currentDraft) => {
            setModalDraft(currentDraft);
            setReportModalOpen(false);
            setPickMode(true);
          }}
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

      {/* Route selector + action buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select
          value={route.id}
          onChange={(e) => onSelectRoute(e.target.value)}
          aria-label={t.selectRoute}
          className="flex-1 min-w-[180px] min-h-11 rounded-xl bg-[#131A22] border border-slate-700 px-3 text-sm font-semibold text-white focus:outline-none focus:border-sky-500"
        >
          {routes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name[lang]}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openReportModal}
            className="min-h-11 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 px-3 text-xs font-bold text-sky-200 flex items-center gap-1.5 cursor-pointer"
          >
            <MapPinPlus className="w-4 h-4 text-sky-400" />
            <span>{t.community.addPointBtn}</span>
            {communityCount > 0 && (
              <span className="rounded-full bg-sky-500/30 px-1.5 py-0.5 text-[10px] font-black text-white">
                {communityCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={centerOnUser}
            className="min-h-11 rounded-xl bg-[#131A22] border border-slate-700 px-3 text-xs font-bold text-slate-200 flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-sky-400" />
            {t.centerOnMe}
          </button>
        </div>
      </div>

      {reportToast && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
          <span>{reportToast}</span>
          <button
            type="button"
            onClick={() => setReportToast(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {simFix && (
        <div className="rounded-xl bg-amber-500/20 border border-amber-500/50 px-3 py-2 text-xs font-bold text-amber-200 flex items-center justify-between">
          <span>[{t.simulatedBadge}]</span>
          <button
            type="button"
            onClick={() => onSetSimFix(null)}
            className="underline text-amber-100 cursor-pointer"
          >
            Disable
          </button>
        </div>
      )}

      {isNativeApp() && isTracking && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-3 py-2 text-xs font-bold text-emerald-300">
          {t.bgGpsActiveBadge}
        </div>
      )}

      {trailMetrics?.isOffTrail && (
        <div className="rounded-xl bg-red-600/25 border-2 border-[#FF3B30] p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-6 h-6 text-[#FF3B30] shrink-0 animate-pulse" />
            <div>
              <div className="text-sm font-black text-white">{t.offTrailAlert}</div>
              <div className="text-xs text-red-200">
                {t.backToTrail}:{' '}
                <span className="font-bold">
                  {formatDistance(trailMetrics.distanceMeters, lang)} •{' '}
                  {Math.round(trailMetrics.bearingBack)}° (
                  {bearingToCardinal(trailMetrics.bearingBack, lang)})
                </span>
              </div>
            </div>
          </div>
          <Navigation
            className="w-6 h-6 text-amber-300 shrink-0"
            style={{ transform: `rotate(${trailMetrics.bearingBack}deg)` }}
          />
        </div>
      )}

      {/* Map container */}
      <div className="relative h-[360px] sm:h-[420px] w-full rounded-2xl overflow-hidden border border-slate-800 bg-[#0B0F14]">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* Layer filter pills */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 max-w-[78%]">
          {(['signal', 'shelter', 'water', 'hazard'] as RescuePointType[]).map((type) => {
            const active = visibleLayers[type];
            return (
              <button
                key={type}
                type="button"
                onClick={() => setVisibleLayers((prev) => ({ ...prev, [type]: !prev[type] }))}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold border backdrop-blur-md flex items-center gap-1.5 cursor-pointer transition-opacity ${
                  active
                    ? 'bg-slate-950/85 text-white border-slate-600'
                    : 'bg-slate-950/50 text-slate-500 border-slate-800 opacity-70'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: LAYER_COLORS[type] }}
                />
                {t.layers[type]}
              </button>
            );
          })}
        </div>

        {pickMode && (
          <div className="absolute bottom-3 inset-x-3 rounded-xl bg-sky-950/95 border border-sky-400 px-3 py-2.5 flex items-center justify-between gap-2 shadow-xl">
            <span className="text-xs font-bold text-sky-100">{t.community.pickingBanner}</span>
            <button
              type="button"
              onClick={() => {
                setPickMode(false);
                setReportModalOpen(true);
              }}
              className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              {t.community.cancelPick}
            </button>
          </div>
        )}
      </div>

      {/* GPS & Backtrack Controls */}
      <div className="rounded-2xl border border-slate-800 bg-[#131A22] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-300">
            {gpsFix ? (
              <span className="font-mono text-emerald-300">
                GPS: {gpsFix.lat.toFixed(5)}, {gpsFix.lon.toFixed(5)}
                {gpsFix.altitudeM !== null ? ` • ${Math.round(gpsFix.altitudeM)} м` : ''}
              </span>
            ) : gpsError ? (
              <span className="text-amber-300">{t.gpsError}</span>
            ) : (
              <span className="text-slate-400">{t.gpsWaiting}</span>
            )}
          </div>
          <div className="text-slate-400">
            {t.pointsRecorded}: <span className="font-bold text-white">{breadcrumbs.length}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onToggleTracking}
            className={`flex-1 min-h-12 rounded-xl px-4 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer ${
              isTracking
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {isTracking ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {isTracking ? t.stopTracking : t.startTracking}
          </button>

          <button
            type="button"
            onClick={() => void clearTrack()}
            className="min-h-12 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            {t.clearTrack}
          </button>

          {breadcrumbs.length >= 2 && (
            <button
              type="button"
              onClick={handleExportGpx}
              className="min-h-12 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 px-3 text-xs font-bold text-sky-300 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t.exportGpx}
            </button>
          )}
        </div>

        <label className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0F14] border border-slate-800 px-3 py-2.5 cursor-pointer">
          <div className="flex items-center gap-2.5">
            <BatteryCharging className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">{t.ecoMode}</div>
              <div className="text-[11px] text-slate-400">{t.ecoDesc}</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={ecoMode}
            onChange={onToggleEcoMode}
            className="h-4 w-4 accent-emerald-500"
          />
        </label>
      </div>

      {/* Collapsible Indoor GPS Simulator */}
      <div className="rounded-2xl border border-slate-800/80 bg-[#131A22]/70 overflow-hidden">
        <button
          type="button"
          onClick={() => setSimOpen((v) => !v)}
          className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span>{t.simTitle}</span>
          {simOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {simOpen && (
          <div className="px-3.5 pb-3.5 grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => applySimPreset('trailhead')}
              className="min-h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 px-2 cursor-pointer"
            >
              {t.simTrailhead}
            </button>
            <button
              type="button"
              onClick={() => applySimPreset('offtrail')}
              className="min-h-10 rounded-lg bg-red-900/50 hover:bg-red-800/60 border border-red-500/40 text-[11px] font-bold text-red-200 px-2 cursor-pointer"
            >
              {t.simOffTrail}
            </button>
            <button
              type="button"
              onClick={() => applySimPreset('summit')}
              className="min-h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 px-2 cursor-pointer"
            >
              {t.simSummit}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
