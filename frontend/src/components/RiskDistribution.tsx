import type { RouteSummary } from '../types/route';
import { RISK_COLORS } from '../utils/riskColors';

interface RiskDistributionProps {
  summary: RouteSummary;
}

export function RiskDistribution({ summary }: RiskDistributionProps) {
  const total = Math.max(summary.total_distance_miles, 0.01);

  const slices = [
    { key: 'low', label: 'Low', miles: summary.low_risk_miles, color: RISK_COLORS.low },
    { key: 'moderate', label: 'Moderate', miles: summary.moderate_risk_miles, color: RISK_COLORS.moderate },
    { key: 'high', label: 'High', miles: summary.high_risk_miles, color: RISK_COLORS.high },
    { key: 'severe', label: 'Severe', miles: summary.severe_risk_miles, color: RISK_COLORS.severe },
    { key: 'noTravel', label: 'No Travel', miles: summary.no_travel_miles, color: RISK_COLORS.noTravel },
    { key: 'unknown', label: 'Unknown', miles: summary.unknown_weather_miles, color: RISK_COLORS.unknown },
  ].filter((s) => s.miles > 0);

  return (
    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex border border-slate-200/80">
      {slices.map((slice) => {
        const pct = (slice.miles / total) * 100;
        return (
          <div
            key={slice.key}
            title={`${slice.label}: ${slice.miles.toFixed(1)} mi (${pct.toFixed(0)}%)`}
            style={{
              width: `${pct}%`,
              backgroundColor: slice.color,
            }}
            className="h-full transition-all duration-300"
          />
        );
      })}
    </div>
  );
}
