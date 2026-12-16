import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { evaluateRoutes, extractApiErrorMessage } from '../services/api';
import type { RouteEvaluationRequest, RouteEvaluationResponse } from '../types/route';

export function useRoutes() {
  const abortRef = useRef<AbortController | null>(null);

  const mutation = useMutation<RouteEvaluationResponse, Error, RouteEvaluationRequest>({
    mutationFn: async (payload) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        return await evaluateRoutes(payload, controller.signal);
      } catch (err) {
        throw new Error(extractApiErrorMessage(err));
      }
    },
  });

  return {
    data: mutation.data ?? null,
    isLoading: mutation.isPending,
    error: mutation.error ? mutation.error.message : null,
    evaluate: mutation.mutateAsync,
    reset: () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      mutation.reset();
    },
  };
}
