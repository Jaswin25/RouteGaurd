import { ShieldCheck, X } from 'lucide-react';
import type { EvaluatedRoute } from '../types/route';
import { formatDuration, formatTimeOnly } from '../utils/formatters';
import { RiskBadge } from './RiskBadge';
import { RiskDistribution } from './RiskDistribution';

interface RouteComparisonProps {
  routes: EvaluatedRoute[];
  isOpen: boolean;
  onClose: () => void;
  onSelectRoute: (routeId: string) => void;
}

export function RouteComparison({
  routes,
  isOpen,
  onClose,
  onSelectRoute,
}: RouteComparisonProps) {
  if (!isOpen || routes.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-sm font-semibold">Side-by-Side Route Comparison</h2>
            <p className="text-xs text-slate-400">
              Deterministic safety ranking: No Travel exclusion → Severe → High → Avg Risk → Duration
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-auto">
          <table className="w-full min-w-[520px] text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-semibold sticky left-0 bg-white z-10">Metric</th>
                {routes.map((r) => (
                  <th key={r.route_id} className="py-2.5 px-3 font-semibold text-slate-900">
                    <div className="flex items-center gap-1.5">
                      <span>{r.name}</span>
                      {r.is_recommended && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          <ShieldCheck className="h-3 w-3" />
                          Best
                        </span>
                      )}
                    </div>
                    <div className="font-normal text-[11px] text-slate-500 mt-0.5">
                      {r.highways.join(', ') || 'Corridor'}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Overall Risk</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3">
                    <RiskBadge
                      level={r.summary.overall_risk_level}
                      label={r.summary.overall_risk_label}
                    />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Risk Distribution</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 min-w-[140px]">
                    <RiskDistribution summary={r.summary} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Total Distance</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 font-semibold text-slate-900">
                    {r.summary.total_distance_miles.toFixed(1)} mi
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Duration / ETA</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 text-slate-900">
                    <span className="font-semibold">
                      {formatDuration(r.summary.total_duration_seconds)}
                    </span>{' '}
                    <span className="text-slate-500">
                      ({formatTimeOnly(r.summary.arrival_time)})
                    </span>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">No Travel Miles</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 font-semibold text-red-900">
                    {r.summary.no_travel_miles.toFixed(1)} mi
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Severe Miles</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 font-semibold text-red-600">
                    {r.summary.severe_risk_miles.toFixed(1)} mi
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">High Risk Miles</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 font-semibold text-orange-600">
                    {r.summary.high_risk_miles.toFixed(1)} mi
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Moderate / Low Miles</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 text-slate-800">
                    {r.summary.moderate_risk_miles.toFixed(1)} / {r.summary.low_risk_miles.toFixed(1)} mi
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Avg Risk Score</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 font-semibold text-slate-900">
                    {r.summary.average_risk_score !== null
                      ? r.summary.average_risk_score.toFixed(2)
                      : 'N/A'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Peak Wind / Rain / Snow</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 text-slate-700">
                    {r.summary.max_wind_speed_mph !== null
                      ? `${r.summary.max_wind_speed_mph} mph · ${r.summary.max_rain_rate_in_hr?.toFixed(2)} in/h · ${r.summary.max_snow_rate_in_hr?.toFixed(2)} in/h`
                      : 'Unavailable'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-2.5 pr-4 font-medium text-slate-600">Weather Coverage</td>
                {routes.map((r) => (
                  <td key={r.route_id} className="py-2.5 px-3 text-slate-700">
                    {r.summary.weather_coverage_pct}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 pr-4" />
                {routes.map((r) => (
                  <td key={r.route_id} className="py-3 px-3">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRoute(r.route_id);
                        onClose();
                      }}
                      className="rounded-lg bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
                    >
                      Focus on Map
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
