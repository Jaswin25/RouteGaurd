"""REST API views for RouteGuard."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from django.conf import settings
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from routing.serializers import HeatmapRequestSerializer, RouteRequestSerializer
from routing.services.checkpoint_service import generate_checkpoints
from routing.services.geocoding_service import GeocodingError, geocode_query
from routing.services.heatmap_service import generate_corridor_heatmap
from routing.services.recommendation_service import recommend_safest_route
from routing.services.risk_service import evaluate_checkpoint_risk, summarize_route_risk
from routing.services.routing_service import (
    RoutingServiceError,
    generate_alternative_routes,
)
from routing.services.weather_service import (
    extract_weather_at_eta,
    fetch_hourly_forecasts_for_points,
)


class HealthCheckView(APIView):
    """Liveness and configuration health check endpoint."""

    def get(self, request: Request) -> Response:
        return Response(
            {
                "status": "ok",
                "service": "RouteGuard API",
                "routing_provider": settings.ROUTING_PROVIDER,
                "geocoding_provider": settings.GEOCODING_PROVIDER,
            },
            status=status.HTTP_200_OK,
        )


class GeocodeView(APIView):
    """Address and city/state autocomplete endpoint."""

    def get(self, request: Request) -> Response:
        query = (request.query_params.get("q") or "").strip()
        if len(query) < 2:
            return Response(
                {"error": "Query parameter 'q' must be at least 2 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            limit = int(request.query_params.get("limit", 6))
        except ValueError:
            limit = 6
        limit = max(1, min(10, limit))

        try:
            results = geocode_query(query, limit=limit)
        except GeocodingError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response({"query": query, "results": results}, status=status.HTTP_200_OK)


class RoutesEvaluationView(APIView):
    """Generate up to 3 alternative truck routes, weather checkpoints, and safety ranking."""

    def post(self, request: Request) -> Response:
        serializer = RouteRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid trip parameters.", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        origin = data["origin"]
        destination = data["destination"]
        departure_dt: datetime = data["departure_time"]
        load_weight: float = float(data["load_weight"])
        sampling_interval: float = float(data["sampling_interval"])

        try:
            routing_result = generate_alternative_routes(
                origin_lat=origin["latitude"],
                origin_lon=origin["longitude"],
                dest_lat=destination["latitude"],
                dest_lon=destination["longitude"],
                load_weight_lb=load_weight,
            )
        except RoutingServiceError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        raw_routes = routing_result["routes"]
        warnings: list[str] = list(routing_result["warnings"])

        # Step 1: Build checkpoints along every route
        prepared_routes: list[dict[str, Any]] = []
        all_checkpoint_coords: list[tuple[float, float]] = []
        checkpoint_refs: list[tuple[int, int]] = []  # (route_idx, cp_idx)

        for r_idx, raw_route in enumerate(raw_routes):
            cp_bundle = generate_checkpoints(
                coordinates=raw_route["coordinates"],
                total_distance_miles=raw_route["distance_miles"],
                total_duration_seconds=raw_route["duration_seconds"],
                departure_dt=departure_dt,
                sampling_interval_miles=sampling_interval,
                maneuvers=raw_route.get("maneuvers"),
            )
            prepared_routes.append(
                {
                    "raw": raw_route,
                    "cp_bundle": cp_bundle,
                }
            )
            for c_idx, cp in enumerate(cp_bundle["checkpoints"]):
                all_checkpoint_coords.append((cp["latitude"], cp["longitude"]))
                checkpoint_refs.append((r_idx, c_idx))

        # Step 2: Batch-fetch Open-Meteo hourly forecasts for all checkpoints
        forecasts_by_flat_idx = fetch_hourly_forecasts_for_points(
            all_checkpoint_coords, forecast_days=7
        )

        # Map forecasts back onto checkpoints
        flat_lookup: dict[tuple[int, int], dict[str, Any] | None] = {
            ref: forecasts_by_flat_idx.get(flat_idx)
            for flat_idx, ref in enumerate(checkpoint_refs)
        }

        # Step 3: Evaluate weather & risk per checkpoint and summarize every route
        evaluated_routes: list[dict[str, Any]] = []
        any_proportional_eta = False
        any_missing_weather = False

        for r_idx, item in enumerate(prepared_routes):
            raw_route = item["raw"]
            cp_bundle = item["cp_bundle"]
            if cp_bundle["eta_method"] == "proportional":
                any_proportional_eta = True

            enriched_checkpoints: list[dict[str, Any]] = []
            for c_idx, cp in enumerate(cp_bundle["checkpoints"]):
                forecast = flat_lookup.get((r_idx, c_idx))
                eta_utc_dt = datetime.fromisoformat(cp["eta_utc"])
                weather = extract_weather_at_eta(forecast, eta_utc_dt)

                if weather is None:
                    any_missing_weather = True
                    risk_res = evaluate_checkpoint_risk(
                        wind_mph=None,
                        rain_in_hr=None,
                        snow_in_hr=None,
                        load_weight_lb=load_weight,
                    )
                else:
                    risk_res = evaluate_checkpoint_risk(
                        wind_mph=weather["wind_speed_mph"],
                        rain_in_hr=weather["rain_in_hr"],
                        snow_in_hr=weather["snow_in_hr"],
                        load_weight_lb=load_weight,
                    )

                enriched_checkpoints.append(
                    {
                        **cp,
                        "weather_available": risk_res.weather_available,
                        "weather": weather,
                        "risk_level": risk_res.risk_level,
                        "risk_label": risk_res.risk_label,
                        "wind_risk": risk_res.wind_risk,
                        "rain_risk": risk_res.rain_risk,
                        "snow_risk": risk_res.snow_risk,
                        "load_override_risk": risk_res.load_override_risk,
                        "risk_explanation": risk_res.explanation,
                    }
                )

            summary, segments = summarize_route_risk(
                checkpoints=enriched_checkpoints,
                total_distance_miles=raw_route["distance_miles"],
                total_duration_seconds=raw_route["duration_seconds"],
                departure_time_iso=cp_bundle["departure_local"],
                arrival_time_iso=cp_bundle["arrival_local"],
            )

            # Strip internal segment_coordinates_to_next from checkpoint payloads to keep JSON clean
            clean_checkpoints = [
                {k: v for k, v in cp.items() if k != "segment_coordinates_to_next"}
                for cp in enriched_checkpoints
            ]

            geojson_coords = [
                [round(lon, 6), round(lat, 6)] for lat, lon in raw_route["coordinates"]
            ]

            route_id = f"route-{r_idx + 1}"
            evaluated_routes.append(
                {
                    "route_id": route_id,
                    "name": f"Route {r_idx + 1}",
                    "highways": raw_route.get("highways", []),
                    "has_tolls": raw_route.get("has_tolls", False),
                    "has_ferry": raw_route.get("has_ferry", False),
                    "eta_method": cp_bundle["eta_method"],
                    "geometry": {
                        "type": "LineString",
                        "coordinates": geojson_coords,
                    },
                    "summary": summary,
                    "checkpoints": clean_checkpoints,
                    "segments": segments,
                    "is_recommended": False,
                }
            )

        if any_proportional_eta:
            warnings.append(
                "Segment-level routing durations were unavailable for one or more routes; "
                "checkpoint arrival times were approximated proportionally by route distance."
            )
        if any_missing_weather:
            warnings.append(
                "Weather forecast data was unavailable or outside the forecast window for one or "
                "more checkpoints. Missing segments are marked Unknown and never treated as Low risk."
            )

        recommendation = recommend_safest_route(evaluated_routes)
        rec_id = recommendation["recommended_route_id"]
        for route in evaluated_routes:
            route["is_recommended"] = route["route_id"] == rec_id

        return Response(
            {
                "routes": evaluated_routes,
                "recommended_route_id": rec_id,
                "recommendation_status": recommendation["status"],
                "recommendation_explanation": recommendation["explanation"],
                "weather_coverage_status": recommendation["weather_coverage_status"],
                "routing_provider": routing_result["provider"],
                "routing_profile": routing_result["routing_profile"],
                "truck_restrictions_supported": routing_result["truck_restrictions_supported"],
                "warnings": warnings,
                "metadata": {
                    "departure_time": departure_dt.isoformat(),
                    "load_weight_lb": load_weight,
                    "sampling_interval_miles": int(sampling_interval),
                },
            },
            status=status.HTTP_200_OK,
        )


class WeatherHeatmapView(APIView):
    """Generate 0-48h gridded weather risk forecast data across the route corridor."""

    def post(self, request: Request) -> Response:
        serializer = HeatmapRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Invalid heatmap parameters.", "details": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        try:
            heatmap = generate_corridor_heatmap(
                route_geometries=data["route_geometries"],
                reference_time=data["reference_time"],
                load_weight_lb=float(data["load_weight"]),
                hours=int(data["hours"]),
            )
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            return Response(
                {"error": f"Failed to generate corridor heatmap: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(heatmap, status=status.HTTP_200_OK)
