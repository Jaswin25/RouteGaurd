import axios from 'axios';
import type { GeocodeSuggestion, RouteEvaluationRequest, RouteEvaluationResponse } from '../types/route';
import type { HeatmapRequest, HeatmapResponse } from '../types/weather';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface HealthStatus {
  status: string;
  service: string;
  routing_provider: string;
  geocoding_provider: string;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const { data } = await apiClient.get<HealthStatus>('/health/');
  return data;
}

export async function searchLocations(
  query: string,
  signal?: AbortSignal
): Promise<GeocodeSuggestion[]> {
  const { data } = await apiClient.get<{ query: string; results: GeocodeSuggestion[] }>(
    '/geocode/',
    {
      params: { q: query, limit: 6 },
      signal,
    }
  );
  return data.results;
}

export async function evaluateRoutes(
  payload: RouteEvaluationRequest,
  signal?: AbortSignal
): Promise<RouteEvaluationResponse> {
  const { data } = await apiClient.post<RouteEvaluationResponse>('/routes/', payload, {
    signal,
  });
  return data;
}

export async function fetchWeatherHeatmap(
  payload: HeatmapRequest,
  signal?: AbortSignal
): Promise<HeatmapResponse> {
  const { data } = await apiClient.post<HeatmapResponse>('/heatmap/', payload, {
    signal,
  });
  return data;
}

export function extractApiErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; detail?: string } | undefined;
    if (data?.error) return data.error;
    if (data?.detail) return data.detail;
    if (err.code === 'ECONNABORTED') {
      return 'Request timed out while contacting routing or weather services.';
    }
    if (!err.response) {
      return 'Unable to reach the RouteGuard backend server. Check that the API is running.';
    }
    return `Server error (${err.response.status}). Please try again.`;
  }
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred.';
}
