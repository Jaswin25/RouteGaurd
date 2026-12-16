import { useEffect, useRef } from 'react';
import type maplibregl from 'maplibre-gl';
import type { HeatmapFrame, HeatmapResponse } from '../types/weather';

const RISK_STOPS: [number, number, number][] = [
  [22, 163, 74],   // 0 Low (#16A34A)
  [234, 179, 8],   // 1 Moderate (#EAB308)
  [249, 115, 22],  // 2 High (#F97316)
  [220, 38, 38],   // 3 Severe (#DC2626)
  [127, 29, 29],   // 4 No Travel (#7F1D1D)
];

function interpolateRiskColor(score: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(4, score));
  const lo = Math.floor(clamped);
  const hi = Math.min(4, lo + 1);
  const t = clamped - lo;
  const c0 = RISK_STOPS[lo];
  const c1 = RISK_STOPS[hi];
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * t),
    Math.round(c0[1] + (c1[1] - c0[1]) * t),
    Math.round(c0[2] + (c1[2] - c0[2]) * t),
  ];
}

export function renderHeatmapFrameToDataUrl(
  heatmap: HeatmapResponse,
  frame: HeatmapFrame,
  canvas: HTMLCanvasElement
): string {
  const width = 128;
  const height = 128;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const { rows, cols } = heatmap.grid;
  const levels = frame.risk_levels;
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;

  for (let py = 0; py < height; py++) {
    const fy = (py / Math.max(1, height - 1)) * Math.max(1, rows - 1);
    const r0 = Math.floor(fy);
    const r1 = Math.min(rows - 1, r0 + 1);
    const ty = fy - r0;

    // Soft edge feathering so the corridor heatmap blends gently at bounds
    const ny = py / (height - 1);
    const edgeY = Math.min(ny, 1 - ny) / 0.08;
    const featherY = Math.max(0, Math.min(1, edgeY));

    for (let px = 0; px < width; px++) {
      const fx = (px / Math.max(1, width - 1)) * Math.max(1, cols - 1);
      const c0 = Math.floor(fx);
      const c1 = Math.min(cols - 1, c0 + 1);
      const tx = fx - c0;

      const nx = px / (width - 1);
      const edgeX = Math.min(nx, 1 - nx) / 0.08;
      const featherX = Math.max(0, Math.min(1, edgeX));
      const edgeAlpha = featherX * featherY;

      const samples: [number, number][] = [
        [levels[r0 * cols + c0], (1 - tx) * (1 - ty)],
        [levels[r0 * cols + c1], tx * (1 - ty)],
        [levels[r1 * cols + c0], (1 - tx) * ty],
        [levels[r1 * cols + c1], tx * ty],
      ];

      let weightSum = 0;
      let scoreSum = 0;
      for (const [val, w] of samples) {
        if (val !== undefined && val >= 0) {
          scoreSum += val * w;
          weightSum += w;
        }
      }

      const outIdx = (py * width + px) * 4;
      if (weightSum <= 0.001) {
        // Unavailable weather cells rendered in neutral slate (#94A3B8)
        data[outIdx] = 148;
        data[outIdx + 1] = 163;
        data[outIdx + 2] = 184;
        data[outIdx + 3] = Math.round(115 * edgeAlpha);
      } else {
        const avgScore = scoreSum / weightSum;
        const [r, g, b] = interpolateRiskColor(avgScore);
        // Slightly higher visual weight for elevated hazards without overlapping inflation
        const baseAlpha = 145 + Math.min(4, avgScore) * 18;
        data[outIdx] = r;
        data[outIdx + 1] = g;
        data[outIdx + 2] = b;
        data[outIdx + 3] = Math.round(baseAlpha * edgeAlpha);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

interface WeatherHeatmapProps {
  map: maplibregl.Map | null;
  mapReady: boolean;
  heatmap: HeatmapResponse | null;
  frame: HeatmapFrame | null;
  visible: boolean;
  opacity: number;
}

export const HEATMAP_SOURCE_ID = 'routeguard-weather-heatmap-src';
export const HEATMAP_LAYER_ID = 'routeguard-weather-heatmap-layer';

export function WeatherHeatmap({
  map,
  mapReady,
  heatmap,
  frame,
  visible,
  opacity,
}: WeatherHeatmapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameCacheRef = useRef<Map<string, string>>(new Map());

  // Clear frame DataURL cache when heatmap dataset changes
  useEffect(() => {
    frameCacheRef.current.clear();
  }, [heatmap]);

  useEffect(() => {
    if (!map || !mapReady || !heatmap || !frame) return;

    const cacheKey = `${heatmap.reference_time_utc}:${frame.hour_offset}`;
    let url = frameCacheRef.current.get(cacheKey);
    if (!url) {
      if (!canvasRef.current) {
        canvasRef.current = document.createElement('canvas');
      }
      url = renderHeatmapFrameToDataUrl(heatmap, frame, canvasRef.current);
      if (!url) return;
      frameCacheRef.current.set(cacheKey, url);
    }

    const { west, south, east, north } = heatmap.bounds;
    const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ];

    const existingSource = map.getSource(HEATMAP_SOURCE_ID) as
      | maplibregl.ImageSource
      | undefined;

    if (existingSource) {
      existingSource.updateImage({ url, coordinates });
    } else {
      map.addSource(HEATMAP_SOURCE_ID, {
        type: 'image',
        url,
        coordinates,
      });

      const beforeLayer = map.getLayer('routes-alt-layer')
        ? 'routes-alt-layer'
        : undefined;

      map.addLayer(
        {
          id: HEATMAP_LAYER_ID,
          type: 'raster',
          source: HEATMAP_SOURCE_ID,
          paint: {
            'raster-opacity': opacity,
            'raster-resampling': 'linear',
            'raster-fade-duration': 0,
          },
          layout: {
            visibility: visible ? 'visible' : 'none',
          },
        },
        beforeLayer
      );
    }
  }, [map, mapReady, heatmap, frame]);

  useEffect(() => {
    if (!map || !mapReady || !map.getLayer(HEATMAP_LAYER_ID)) return;
    map.setLayoutProperty(
      HEATMAP_LAYER_ID,
      'visibility',
      visible && Boolean(heatmap) ? 'visible' : 'none'
    );
    map.setPaintProperty(HEATMAP_LAYER_ID, 'raster-opacity', opacity);
  }, [map, mapReady, visible, opacity, heatmap]);

  return null;
}
