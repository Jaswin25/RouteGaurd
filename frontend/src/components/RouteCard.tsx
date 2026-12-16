import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import type { EvaluatedRoute } from '../types/route';
import {
  formatDuration,
  formatMiles,
  formatTimeOnly,
} from '../utils/formatters';
import { getRiskColor } from '../utils/riskColors';
import { RiskBadge } from './RiskBadge';
import { RiskDistribution } from './RiskDistribution';

interface RouteCardProps {
  route: EvaluatedRoute;
  isSelected: boolean;
  onSelect: () => void;
  onShowOnMap: () => void;
}

export function RouteCard({
  route,
  isSelected,
  onSelect,
  onShowOnMap,
}: RouteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const { summary } = route;
  const isUnsafe = summary.no_travel_miles > 0;
  const accentColor = getRiskColor(summary.overall_risk_level);

  return (
    <div
      onClick={onSelect}
      style={{ borderLeftColor: accentColor }}
      className={`rounded-xl border border-l-4 transition-all cursor-pointer bg-white ${
        isSelected
          ? 'border-blue-600 ring-2 ring-blue-600/15 shadow-md'
          : 'border-slate-200 hover:border-slate-300 shadow-xs'
      }`}
    >
      <div className="p-2.5 space-y-1.5">
        {/* Top Row: Name & Status Badges */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-xs font-semibold text-slate-900">
                {route.name}
              </h3>

              {route.is_recommended && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">
                  <ShieldCheck className="h-2.5 w-2.5" />
                  Recommended
                </span>
              )}

              {isUnsafe && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-red-900 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">
                  <AlertTriangle className="h-2.5 w-2.5" />
                  Unsafe
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {route.highways.length > 0
                ? `Via ${route.highways.join(', ')}`
                : 'Primary truck corridor'}
            </p>
          </div>

          <RiskBadge
            level={summary.overall_risk_level}
            label={summary.overall_risk_label}
          />
        </div>

        {/* Distance, Duration & ETA */}
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-1.5 text-[11px]">
          <div>
            <div className="text-[10px] text-slate-500">Distance</div>
            <div className="font-semibold text-slate-900 tabular-nums">
              {formatMiles(summary.total_distance_miles, 0)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Duration</div>
            <div className="font-semibold text-slate-900 tabular-nums">
              {formatDuration(summary.total_duration_seconds)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Arrival</div>
            <div className="font-semibold text-slate-900 flex items-center gap-1 tabular-nums">
              <Clock className="h-2.5 w-2.5 text-slate-400" />
              {formatTimeOnly(summary.arrival_time)}
            </div>
          </div>
        </div>

        {/* Risk Distribution Bar */}
        <div className="space-y-1.5">
          <RiskDistribution summary={summary} />

          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-600 pt-0.5">
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#16A34A]" />
                Low
              </span>
              <span className="font-medium text-slate-900">
                {summary.low_risk_miles.toFixed(1)} mi
              </span>
            </div>
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#EAB308]" />
                Moderate
              </span>
              <span className="font-medium text-slate-900">
                {summary.moderate_risk_miles.toFixed(1)} mi
              </span>
            </div>
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#F97316]" />
                High
              </span>
              <span className="font-medium text-slate-900">
                {summary.high_risk_miles.toFixed(1)} mi
              </span>
            </div>
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                Severe
              </span>
              <span className="font-medium text-slate-900">
                {summary.severe_risk_miles.toFixed(1)} mi
              </span>
            </div>
            <div className="flex justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#7F1D1D]" />
                No Travel
              </span>
              <span className="font-medium text-slate-900">
                {summary.no_travel_miles.toFixed(1)} mi
              </span>
            </div>
            {summary.unknown_weather_miles > 0 && (
              <div className="flex justify-between">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#94A3B8]" />
                  Unknown
                </span>
                <span className="font-medium text-slate-900">
                  {summary.unknown_weather_miles.toFixed(1)} mi
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((prev) => !prev);
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Hide Details
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                View Details
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onShowOnMap();
            }}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            <MapPin className="h-3.5 w-3.5 text-blue-400" />
            Show on Map
          </button>
        </div>

        {/* Expandable Details */}
        {expanded && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="pt-3 border-t border-slate-100 space-y-2.5 text-xs"
          >
            <div className="grid grid-cols-2 gap-2 bg-slate-50 rounded-lg p-2.5 text-[11px]">
              <div>
                <span className="text-slate-500">Avg Risk Score:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {summary.average_risk_score !== null
                    ? summary.average_risk_score.toFixed(2)
                    : 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Checkpoints:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {summary.checkpoint_count}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Max Wind:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {summary.max_wind_speed_mph !== null
                    ? `${summary.max_wind_speed_mph} mph`
                    : '--'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Max Rain / Snow:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {summary.max_rain_rate_in_hr !== null
                    ? `${summary.max_rain_rate_in_hr.toFixed(2)} / ${summary.max_snow_rate_in_hr?.toFixed(2) ?? '0.00'} in/h`
                    : '--'}
                </span>
              </div>
              <div className="col-span-2 text-slate-500">
                Coverage:{' '}
                <span className="font-medium text-slate-800">
                  {summary.weather_coverage_pct}% (
                  {route.eta_method === 'segment_durations'
                    ? 'Segment-level ETA'
                    : 'Proportional ETA'}
                  )
                </span>
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto custom-scrollbar space-y-1 pr-1">
              {route.checkpoints.map((cp) => (
                <div
                  key={cp.checkpoint_number}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800">
                      #{cp.checkpoint_number}
                    </span>{' '}
                    <span className="text-slate-500">
                      ({cp.distance_miles.toFixed(0)} mi · {formatTimeOnly(cp.eta_local)})
                    </span>
                    {cp.weather && (
                      <div className="text-[10px] text-slate-500 truncate">
                        {cp.weather.wind_speed_mph} mph wind · {cp.weather.rain_in_hr.toFixed(2)} in rain · {cp.weather.temperature_f ?? '--'}°F
                      </div>
                    )}
                  </div>
                  <RiskBadge level={cp.risk_level} label={cp.risk_label} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
