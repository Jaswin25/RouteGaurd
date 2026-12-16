import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { HeatmapFrame, HeatmapResponse } from '../types/weather';
import { formatDateTime } from '../utils/formatters';

interface ForecastSliderProps {
  heatmap: HeatmapResponse | null;
  currentFrame: HeatmapFrame | null;
  isLoading: boolean;
  error: string | null;
  hourOffset: number;
  isPlaying: boolean;
  opacity: number;
  visible: boolean;
  onChangeHour: (hour: number) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onReset: () => void;
  onChangeOpacity: (opacity: number) => void;
}

const PRESET_HOURS = [0, 6, 12, 24, 36, 48];

export function ForecastSlider({
  heatmap,
  currentFrame,
  isLoading,
  error,
  hourOffset,
  isPlaying,
  opacity,
  visible,
  onChangeHour,
  onTogglePlay,
  onPrev,
  onNext,
  onReset,
  onChangeOpacity,
}: ForecastSliderProps) {
  const disabled = !heatmap || isLoading;

  return (
    <footer className="shrink-0 bg-white border-t border-slate-200 px-2.5 py-1 z-20">
      <div className="flex flex-wrap lg:flex-nowrap items-center gap-x-2.5 gap-y-1">
        {/* Playback Controls + Active Frame Indicator */}
        <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto shrink-0">
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={onPrev}
              disabled={disabled || hourOffset <= 0}
              aria-label="Previous forecast hour"
              title="Previous hour"
              className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={disabled}
              aria-label={isPlaying ? 'Pause forecast timeline' : 'Play forecast timeline'}
              className="inline-flex items-center gap-1 rounded bg-slate-900 hover:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-white disabled:opacity-40 cursor-pointer transition-colors"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-2.5 w-2.5" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-2.5 w-2.5" />
                  <span className="hidden sm:inline">Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={disabled || hourOffset >= 48}
              aria-label="Next forecast hour"
              title="Next hour"
              className="p-1 rounded hover:bg-white text-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ChevronRight className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={onReset}
              disabled={disabled || hourOffset === 0}
              aria-label="Reset forecast slider"
              title="Reset to +0h"
              className="p-1 rounded hover:bg-white text-slate-600 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          <div className="text-[11px] leading-tight min-w-[125px]">
            <div className="flex items-center gap-1 font-semibold text-slate-900 tabular-nums">
              <Clock className="h-3 w-3 text-blue-600 shrink-0" />
              <span>+{hourOffset}h Forecast</span>
              {isLoading && <Loader2 className="h-2.5 w-2.5 animate-spin text-blue-600" />}
            </div>
            <div className="text-[10px] text-slate-500 truncate">
              {currentFrame
                ? formatDateTime(currentFrame.timestamp_local)
                : error
                  ? 'Heatmap unavailable'
                  : heatmap
                    ? formatDateTime(heatmap.reference_time_local)
                    : 'Run route search for 48h grid'}
            </div>
          </div>
        </div>

        {/* Center: Compact Slider */}
        <div className="flex-1 flex items-center gap-1.5 min-w-[150px]">
          <span className="text-[10px] font-medium text-slate-500 shrink-0">0h</span>
          <input
            type="range"
            min={0}
            max={48}
            step={1}
            value={hourOffset}
            disabled={disabled}
            aria-label="Weather forecast timeline hours"
            onChange={(e) => onChangeHour(Number(e.target.value))}
            className="flex-1 min-w-[70px] h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600 disabled:opacity-50"
          />
          <span className="text-[10px] font-medium text-slate-500 shrink-0">48h</span>
        </div>

        {/* Single Unified Preset Jump Pills + Opacity */}
        <div className="flex items-center justify-between sm:justify-end gap-2 w-full md:w-auto shrink-0">
          <div className="flex items-center gap-0.5">
            {PRESET_HOURS.map((h) => (
              <button
                key={h}
                type="button"
                disabled={disabled}
                onClick={() => onChangeHour(h)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                  hourOffset === h
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                +{h}h
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-1.5 border-l border-slate-200 pl-2">
            <label
              htmlFor="heatmap-opacity"
              className="text-[10px] font-medium text-slate-600 whitespace-nowrap tabular-nums"
            >
              Opacity {Math.round(opacity * 100)}%
            </label>
            <input
              id="heatmap-opacity"
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={opacity}
              disabled={!visible || !heatmap}
              onChange={(e) => onChangeOpacity(Number(e.target.value))}
              className="w-14 xl:w-16 h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-slate-700 disabled:opacity-40"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
