import { useState } from 'react';
import {
  GitCompare,
  Settings,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';

interface HeaderProps {
  routeCount: number;
  tripLabel?: string;
  routingProvider?: string;
  routingProfile?: string;
  truckRestrictionsSupported?: boolean;
  onOpenComparison: () => void;
}

export function Header({
  routeCount,
  tripLabel,
  routingProvider,
  routingProfile,
  truckRestrictionsSupported,
  onOpenComparison,
}: HeaderProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <header className="h-11 shrink-0 bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-4 flex items-center justify-between gap-2.5 z-40">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-md bg-blue-600 flex items-center justify-center shadow-xs shrink-0">
            <ShieldCheck className="h-4 w-4 text-white" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold tracking-tight text-white">
              RouteGuard
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-slate-800 border border-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-300 shrink-0">
              <Truck className="h-3 w-3 text-blue-400" />
              Weather Routing
            </span>
            {tripLabel && (
              <span className="hidden md:inline-flex items-center rounded bg-slate-800/80 border border-slate-700/80 px-2 py-0.5 text-[10px] font-medium text-slate-200 truncate max-w-[260px] lg:max-w-[340px]">
                {tripLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {routeCount > 1 && (
            <button
              type="button"
              onClick={onOpenComparison}
              className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-100 transition-colors cursor-pointer"
            >
              <GitCompare className="h-3 w-3 text-blue-400" />
              <span className="hidden sm:inline">Compare</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Routing Settings"
            className="inline-flex items-center gap-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
          >
            <Settings className="h-3 w-3 text-slate-300" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </header>

      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">RouteGuard System & Risk Rules</h2>
                <p className="text-xs text-slate-400">
                  Active routing configuration and deterministic threshold reference
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div>
                  <div className="text-slate-500 font-medium">Routing Engine</div>
                  <div className="text-slate-900 font-semibold mt-0.5 uppercase">
                    {routingProvider || 'Valhalla'} ({routingProfile || 'truck'})
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-medium">Truck Restrictions</div>
                  <div className="text-slate-900 font-semibold mt-0.5">
                    {truckRestrictionsSupported === false
                      ? 'Not Supported (Car Profile)'
                      : 'Height, Weight & HGV Enabled'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-medium">Weather Source</div>
                  <div className="text-slate-900 font-semibold mt-0.5">
                    Open-Meteo Hourly Forecast
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-medium">Units</div>
                  <div className="text-slate-900 font-semibold mt-0.5">
                    mi, mph, in/hr, °F, lb
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  Commercial Truck Load Override Rules
                </h3>
                <ul className="space-y-1.5 text-slate-600 list-disc pl-4">
                  <li>
                    <strong className="text-slate-900">Wind ≥ 55 mph:</strong> No Travel for any load weight.
                  </li>
                  <li>
                    <strong className="text-slate-900">Wind 45–54.9 mph & Load &gt; 30,000 lb:</strong> Elevated to No Travel.
                  </li>
                  <li>
                    <strong className="text-slate-900">Wind 35–44.9 mph & Load &gt; 40,000 lb:</strong> Elevated to Severe (unless No Travel).
                  </li>
                  <li>
                    <strong className="text-slate-900">Rain &gt; 1.00 in/hr or Snow &gt; 3.0 in/hr:</strong> No Travel.
                  </li>
                </ul>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
