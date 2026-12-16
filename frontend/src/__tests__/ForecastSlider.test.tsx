import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ForecastSlider } from '../components/ForecastSlider';
import type { HeatmapResponse } from '../types/weather';

const mockHeatmap: HeatmapResponse = {
  bounds: { west: -88, south: 39, east: -86, north: 42 },
  grid: { rows: 2, cols: 2, point_count: 4 },
  reference_time_utc: '2026-12-15T14:00:00+00:00',
  reference_time_local: '2026-12-15T08:00:00-06:00',
  hours: 48,
  frames: Array.from({ length: 49 }, (_, i) => ({
    hour_offset: i,
    timestamp_utc: `2026-12-15T14:00:00+00:00`,
    timestamp_local: `2026-12-15T08:00:00-06:00`,
    available_cells: 4,
    total_cells: 4,
    risk_levels: [0, 1, 2, 0],
    wind_mph: [10, 26, 36, 12],
    rain_in_hr: [0, 0.12, 0, 0],
    snow_in_hr: [0, 0, 0, 0],
  })),
};

describe('ForecastSlider frame changes', () => {
  it('triggers hour updates via slider and preset jump buttons', () => {
    const onChangeHour = vi.fn();
    render(
      <ForecastSlider
        heatmap={mockHeatmap}
        currentFrame={mockHeatmap.frames[0]}
        isLoading={false}
        error={null}
        hourOffset={0}
        isPlaying={false}
        opacity={0.58}
        visible={true}
        onChangeHour={onChangeHour}
        onTogglePlay={vi.fn()}
        onPrev={vi.fn()}
        onNext={vi.fn()}
        onReset={vi.fn()}
        onChangeOpacity={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '+24h' }));
    expect(onChangeHour).toHaveBeenCalledWith(24);

    const slider = screen.getByLabelText('Weather forecast timeline hours');
    fireEvent.change(slider, { target: { value: '12' } });
    expect(onChangeHour).toHaveBeenCalledWith(12);
  });
});
