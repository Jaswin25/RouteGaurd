import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Clock,
  Navigation,
  RotateCcw,
  Sparkles,
  Weight,
} from 'lucide-react';
import type {
  LocationPoint,
  RouteEvaluationRequest,
  SamplingInterval,
} from '../types/route';
import {
  getLocalDatetimeInputValue,
  getTimezoneDisplayLabel,
  toTimezoneAwareIsoString,
} from '../utils/formatters';
import { AddressAutocomplete } from './AddressAutocomplete';

interface TripPlannerProps {
  isLoading: boolean;
  onSubmit: (request: RouteEvaluationRequest) => void;
  onReset: () => void;
}

const SAMPLE_ORIGIN: LocationPoint = {
  latitude: 41.8781,
  longitude: -87.6298,
  label: 'Chicago, IL',
};

const SAMPLE_DESTINATION: LocationPoint = {
  latitude: 39.7684,
  longitude: -86.1581,
  label: 'Indianapolis, IN',
};

export function TripPlanner({ isLoading, onSubmit, onReset }: TripPlannerProps) {
  const [origin, setOrigin] = useState<LocationPoint | null>(null);
  const [originText, setOriginText] = useState('');
  const [destination, setDestination] = useState<LocationPoint | null>(null);
  const [destinationText, setDestinationText] = useState('');
  const [departureInput, setDepartureInput] = useState(() =>
    getLocalDatetimeInputValue()
  );
  const [loadWeight, setLoadWeight] = useState('35000');
  const [samplingInterval, setSamplingInterval] = useState<SamplingInterval>(25);
  const [validationError, setValidationError] = useState<string | null>(null);

  const timezoneLabel = useMemo(
    () => getTimezoneDisplayLabel(departureInput),
    [departureInput]
  );

  function handleSwap() {
    const prevOrigin = origin;
    const prevOriginText = originText;
    setOrigin(destination);
    setOriginText(destinationText);
    setDestination(prevOrigin);
    setDestinationText(prevOriginText);
    setValidationError(null);
  }

  function handleReset() {
    setOrigin(null);
    setOriginText('');
    setDestination(null);
    setDestinationText('');
    setDepartureInput(getLocalDatetimeInputValue());
    setLoadWeight('35000');
    setSamplingInterval(25);
    setValidationError(null);
    onReset();
  }

  function handleSampleTrip() {
    const nowInput = getLocalDatetimeInputValue();
    setOrigin(SAMPLE_ORIGIN);
    setOriginText(SAMPLE_ORIGIN.label);
    setDestination(SAMPLE_DESTINATION);
    setDestinationText(SAMPLE_DESTINATION.label);
    setDepartureInput(nowInput);
    setLoadWeight('35000');
    setSamplingInterval(25);
    setValidationError(null);

    onSubmit({
      origin: SAMPLE_ORIGIN,
      destination: SAMPLE_DESTINATION,
      departure_time: toTimezoneAwareIsoString(nowInput),
      load_weight: 35000,
      sampling_interval: 25,
    });
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);

    if (!origin) {
      setValidationError('Please select a valid origin from the address suggestions.');
      return;
    }
    if (!destination) {
      setValidationError('Please select a valid destination from the address suggestions.');
      return;
    }
    if (
      Math.abs(origin.latitude - destination.latitude) < 1e-4 &&
      Math.abs(origin.longitude - destination.longitude) < 1e-4
    ) {
      setValidationError('Origin and destination must be different locations.');
      return;
    }
    if (!departureInput) {
      setValidationError('Please specify a valid departure date and time.');
      return;
    }

    const parsedWeight = Number(loadWeight);
    if (loadWeight.trim() === '' || Number.isNaN(parsedWeight) || parsedWeight < 0) {
      setValidationError('Load weight must be a non-negative number in pounds (lb).');
      return;
    }
    if (parsedWeight > 250000) {
      setValidationError('Load weight cannot exceed 250,000 lb.');
      return;
    }

    onSubmit({
      origin,
      destination,
      departure_time: toTimezoneAwareIsoString(departureInput),
      load_weight: parsedWeight,
      sampling_interval: samplingInterval,
    });
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className="bg-white rounded-xl border border-slate-200 shadow-xs p-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-slate-900">Trip Planner</h2>
          <p className="text-[10px] text-slate-500">
            Commercial corridor & weather evaluation
          </p>
        </div>

        <button
          type="button"
          onClick={handleSampleTrip}
          disabled={isLoading}
          className="inline-flex items-center gap-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="h-3 w-3 text-blue-600" />
          Sample Trip
        </button>
      </div>

      {/* Origin & Destination with Swap button */}
      <div className="space-y-1.5 relative">
        <AddressAutocomplete
          id="origin-input"
          label="Origin"
          placeholder="Search city, state, or address..."
          value={origin}
          queryText={originText}
          onQueryChange={setOriginText}
          onSelect={(pt) => {
            setOrigin(pt);
            setValidationError(null);
          }}
          disabled={isLoading}
          accentColor="emerald"
        />

        <div className="flex justify-end -my-1">
          <button
            type="button"
            onClick={handleSwap}
            disabled={isLoading}
            title="Swap origin and destination"
            aria-label="Swap origin and destination"
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <ArrowUpDown className="h-2.5 w-2.5" />
            Swap
          </button>
        </div>

        <AddressAutocomplete
          id="destination-input"
          label="Destination"
          placeholder="Search city, state, or address..."
          value={destination}
          queryText={destinationText}
          onQueryChange={setDestinationText}
          onSelect={(pt) => {
            setDestination(pt);
            setValidationError(null);
          }}
          disabled={isLoading}
          accentColor="rose"
        />
      </div>

      {/* Departure Time */}
      <div>
        <label
          htmlFor="departure-input"
          className="block text-[11px] font-medium text-slate-700 mb-1"
        >
          Departure Date & Time
        </label>
        <div className="relative">
          <Clock className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="departure-input"
            type="datetime-local"
            value={departureInput}
            disabled={isLoading}
            onChange={(e) => {
              setDepartureInput(e.target.value);
              setValidationError(null);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
          />
        </div>
        <div className="mt-1 text-[10px] text-slate-500 truncate">
          TZ: <span className="font-medium text-slate-700">{timezoneLabel}</span>
        </div>
      </div>

      {/* Load Weight & Sampling Interval */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="load-weight-input"
              className="block text-[11px] font-medium text-slate-700"
            >
              Load (lb)
            </label>
            <div className="flex items-center gap-0.5">
              {[20000, 35000, 45000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setLoadWeight(String(preset));
                    setValidationError(null);
                  }}
                  className={`px-1 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                    Number(loadWeight) === preset
                      ? 'bg-blue-100 text-blue-800'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                  }`}
                >
                  {preset / 1000}k
                </button>
              ))}
            </div>
          </div>
          <div className="relative">
            <Weight className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="load-weight-input"
              type="number"
              min={0}
              max={250000}
              step={500}
              value={loadWeight}
              disabled={isLoading}
              onChange={(e) => {
                setLoadWeight(e.target.value);
                setValidationError(null);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
            />
          </div>
        </div>

        <div>
          <span className="block text-[11px] font-medium text-slate-700 mb-1">
            Sample Interval
          </span>
          <div
            role="group"
            aria-label="Sample Interval"
            className="grid grid-cols-3 rounded-lg border border-slate-300 bg-slate-50 p-0.5 gap-0.5"
          >
            {([10, 25, 50] as SamplingInterval[]).map((interval) => (
              <button
                key={interval}
                type="button"
                disabled={isLoading}
                aria-pressed={samplingInterval === interval}
                onClick={() => setSamplingInterval(interval)}
                className={`py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  samplingInterval === interval
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                {interval} mi
              </button>
            ))}
          </div>
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700"
        >
          {validationError}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          type="submit"
          disabled={isLoading}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
        >
          <Navigation className="h-3.5 w-3.5" />
          {isLoading ? 'Evaluating Routes...' : 'Find Safest Routes'}
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={isLoading}
          title="Reset form"
          aria-label="Reset trip planner"
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1.5 text-slate-600 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </form>
  );
}
