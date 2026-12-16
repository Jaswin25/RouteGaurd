import {
  CloudRain,
  CloudSnow,
  Thermometer,
  Wind,
} from 'lucide-react';
import type { Checkpoint } from '../types/route';
import { formatDateTime } from '../utils/formatters';
import { RiskBadge } from './RiskBadge';

interface CheckpointPopupProps {
  checkpoint: Checkpoint;
  routeName: string;
}

export function CheckpointPopup({ checkpoint, routeName }: CheckpointPopupProps) {
  const { weather } = checkpoint;

  return (
    <div className="w-72 bg-white text-slate-900 text-xs">
      <div className="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between pr-8">
        <div>
          <div className="font-semibold">
            {routeName} · Checkpoint #{checkpoint.checkpoint_number}
          </div>
          <div className="text-[11px] text-slate-300">
            {checkpoint.distance_miles.toFixed(1)} mi from origin
          </div>
        </div>
      </div>

      <div className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
              Estimated Arrival
            </div>
            <div className="font-semibold text-slate-900">
              {formatDateTime(checkpoint.eta_local)}
            </div>
          </div>
          <RiskBadge
            level={checkpoint.risk_level}
            label={checkpoint.risk_label}
            size="md"
          />
        </div>

        {checkpoint.weather_available && weather ? (
          <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-100 rounded-lg p-2.5">
            <div className="flex items-center gap-1.5">
              <Thermometer className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <div>
                <div className="text-[10px] text-slate-500">Temp</div>
                <div className="font-semibold text-slate-900">
                  {weather.temperature_f !== null ? `${weather.temperature_f}°F` : '--'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Wind className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <div>
                <div className="text-[10px] text-slate-500">Wind</div>
                <div className="font-semibold text-slate-900">
                  {weather.wind_speed_mph} mph
                  {weather.wind_gusts_mph !== null && (
                    <span className="text-[10px] font-normal text-slate-500">
                      {' '}
                      (g {weather.wind_gusts_mph})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <CloudRain className="h-3.5 w-3.5 text-blue-500 shrink-0" />
              <div>
                <div className="text-[10px] text-slate-500">Rainfall</div>
                <div className="font-semibold text-slate-900">
                  {weather.rain_in_hr.toFixed(2)} in/hr
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <CloudSnow className="h-3.5 w-3.5 text-sky-500 shrink-0" />
              <div>
                <div className="text-[10px] text-slate-500">Snowfall</div>
                <div className="font-semibold text-slate-900">
                  {weather.snow_in_hr.toFixed(2)} in/hr
                </div>
              </div>
            </div>

            <div className="col-span-2 pt-1 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
              <span className="text-slate-600">{weather.condition_text}</span>
              <span className="text-emerald-700 font-medium">Forecast verified</span>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-slate-600">
            Forecast Unavailable for this location or arrival hour.
          </div>
        )}

        <div className="text-[11px] text-slate-700 leading-relaxed bg-slate-50/70 rounded-md px-2.5 py-1.5 border border-slate-100">
          {checkpoint.risk_explanation}
        </div>
      </div>
    </div>
  );
}
