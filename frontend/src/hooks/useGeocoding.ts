import { useEffect, useState } from 'react';
import { searchLocations } from '../services/api';
import type { GeocodeSuggestion } from '../types/route';

export function useGeocoding(query: string, enabled: boolean) {
  const [results, setResults] = useState<GeocodeSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsLoading(true);
      setError(null);
      try {
        const items = await searchLocations(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setResults(items);
        }
      } catch {
        if (!controller.signal.aborted) {
          setError('Address lookup unavailable');
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, enabled]);

  return { results, isLoading, error, clearResults: () => setResults([]) };
}
