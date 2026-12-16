import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { ForecastSlider } from '../components/ForecastSlider';
import { Header } from '../components/Header';
import { LoadingState } from '../components/LoadingState';
import { RouteCard } from '../components/RouteCard';
import { RouteComparison } from '../components/RouteComparison';
import { RouteMap } from '../components/RouteMap';
import { TripPlanner } from '../components/TripPlanner';
import { ErrorState } from '../components/ErrorState';
import { useRoutes } from '../hooks/useRoutes';
import { useWeatherHeatmap } from '../hooks/useWeatherHeatmap';
import type { LocationPoint, RouteEvaluationRequest } from '../types/route';

export function Dashboard() {
  const { data, isLoading, error, evaluate, reset } = useRoutes();
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(true);
  const [lastRequest, setLastRequest] = useState<RouteEvaluationRequest | null>(null);

  const routes = data?.routes ?? [];

  const activeRouteId = useMemo(() => {
    if (selectedRouteId && routes.some((r) => r.route_id === selectedRouteId)) {
      return selectedRouteId;
    }
    return data?.recommended_route_id ?? routes[0]?.route_id ?? null;
  }, [selectedRouteId, routes, data?.recommended_route_id]);

  const heatmapState = useWeatherHeatmap({
    routes,
    referenceTime: data?.metadata.departure_time ?? null,
    loadWeight: data?.metadata.load_weight_lb ?? 35000,
    enabled: routes.length > 0,
  });

  async function handlePlanSubmit(request: RouteEvaluationRequest) {
    setLastRequest(request);
    setSelectedRouteId(null);
    try {
      const response = await evaluate(request);
      const defaultId =
        response.recommended_route_id ?? response.routes[0]?.route_id ?? null;
      setSelectedRouteId(defaultId);
      setFitTrigger((c) => c + 1);
      // Collapse mobile drawer slightly or keep open? Keep results visible on desktop; on mobile user can collapse to inspect map
    } catch {
      // Error surfaced via useRoutes().error
    }
  }

  function handleReset() {
    reset();
    setSelectedRouteId(null);
    setLastRequest(null);
  }

  function handleSelectAndFit(routeId: string) {
    setSelectedRouteId(routeId);
    setFitTrigger((c) => c + 1);
    setMobileSheetOpen(false);
  }

  const originPoint: LocationPoint | null = lastRequest
    ? {
        latitude: lastRequest.origin.latitude,
        longitude: lastRequest.origin.longitude,
        label: lastRequest.origin.label || 'Origin',
      }
    : null;

  const destinationPoint: LocationPoint | null = lastRequest
    ? {
        latitude: lastRequest.destination.latitude,
        longitude: lastRequest.destination.longitude,
        label: lastRequest.destination.label || 'Destination',
      }
    : null;

  const tripLabel =
    lastRequest?.origin.label && lastRequest?.destination.label
      ? `${lastRequest.origin.label} → ${lastRequest.destination.label} · ${lastRequest.load_weight.toLocaleString()} lb`
      : undefined;

  const recommendedRoute = useMemo(
    () => routes.find((r) => r.route_id === data?.recommended_route_id) ?? null,
    [routes, data?.recommended_route_id]
  );

  const sidebarContent = (
    <div className="p-3 space-y-3">
      <TripPlanner
        isLoading={isLoading}
        onSubmit={handlePlanSubmit}
        onReset={handleReset}
      />

      {error && <ErrorState message={error} onDismiss={reset} />}

      {isLoading && <LoadingState />}

      {!isLoading && data && (
        <div className="space-y-3">
          {/* Recommendation Summary Banner */}
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              data.recommendation_status === 'recommended'
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                : data.recommendation_status === 'no_safe_route'
                  ? 'border-red-300 bg-red-50 text-red-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {data.recommendation_status === 'recommended' ? (
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-semibold">
                  {data.recommendation_status === 'recommended'
                    ? 'Safest Route Recommended'
                    : data.recommendation_status === 'no_safe_route'
                      ? 'Unsafe Conditions Across All Routes'
                      : 'Weather Verification Incomplete'}
                </div>
                <p className="leading-relaxed opacity-90">
                  {data.recommendation_explanation}
                </p>
              </div>
            </div>
          </div>

          {/* Warnings (e.g. fewer than 3 routes, proportional ETA, car profile) */}
          {data.warnings.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
              {data.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <Info className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Route Results Header */}
          <div className="flex items-center justify-between pt-1">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Route Results ({routes.length})
            </h2>
            {routes.length > 1 && (
              <button
                type="button"
                onClick={() => setComparisonOpen(true)}
                className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                Compare all
              </button>
            )}
          </div>

          <div className="space-y-3">
            {routes.map((route) => (
              <RouteCard
                key={route.route_id}
                route={route}
                isSelected={route.route_id === activeRouteId}
                onSelect={() => setSelectedRouteId(route.route_id)}
                onShowOnMap={() => handleSelectAndFit(route.route_id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-slate-50 overflow-hidden">
      <Header
        routeCount={routes.length}
        tripLabel={tripLabel}
        routingProvider={data?.routing_provider}
        routingProfile={data?.routing_profile}
        truckRestrictionsSupported={data?.truck_restrictions_supported}
        onOpenComparison={() => setComparisonOpen(true)}
      />

      {/* Main Workspace: Desktop/Tablet (md+) 30/70 Split, Mobile (<md) Map + Collapsible Bottom Sheet */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 relative">
        {/* Unified Responsive Sidebar (~28-30% on md+, Collapsible Bottom Drawer on <md) */}
        <aside
          className={`bg-slate-50 border-slate-200 flex flex-col z-30 md:static md:w-[295px] lg:w-[325px] xl:w-[350px] md:shrink-0 md:border-r md:border-t-0 md:rounded-none md:shadow-none md:max-h-none absolute inset-x-0 bottom-0 border-t rounded-t-2xl shadow-2xl transition-all duration-300 ${
            mobileSheetOpen ? 'max-h-[74%]' : 'max-h-10'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileSheetOpen((prev) => !prev)}
            className="md:hidden h-10 shrink-0 px-3.5 flex items-center justify-between border-b border-slate-200 bg-white rounded-t-2xl cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-1.5 w-8 rounded-full bg-slate-300 shrink-0" />
              <span className="text-xs font-semibold text-slate-800 truncate">
                {routes.length > 0
                  ? `${routes.length} Route${routes.length > 1 ? 's' : ''}${
                      recommendedRoute ? ` · Best: ${recommendedRoute.name}` : ''
                    }`
                  : 'Trip Planner'}
              </span>
            </div>
            {mobileSheetOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" />
            )}
          </button>

          <div
            className={`${
              mobileSheetOpen ? 'block' : 'hidden md:block'
            } overflow-y-auto custom-scrollbar flex-1`}
          >
            {sidebarContent}
          </div>
        </aside>

        {/* Map Canvas (~70% on desktop, full height on mobile) */}
        <main className="flex-1 min-h-0 relative">
          <RouteMap
            routes={routes}
            selectedRouteId={activeRouteId}
            onSelectRoute={(rid) => {
              setSelectedRouteId(rid);
              setFitTrigger((c) => c + 1);
            }}
            origin={originPoint}
            destination={destinationPoint}
            heatmap={heatmapState.heatmap}
            heatmapFrame={heatmapState.currentFrame}
            heatmapOpacity={heatmapState.opacity}
            fitTrigger={fitTrigger}
          />
        </main>
      </div>

      {/* Bottom 0h-48h Weather Forecast Timeline */}
      <ForecastSlider
        heatmap={heatmapState.heatmap}
        currentFrame={heatmapState.currentFrame}
        isLoading={heatmapState.isLoading}
        error={heatmapState.error}
        hourOffset={heatmapState.hourOffset}
        isPlaying={heatmapState.isPlaying}
        opacity={heatmapState.opacity}
        visible={true}
        onChangeHour={heatmapState.setHourOffset}
        onTogglePlay={heatmapState.togglePlay}
        onPrev={heatmapState.stepPrev}
        onNext={heatmapState.stepNext}
        onReset={heatmapState.resetSlider}
        onChangeOpacity={heatmapState.setOpacity}
      />

      <RouteComparison
        routes={routes}
        isOpen={comparisonOpen}
        onClose={() => setComparisonOpen(false)}
        onSelectRoute={handleSelectAndFit}
      />
    </div>
  );
}
