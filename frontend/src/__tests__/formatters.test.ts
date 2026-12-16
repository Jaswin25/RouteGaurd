import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatMiles,
  toTimezoneAwareIsoString,
} from '../utils/formatters';

describe('formatters utilities', () => {
  it('formats durations into hours and minutes', () => {
    expect(formatDuration(11520)).toBe('3 hr 12 min');
    expect(formatDuration(2700)).toBe('45 min');
    expect(formatDuration(7200)).toBe('2 hr');
  });

  it('formats miles consistently', () => {
    expect(formatMiles(184.4, 0)).toBe('184 mi');
    expect(formatMiles(25.25, 1)).toBe('25.3 mi');
  });

  it('produces timezone-aware ISO strings with offset', () => {
    const iso = toTimezoneAwareIsoString('2026-12-15T08:00');
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
  });
});
