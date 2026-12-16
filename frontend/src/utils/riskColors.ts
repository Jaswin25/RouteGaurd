import type { RiskLabel, RiskLevel } from '../types/route';

export const RISK_COLORS = {
  low: '#16A34A',
  moderate: '#EAB308',
  high: '#F97316',
  severe: '#DC2626',
  noTravel: '#7F1D1D',
  unknown: '#94A3B8',
} as const;

export const RISK_COLOR_BY_LEVEL: Record<number, string> = {
  0: RISK_COLORS.low,
  1: RISK_COLORS.moderate,
  2: RISK_COLORS.high,
  3: RISK_COLORS.severe,
  4: RISK_COLORS.noTravel,
};

export function getRiskColor(level: RiskLevel | number | undefined): string {
  if (level === null || level === undefined || level < 0) {
    return RISK_COLORS.unknown;
  }
  return RISK_COLOR_BY_LEVEL[level] ?? RISK_COLORS.unknown;
}

export function getRiskLabel(level: RiskLevel | number | undefined): RiskLabel {
  switch (level) {
    case 0:
      return 'Low';
    case 1:
      return 'Moderate';
    case 2:
      return 'High';
    case 3:
      return 'Severe';
    case 4:
      return 'No Travel';
    default:
      return 'Unknown';
  }
}

export function getRiskBadgeClasses(level: RiskLevel): string {
  switch (level) {
    case 0:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 1:
      return 'bg-yellow-50 text-yellow-800 border-yellow-300';
    case 2:
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case 3:
      return 'bg-red-50 text-red-700 border-red-300';
    case 4:
      return 'bg-red-950 text-red-100 border-red-900';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
}

export const RISK_LEGEND_ITEMS: {
  level: RiskLevel;
  label: RiskLabel;
  color: string;
  description: string;
}[] = [
  { level: 0, label: 'Low', color: RISK_COLORS.low, description: 'Clear / mild conditions' },
  { level: 1, label: 'Moderate', color: RISK_COLORS.moderate, description: 'Wind 25–34 mph, light precip' },
  { level: 2, label: 'High', color: RISK_COLORS.high, description: 'Wind 35–44 mph, moderate precip' },
  { level: 3, label: 'Severe', color: RISK_COLORS.severe, description: 'Wind 45–54 mph / heavy load >40k' },
  { level: 4, label: 'No Travel', color: RISK_COLORS.noTravel, description: 'Wind ≥55 mph or >45 mph & >30k lb' },
  { level: null, label: 'Unknown', color: RISK_COLORS.unknown, description: 'Forecast unavailable' },
];
