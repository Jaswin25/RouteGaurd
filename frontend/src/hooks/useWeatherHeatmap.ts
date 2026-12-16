import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { extractApiErrorMessage, fetchWeatherHeatmap } from '../services/api';
import type { EvaluatedRoute } from '../types/route';
import type { HeatmapFrame, HeatmapResponse } from '../types/weather';

interface UseWeatherHeatmapArgs {
  routes: EvaluatedRoute[];
  referenceTime: string | null;
  loadWeight: number;
  enabled: boolean;
}

export function useWeatherHeatmap({
  routes,
  referenceTime,
  loadWeight,
  enabled,
}: UseWeatherHeatmapArgs) {
  const [hourOffset, setHourOffset] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [opacity, setOpacity] = useState(0.58);

  const geometries = useMemo(
    () => routes.map((r) => r.geometry.coordinates),
    [routes]
  );

  const routeKey = useMemo(
    () => routes.map((r) => `${r.route_id}:${r.summary.total_distance_miles}`).join('|'),
    [routes]
  );

  const query = useQuery<HeatmapResponse, Error>({
    queryKey: ['weather-heatmap', routeKey, referenceTime, loadWeight],
    enabled: enabled && geometries.length > 0 && Boolean(referenceTime),
    staleTime: 10 * 60 * 1000,
    retry: 1,
    queryFn: async ({ signal }) => {
      try {
        return await fetchWeatherHeatmap(
          {
            route_geometries: geometries,
            reference_time: referenceTime!,
            load_weight: loadWeight,
            hours: 48,
          },
          signal
        );
      } catch (err) {
        throw new Error(extractApiErrorMessage(err));
      }
    },
  });

  // Reset slider to +0h when a new trip is evaluated
  useEffect(() => {
    setHourOffset(0);
    setIsPlaying(false);
  }, [routeKey, referenceTime]);

  // Playback loop for the 0..48h forecast timeline
  useEffect(() => {
    if (!isPlaying || !query.data?.frames.length) {
      return;
    }
    const maxHour = query.data.frames.length - 1;
    const timer = window.setInterval(() => {
      setHourOffset((prev) => {
        if (prev >= maxHour) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 450);

    return () => window.clearInterval(timer);
  }, [isPlaying, query.data]);

  const currentFrame: HeatmapFrame | null = useMemo(() => {
    const frames = query.data?.frames;
    if (!frames || frames.length === 0) return null;
    const clamped = Math.max(0, Math.min(frames.length - 1, hourOffset));
    return frames[clamped];
  }, [query.data, hourOffset]);

  return {
    heatmap: query.data ?? null,
    currentFrame,
    isLoading: query.isFetching,
    error: query.error ? query.error.message : null,
    hourOffset,
    setHourOffset: (val: number) => {
      setIsPlaying(false);
      setHourOffset(Math.max(0, Math.min(48, val)));
    },
    isPlaying,
    togglePlay: () => {
      if (!query.data?.frames.length) return;
      setIsPlaying((prev) => {
        if (!prev && hourOffset >= query.data.frames.length - 1) {
          setHourOffset(0);
        }
        return !prev;
      });
    },
    stepPrev: () => {
      setIsPlaying(false);
      setHourOffset((prev) => Math.max(0, prev - 1));
    },
    stepNext: () => {
      setIsPlaying(false);
      setHourOffset((prev) => Math.min(48, prev + 1));
    },
    resetSlider: () => {
      setIsPlaying(false);
      setHourOffset(0);
    },
    opacity,
    setOpacity,
  };
}
