import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { createRoot, type Root } from 'react-dom/client';
import { Layers, LocateFixed, MapPin, ShieldCheck } from 'lucide-react';
import type { Checkpoint, EvaluatedRoute, LocationPoint } from '../types/route';
import type { HeatmapFrame, HeatmapResponse } from '../types/weather';
import { getRiskColor } from '../utils/riskColors';
import { CheckpointPopup } from './CheckpointPopup';
import { MapLegend } from './MapLegend';
import { WeatherHeatmap } from './WeatherHeatmap';

const DEFAULT_STYLE_URL =
  import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/positron';

const FALLBACK_OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-base',
      type: 'raster',
      source: 'osm',
    },
  ],
};

interface RouteMapProps {
  routes: EvaluatedRoute[];
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  origin: LocationPoint | null;
  destination: LocationPoint | null;
  heatmap: HeatmapResponse | null;
  heatmapFrame: HeatmapFrame | null;
  heatmapOpacity: number;
  fitTrigger: number;
}

const ALT_ROUTES_SRC = 'routes-alt-source';
const ALT_ROUTES_LAYER = 'routes-alt-layer';
const SELECTED_CASING_SRC = 'route-selected-casing-source';
const SELECTED_CASING_LAYER = 'route-selected-casing-layer';
const SELECTED_SEGMENTS_SRC = 'route-selected-segments-source';
const SELECTED_SEGMENTS_LAYER = 'route-selected-segments-layer';
const CHECKPOINTS_SRC = 'checkpoints-source';
const CHECKPOINTS_LAYER = 'checkpoints-layer';

export function RouteMap({
  routes,
  selectedRouteId,
  onSelectRoute,
  origin,
  destination,
  heatmap,
  heatmapFrame,
  heatmapOpacity,
  fitTrigger,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const popupRootRef = useRef<Root | null>(null);
  const originMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const styleFallbackUsedRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showCheckpoints, setShowCheckpoints] = useState(true);
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);

  const selectedRoute = useMemo(
    () =>
      routes.find((r) => r.route_id === selectedRouteId) ?? routes[0] ?? null,
    [routes, selectedRouteId]
  );

  // Keep latest callbacks/data accessible in MapLibre event handlers without rebinding
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;

  const selectedRouteRef = useRef<EvaluatedRoute | null>(selectedRoute);
  selectedRouteRef.current = selectedRoute;

  const fitToRoute = useCallback(
    (targetRoute: EvaluatedRoute | null) => {
      const map = mapRef.current;
      if (!map || !mapReady) return;

      const coords: [number, number][] = [];
      if (targetRoute) {
        coords.push(...targetRoute.geometry.coordinates);
      } else {
        for (const r of routes) {
          coords.push(...r.geometry.coordinates);
        }
      }

      if (coords.length === 0) {
        if (origin && destination) {
          coords.push(
            [origin.longitude, origin.latitude],
            [destination.longitude, destination.latitude]
          );
        } else {
          return;
        }
      }

      const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
      for (const c of coords) {
        bounds.extend(c);
      }
      map.fitBounds(bounds, {
        padding: { top: 64, bottom: 72, left: 48, right: 48 },
        duration: 600,
        maxZoom: 11,
      });
    },
    [mapReady, routes, origin, destination]
  );

  // Initialize MapLibre instance once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DEFAULT_STYLE_URL,
      center: [-87.0, 40.8],
      zoom: 6,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.FullscreenControl(), 'top-right');

    const ensureLayers = () => {
      if (!map.getSource(ALT_ROUTES_SRC)) {
        map.addSource(ALT_ROUTES_SRC, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: ALT_ROUTES_LAYER,
          type: 'line',
          source: ALT_ROUTES_SRC,
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['case', ['boolean', ['get', 'isRecommended'], false], 5, 4],
            'line-opacity': 0.52,
            'line-dasharray': [2, 1.2],
          },
        });
      }

      if (!map.getSource(SELECTED_CASING_SRC)) {
        map.addSource(SELECTED_CASING_SRC, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: SELECTED_CASING_LAYER,
          type: 'line',
          source: SELECTED_CASING_SRC,
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': '#0F172A',
            'line-width': 9,
            'line-opacity': 0.85,
          },
        });
      }

      if (!map.getSource(SELECTED_SEGMENTS_SRC)) {
        map.addSource(SELECTED_SEGMENTS_SRC, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: SELECTED_SEGMENTS_LAYER,
          type: 'line',
          source: SELECTED_SEGMENTS_SRC,
          layout: {
            'line-join': 'round',
            'line-cap': 'round',
          },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 6,
            'line-opacity': 0.96,
          },
        });
      }

      if (!map.getSource(CHECKPOINTS_SRC)) {
        map.addSource(CHECKPOINTS_SRC, {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: CHECKPOINTS_LAYER,
          type: 'circle',
          source: CHECKPOINTS_SRC,
          paint: {
            'circle-radius': ['case', ['boolean', ['get', 'isEndpoint'], false], 6.5, 5.5],
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2,
          },
        });
      }

      setMapReady(true);
    };

    map.on('load', ensureLayers);

    map.on('error', () => {
      if (!styleFallbackUsedRef.current && !map.isStyleLoaded()) {
        styleFallbackUsedRef.current = true;
        map.setStyle(FALLBACK_OSM_STYLE);
        map.once('styledata', ensureLayers);
      }
    });

    // Click alternative route to select it
    map.on('click', ALT_ROUTES_LAYER, (e) => {
      const feat = e.features?.[0];
      const rid = feat?.properties?.routeId as string | undefined;
      if (rid) {
        onSelectRouteRef.current(rid);
      }
    });

    map.on('mouseenter', ALT_ROUTES_LAYER, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', ALT_ROUTES_LAYER, () => {
      map.getCanvas().style.cursor = '';
    });

    // Click checkpoint circle to open rich popup
    map.on('click', CHECKPOINTS_LAYER, (e) => {
      const feat = e.features?.[0];
      const cpNumber = Number(feat?.properties?.checkpointNumber);
      const activeRoute = selectedRouteRef.current;
      if (!activeRoute || Number.isNaN(cpNumber)) return;

      const cp: Checkpoint | undefined = activeRoute.checkpoints.find(
        (c) => c.checkpoint_number === cpNumber
      );
      if (!cp) return;

      if (popupRef.current) {
        popupRef.current.remove();
      }
      if (popupRootRef.current) {
        popupRootRef.current.unmount();
        popupRootRef.current = null;
      }

      const container = document.createElement('div');
      const root = createRoot(container);
      root.render(<CheckpointPopup checkpoint={cp} routeName={activeRoute.name} />);
      popupRootRef.current = root;

      const popup = new maplibregl.Popup({
        closeButton: true,
        closeOnClick: true,
        maxWidth: '300px',
        offset: 10,
      })
        .setLngLat([cp.longitude, cp.latitude])
        .setDOMContent(container)
        .addTo(map);

      popup.on('close', () => {
        if (popupRootRef.current === root) {
          root.unmount();
          popupRootRef.current = null;
        }
      });

      popupRef.current = popup;
    });

    map.on('mouseenter', CHECKPOINTS_LAYER, () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', CHECKPOINTS_LAYER, () => {
      map.getCanvas().style.cursor = '';
    });

    mapRef.current = map;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => {
          map.resize();
        })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      if (popupRef.current) popupRef.current.remove();
      if (popupRootRef.current) popupRootRef.current.unmount();
      originMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Update GeoJSON sources whenever routes or selection change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    // Close open checkpoint popup when route selection changes
    if (popupRef.current) {
      popupRef.current.remove();
      popupRef.current = null;
    }

    const altSrc = map.getSource(ALT_ROUTES_SRC) as maplibregl.GeoJSONSource | undefined;
    const casingSrc = map.getSource(SELECTED_CASING_SRC) as maplibregl.GeoJSONSource | undefined;
    const segSrc = map.getSource(SELECTED_SEGMENTS_SRC) as maplibregl.GeoJSONSource | undefined;
    const cpSrc = map.getSource(CHECKPOINTS_SRC) as maplibregl.GeoJSONSource | undefined;

    if (!altSrc || !casingSrc || !segSrc || !cpSrc) return;

    const altFeatures = routes
      .filter((r) => !selectedRoute || r.route_id !== selectedRoute.route_id)
      .map((r) => ({
        type: 'Feature' as const,
        properties: {
          routeId: r.route_id,
          isRecommended: r.is_recommended,
          color: r.is_recommended ? '#16A34A' : '#475569',
        },
        geometry: r.geometry,
      }));

    altSrc.setData({ type: 'FeatureCollection', features: altFeatures });

    if (selectedRoute) {
      casingSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { routeId: selectedRoute.route_id },
            geometry: selectedRoute.geometry,
          },
        ],
      });

      const segmentFeatures = selectedRoute.segments
        .filter((s) => s.coordinates.length >= 2)
        .map((s) => ({
          type: 'Feature' as const,
          properties: {
            segmentIndex: s.segment_index,
            color: getRiskColor(s.risk_level),
          },
          geometry: {
            type: 'LineString' as const,
            coordinates: s.coordinates,
          },
        }));

      segSrc.setData({ type: 'FeatureCollection', features: segmentFeatures });

      const cpFeatures = selectedRoute.checkpoints.map((cp) => ({
        type: 'Feature' as const,
        properties: {
          checkpointNumber: cp.checkpoint_number,
          color: getRiskColor(cp.risk_level),
          isEndpoint: cp.is_origin || cp.is_destination,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [cp.longitude, cp.latitude],
        },
      }));

      cpSrc.setData({ type: 'FeatureCollection', features: cpFeatures });
    } else {
      casingSrc.setData({ type: 'FeatureCollection', features: [] });
      segSrc.setData({ type: 'FeatureCollection', features: [] });
      cpSrc.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [mapReady, routes, selectedRoute]);

  // Toggle checkpoints visibility smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.getLayer(CHECKPOINTS_LAYER)) return;
    map.setLayoutProperty(
      CHECKPOINTS_LAYER,
      'visibility',
      showCheckpoints ? 'visible' : 'none'
    );
  }, [mapReady, showCheckpoints]);

  // Origin & Destination pin markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    originMarkerRef.current?.remove();
    originMarkerRef.current = null;
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;

    const firstRoute = selectedRoute ?? routes[0];
    const originCoords: [number, number] | null = firstRoute?.checkpoints[0]
      ? [firstRoute.checkpoints[0].longitude, firstRoute.checkpoints[0].latitude]
      : origin
        ? [origin.longitude, origin.latitude]
        : null;

    const lastCp = firstRoute?.checkpoints[firstRoute.checkpoints.length - 1];
    const destCoords: [number, number] | null = lastCp
      ? [lastCp.longitude, lastCp.latitude]
      : destination
        ? [destination.longitude, destination.latitude]
        : null;

    if (originCoords) {
      const el = document.createElement('div');
      el.className =
        'px-1.5 py-0.5 rounded-full bg-emerald-700 text-white text-[9px] font-bold shadow-sm border border-white';
      el.textContent = 'ORIGIN';
      originMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(originCoords)
        .addTo(map);
    }

    if (destCoords) {
      const el = document.createElement('div');
      el.className =
        'px-1.5 py-0.5 rounded-full bg-rose-700 text-white text-[9px] font-bold shadow-sm border border-white';
      el.textContent = 'DEST';
      destMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(destCoords)
        .addTo(map);
    }
  }, [mapReady, routes, selectedRoute, origin, destination]);

  // Fit map when routes arrive or user triggers Fit / Show on Map
  useEffect(() => {
    if (routes.length > 0) {
      fitToRoute(selectedRoute);
    }
  }, [routes.length, fitTrigger]);

  return (
    <div className="relative w-full h-full bg-slate-100">
      <div ref={containerRef} className="w-full h-full" />

      <WeatherHeatmap
        map={mapRef.current}
        mapReady={mapReady}
        heatmap={heatmap}
        frame={heatmapFrame}
        visible={showHeatmap}
        opacity={heatmapOpacity}
      />

      {/* Top-Left Map Controls & Active Route Pill */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-56px)]">
        {selectedRoute && (
          <div className="bg-white/95 backdrop-blur-md rounded-lg border border-slate-200/90 shadow-sm px-2.5 py-1 flex items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-900">{selectedRoute.name}</span>
            {selectedRoute.is_recommended && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                <ShieldCheck className="h-2.5 w-2.5" />
                Recommended
              </span>
            )}
          </div>
        )}

        <div className="inline-flex items-center gap-0.5 bg-white/95 backdrop-blur-md rounded-lg border border-slate-200/90 shadow-sm p-0.5">
          {routes.length > 0 && (
            <button
              type="button"
              onClick={() => fitToRoute(selectedRoute)}
              title="Fit map to selected route"
              className="inline-flex items-center gap-1 rounded-md hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer transition-colors"
            >
              <LocateFixed className="h-3 w-3 text-blue-600" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHeatmap((prev) => !prev)}
            title="Toggle weather risk heatmap"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              showHeatmap
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            <Layers className="h-3 w-3" />
            <span className="hidden sm:inline">Heatmap</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCheckpoints((prev) => !prev)}
            title="Toggle weather checkpoints"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
              showCheckpoints
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
          >
            <MapPin className="h-3 w-3" />
            <span className="hidden sm:inline">Checkpoints</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileLegendOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center rounded-md hover:bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 cursor-pointer"
          >
            {mobileLegendOpen ? 'Hide' : 'Legend'}
          </button>
        </div>
      </div>

      {/* Desktop Map Legend (never overlaps mobile bottom sheet) */}
      <div className="hidden md:block absolute bottom-2.5 left-2.5 z-10">
        <MapLegend />
      </div>

      {/* Mobile Legend Popover */}
      {mobileLegendOpen && (
        <div className="md:hidden absolute top-11 left-2.5 z-20">
          <MapLegend />
        </div>
      )}
    </div>
  );
}
