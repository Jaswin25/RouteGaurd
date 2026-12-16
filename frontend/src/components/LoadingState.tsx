import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  title?: string;
  subtitle?: string;
}

export function LoadingState({
  title = 'Analyzing Truck Corridors & Forecasts',
  subtitle = 'Fetching alternative routes, interpolating checkpoints, and matching hourly weather ETAs...',
}: LoadingStateProps) {
  return (
    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Loader2 className="h-5 w-5 text-blue-600 animate-spin shrink-0 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-slate-900">{title}</p>
          <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
        </div>
      </div>

      <div className="space-y-2 pt-1">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 rounded-lg bg-white/80 border border-slate-200/70 animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}
