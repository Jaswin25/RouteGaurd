import type { RiskLabel, RiskLevel } from '../types/route';
import { getRiskBadgeClasses, getRiskColor, getRiskLabel } from '../utils/riskColors';

interface RiskBadgeProps {
  level: RiskLevel;
  label?: RiskLabel;
  size?: 'sm' | 'md';
}

export function RiskBadge({ level, label, size = 'sm' }: RiskBadgeProps) {
  const displayLabel = label ?? getRiskLabel(level);
  const color = getRiskColor(level);
  const classes = getRiskBadgeClasses(level);

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${classes} ${
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      {displayLabel}
    </span>
  );
}
