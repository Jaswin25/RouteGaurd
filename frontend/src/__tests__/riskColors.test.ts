import { describe, expect, it } from 'vitest';
import { getRiskColor, getRiskLabel, RISK_COLORS } from '../utils/riskColors';

describe('riskColors utilities', () => {
  it('maps exact RouteGuard risk colors', () => {
    expect(getRiskColor(0)).toBe('#16A34A');
    expect(getRiskColor(1)).toBe('#EAB308');
    expect(getRiskColor(2)).toBe('#F97316');
    expect(getRiskColor(3)).toBe('#DC2626');
    expect(getRiskColor(4)).toBe('#7F1D1D');
    expect(getRiskColor(null)).toBe(RISK_COLORS.unknown);
    expect(getRiskColor(-1)).toBe('#94A3B8');
  });

  it('maps risk labels cleanly including Unknown', () => {
    expect(getRiskLabel(0)).toBe('Low');
    expect(getRiskLabel(4)).toBe('No Travel');
    expect(getRiskLabel(null)).toBe('Unknown');
  });
});
