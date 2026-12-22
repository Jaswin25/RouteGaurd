"""Alternative truck-aware route generation service.

Supports Valhalla (default, free truck costing + alternates), GraphHopper,
OpenRouteService, and OSRM. Deduplicates near-identical routes and attempts
perpendicular via-waypoints when fewer than 3 distinct routes are returned.
Never fabricates routes or duplicates an existing path.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any

import httpx
from django.conf import settings
from django.core.cache import cache

from routing.services.checkpoint_service import decode_polyline, haversine_miles

_ROUTING_CLIENT_LOCK = threading.Lock()
_ROUTING_CLIENT: httpx.Client | None = None


def _get_routing_client() -> httpx.Client:
    global _ROUTING_CLIENT
    with _ROUTING_CLIENT_LOCK:
        if _ROUTING_CLIENT is None or _ROUTING_CLIENT.is_closed:
            _ROUTING_CLIENT = httpx.Client(
                timeout=settings.EXTERNAL_API_TIMEOUT_SECONDS,
                limits=httpx.Limits(max_connections=16, max_keepalive_connections=8),
                headers={"User-Agent": "RouteGuard/1.0"},
            )
        return _ROUTING_CLIENT


class RoutingServiceError(Exception):
    """Raised when the upstream routing engine fails or returns no valid routes."""


class _ValhallaBadRequest(Exception):
    """Internal exception carrying Valhalla 4xx error code and message."""

    def __init__(self, error_code: int | None, message: str) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message


def _normalize_highway_name(raw_name: str) -> str:
    cleaned = raw_name.strip()
    cleaned = re.sub(r"\bInterstate\s+", "I-", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bI\s+(\d+)", r"I-\1", cleaned)
    cleaned = re.sub(r"\bUS\s+(\d+)", r"US-\1", cleaned)
    return cleaned


def _extract_major_highways(maneuvers: list[dict[str, Any]]) -> list[str]:
    """Identify the primary highways by total distance traveled."""
    dist_by_road: dict[str, float] = {}
    for m in maneuvers:
        length = float(m.get("length", 0.0) or 0.0)
        names = m.get("street_names") or []
        for raw in names:
            if not raw:
                continue
            name = _normalize_highway_name(str(raw))
            dist_by_road[name] = dist_by_road.get(name, 0.0) + length

    if not dist_by_road:
        return []

    # Prioritize numbered highways (I-, US-, State routes), then longest roads
    def sort_key(item: tuple[str, float]) -> tuple[int, float]:
        road, dist = item
        is_highway = 1 if re.match(r"^(I-|US-|[A-Z]{2}[-\s]?\d+)", road) else 0
        return (is_highway, dist)

    sorted_roads = sorted(dist_by_road.items(), key=sort_key, reverse=True)
    return [road for road, _ in sorted_roads[:3]]


def _sample_points(coords: list[tuple[float, float]], count: int = 24) -> list[tuple[float, float]]:
    if len(coords) <= count:
        return coords
    step = (len(coords) - 1) / (count - 1)
    return [coords[round(i * step)] for i in range(count)]


def _routes_are_too_similar(
    coords_a: list[tuple[float, float]],
    dist_a: float,
    coords_b: list[tuple[float, float]],
    dist_b: float,
) -> bool:
    """Return True if two routes substantially share the same corridor."""
    if not coords_a or not coords_b:
        return False

    samples_a = _sample_points(coords_a, 24)
    samples_b = _sample_points(coords_b, 24)
    threshold_miles = max(1.25, min(dist_a, dist_b) * 0.025)

    close_count = 0
    for lat_b, lon_b in samples_b:
        min_d = min(haversine_miles(lat_b, lon_b, lat_a, lon_a) for lat_a, lon_a in samples_a)
        if min_d <= threshold_miles:
            close_count += 1

    overlap_ratio = close_count / len(samples_b)
    dist_diff_ratio = abs(dist_a - dist_b) / max(dist_a, dist_b, 1e-6)
    return overlap_ratio >= 0.85 and dist_diff_ratio < 0.08


def _compute_via_waypoints(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
) -> list[tuple[float, float]]:
    """Compute perpendicular offset waypoints around the trip midpoint."""
    mid_lat = (origin_lat + dest_lat) / 2.0
    mid_lon = (origin_lon + dest_lon) / 2.0

    # Local planar approximation in miles for clean perpendicular offsets
    cos_lat = max(0.2, math.cos(math.radians(mid_lat)))
    dx = (dest_lon - origin_lon) * 69.172 * cos_lat
    dy = (dest_lat - origin_lat) * 69.0
    chord_miles = math.hypot(dx, dy)
    if chord_miles < 5.0:
        return []

    # Unit perpendicular vector (-dy, dx) / chord
    perp_x = -dy / chord_miles
    perp_y = dx / chord_miles

    waypoints: list[tuple[float, float]] = []
    for fraction in (0.18, -0.18, 0.30, -0.30):
        offset_miles = chord_miles * fraction
        via_lat = mid_lat + (perp_y * offset_miles) / 69.0
        via_lon = mid_lon + (perp_x * offset_miles) / (69.172 * cos_lat)
        waypoints.append((round(via_lat, 5), round(via_lon, 5)))
    return waypoints


def _parse_valhalla_trip(trip: dict[str, Any]) -> dict[str, Any] | None:
    legs = trip.get("legs") or []
    if not legs:
        return None

    all_coords: list[tuple[float, float]] = []
    all_maneuvers: list[dict[str, Any]] = []
    index_offset = 0

    for leg in legs:
        leg_coords = decode_polyline(leg.get("shape", ""), precision=6)
        if not leg_coords:
            continue

        if all_coords:
            # Avoid duplicating the connecting vertex between legs
            leg_coords_to_append = leg_coords[1:]
            base_offset = index_offset - 1
        else:
            leg_coords_to_append = leg_coords
            base_offset = index_offset

        for m in leg.get("maneuvers") or []:
            m_copy = dict(m)
            m_copy["begin_shape_index"] = int(m.get("begin_shape_index", 0)) + base_offset
            m_copy["end_shape_index"] = int(m.get("end_shape_index", 0)) + base_offset
            all_maneuvers.append(m_copy)

        all_coords.extend(leg_coords_to_append)
        index_offset = len(all_coords)

    if len(all_coords) < 2:
        return None

    summary = trip.get("summary") or {}
    distance_miles = float(summary.get("length", 0.0) or 0.0)
    duration_seconds = float(summary.get("time", 0.0) or 0.0)
    if distance_miles <= 0 or duration_seconds <= 0:
        return None

    highways = _extract_major_highways(all_maneuvers)
    return {
        "coordinates": all_coords,
        "distance_miles": distance_miles,
        "duration_seconds": duration_seconds,
        "maneuvers": all_maneuvers,
        "highways": highways,
        "has_tolls": bool(summary.get("has_tolls", False)),
        "has_ferry": bool(summary.get("has_ferry", False)),
    }


def _valhalla_request(
    locations: list[dict[str, Any]],
    load_weight_lb: float,
    alternates: int = 0,
) -> dict[str, Any]:
    weight_metric_tons = round(max(1.5, load_weight_lb * 0.00045359237), 2)
    payload = {
        "locations": locations,
        "costing": "truck",
        "costing_options": {
            "truck": {
                "height": 4.11,
                "width": 2.6,
                "length": 16.5,
                "weight": weight_metric_tons,
                "axle_load": 9.0,
                "hazmat": False,
            }
        },
        "units": "miles",
        "alternates": alternates,
        "language": "en-US",
    }
    url = f"{settings.VALHALLA_BASE_URL}/route"
    resp = _get_routing_client().post(url, json=payload)
    if 400 <= resp.status_code < 500:
        err_code: int | None = None
        err_msg = resp.text[:250]
        try:
            err_json = resp.json()
            err_code = err_json.get("error_code")
            err_msg = err_json.get("error") or err_msg
        except ValueError:
            pass
        raise _ValhallaBadRequest(err_code, str(err_msg))
    resp.raise_for_status()
    return resp.json()


def _stitch_parsed_routes(parts: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Concatenate sequential Valhalla truck legs into one continuous route."""
    if not parts:
        return None
    all_coords: list[tuple[float, float]] = []
    all_maneuvers: list[dict[str, Any]] = []
    total_dist = 0.0
    total_dur = 0.0
    has_tolls = False
    has_ferry = False

    for part in parts:
        coords = part["coordinates"]
        if not coords:
            continue
        if all_coords:
            offset = len(all_coords) - 1
            all_coords.extend(coords[1:])
        else:
            offset = 0
            all_coords.extend(coords)

        for m in part.get("maneuvers") or []:
            m_copy = dict(m)
            m_copy["begin_shape_index"] = int(m.get("begin_shape_index", 0)) + offset
            m_copy["end_shape_index"] = int(m.get("end_shape_index", 0)) + offset
            all_maneuvers.append(m_copy)

        total_dist += float(part["distance_miles"])
        total_dur += float(part["duration_seconds"])
        has_tolls = has_tolls or bool(part.get("has_tolls"))
        has_ferry = has_ferry or bool(part.get("has_ferry"))

    if len(all_coords) < 2 or total_dist <= 0 or total_dur <= 0:
        return None

    return {
        "coordinates": all_coords,
        "distance_miles": total_dist,
        "duration_seconds": total_dur,
        "maneuvers": all_maneuvers,
        "highways": _extract_major_highways(all_maneuvers),
        "has_tolls": has_tolls,
        "has_ferry": has_ferry,
    }


def _fetch_valhalla_long_haul(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    load_weight_lb: float,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Route trips >1,500 km by chunking into sequential truck-routed segments."""
    chord_miles = haversine_miles(origin_lat, origin_lon, dest_lat, dest_lon)
    num_chunks = max(2, min(5, math.ceil(chord_miles / 600.0)))

    mid_lat = (origin_lat + dest_lat) / 2.0
    cos_lat = max(0.2, math.cos(math.radians(mid_lat)))
    dx = (dest_lon - origin_lon) * 69.172 * cos_lat
    dy = (dest_lat - origin_lat) * 69.0
    chord_len = max(1.0, math.hypot(dx, dy))
    perp_x = -dy / chord_len
    perp_y = dx / chord_len

    def _route_corridor(offset_frac: float) -> dict[str, Any] | None:
        anchors: list[tuple[float, float]] = [(origin_lat, origin_lon)]
        for k in range(1, num_chunks):
            t = k / num_chunks
            base_lat = origin_lat + (dest_lat - origin_lat) * t
            base_lon = origin_lon + (dest_lon - origin_lon) * t
            # Parabolic arch offset peaks at midpoint
            arch = 4.0 * t * (1.0 - t) * chord_miles * offset_frac
            lat = base_lat + (perp_y * arch) / 69.0
            lon = base_lon + (perp_x * arch) / (69.172 * cos_lat)
            anchors.append((round(lat, 5), round(lon, 5)))
        anchors.append((dest_lat, dest_lon))

        leg_pairs = list(zip(anchors[:-1], anchors[1:]))

        def _run_leg(idx_pair: tuple[int, tuple[tuple[float, float], tuple[float, float]]]):
            idx, (p_a, p_b) = idx_pair
            locs = [
                {"lat": p_a[0], "lon": p_a[1], "type": "break"},
                {"lat": p_b[0], "lon": p_b[1], "type": "break"},
            ]
            data = _valhalla_request(locs, load_weight_lb, alternates=0)
            trip = data.get("trip")
            return idx, (_parse_valhalla_trip(trip) if trip else None)

        parts_by_idx: dict[int, dict[str, Any] | None] = {}
        try:
            with ThreadPoolExecutor(max_workers=4) as executor:
                for idx, parsed in executor.map(_run_leg, enumerate(leg_pairs)):
                    parts_by_idx[idx] = parsed
        except (_ValhallaBadRequest, httpx.HTTPError):
            return None

        ordered = [parts_by_idx.get(i) for i in range(len(leg_pairs))]
        if any(p is None for p in ordered):
            return None
        return _stitch_parsed_routes([p for p in ordered if p is not None])

    unique_routes: list[dict[str, Any]] = []
    for frac in (0.0, 0.14, -0.14):
        cand = _route_corridor(frac)
        if cand and not any(
            _routes_are_too_similar(
                ex["coordinates"], ex["distance_miles"], cand["coordinates"], cand["distance_miles"]
            )
            for ex in unique_routes
        ):
            unique_routes.append(cand)

    warnings: list[str] = []
    if not unique_routes:
        raise RoutingServiceError(
            "Unable to compute a long-haul truck route between these locations."
        )
    if len(unique_routes) < 3:
        warnings.append(
            f"The truck routing engine returned {len(unique_routes)} distinct valid "
            f"long-haul truck corridor(s); duplicate routes were not fabricated."
        )
    return unique_routes[:3], warnings


def _fetch_valhalla_routes(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    load_weight_lb: float,
) -> tuple[list[dict[str, Any]], list[str]]:
    chord_miles = haversine_miles(origin_lat, origin_lon, dest_lat, dest_lon)
    if chord_miles > 780.0:
        return _fetch_valhalla_long_haul(
            origin_lat, origin_lon, dest_lat, dest_lon, load_weight_lb
        )

    warnings: list[str] = []
    candidates: list[dict[str, Any]] = []

    base_locations = [
        {"lat": origin_lat, "lon": origin_lon, "type": "break"},
        {"lat": dest_lat, "lon": dest_lon, "type": "break"},
    ]
    try:
        data = _valhalla_request(base_locations, load_weight_lb, alternates=2)
    except _ValhallaBadRequest as exc:
        if exc.error_code == 154:
            return _fetch_valhalla_long_haul(
                origin_lat, origin_lon, dest_lat, dest_lon, load_weight_lb
            )
        # Retry without alternates in case alternates triggered 400
        try:
            data = _valhalla_request(base_locations, load_weight_lb, alternates=0)
        except _ValhallaBadRequest as retry_exc:
            if retry_exc.error_code == 154:
                return _fetch_valhalla_long_haul(
                    origin_lat, origin_lon, dest_lat, dest_lon, load_weight_lb
                )
            raise RoutingServiceError(
                f"No drivable truck route found: {retry_exc.message}"
            ) from retry_exc

    if data.get("trip"):
        parsed = _parse_valhalla_trip(data["trip"])
        if parsed:
            candidates.append(parsed)

    for alt in data.get("alternates") or []:
        trip = alt.get("trip")
        if trip:
            parsed = _parse_valhalla_trip(trip)
            if parsed:
                candidates.append(parsed)

    unique_routes: list[dict[str, Any]] = []
    for cand in candidates:
        if not any(
            _routes_are_too_similar(
                existing["coordinates"],
                existing["distance_miles"],
                cand["coordinates"],
                cand["distance_miles"],
            )
            for existing in unique_routes
        ):
            unique_routes.append(cand)

    # If fewer than 3 distinct routes, explore truck-valid via-waypoints
    if len(unique_routes) < 3 and unique_routes:
        primary_dist = unique_routes[0]["distance_miles"]
        via_points = _compute_via_waypoints(origin_lat, origin_lon, dest_lat, dest_lon)
        via_results: list[dict[str, Any]] = []

        def _query_via(via: tuple[float, float]) -> dict[str, Any] | None:
            locs = [
                {"lat": origin_lat, "lon": origin_lon, "type": "break"},
                {"lat": via[0], "lon": via[1], "type": "through"},
                {"lat": dest_lat, "lon": dest_lon, "type": "break"},
            ]
            try:
                resp_data = _valhalla_request(locs, load_weight_lb, alternates=0)
                if resp_data.get("trip"):
                    return _parse_valhalla_trip(resp_data["trip"])
            except (_ValhallaBadRequest, httpx.HTTPError):
                return None
            return None

        with ThreadPoolExecutor(max_workers=4) as executor:
            futures = [executor.submit(_query_via, vp) for vp in via_points]
            for fut in as_completed(futures):
                res = fut.result()
                if res:
                    via_results.append(res)

        via_results.sort(key=lambda r: r["duration_seconds"])
        for cand in via_results:
            if len(unique_routes) >= 3:
                break
            if cand["distance_miles"] > primary_dist * 1.65:
                continue
            if not any(
                _routes_are_too_similar(
                    existing["coordinates"],
                    existing["distance_miles"],
                    cand["coordinates"],
                    cand["distance_miles"],
                )
                for existing in unique_routes
            ):
                unique_routes.append(cand)

    if len(unique_routes) < 3:
        warnings.append(
            f"The truck routing engine returned {len(unique_routes)} distinct valid "
            f"truck corridor(s) between these locations; duplicate routes were not fabricated."
        )

    return unique_routes[:3], warnings


def _fetch_graphhopper_routes(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
) -> tuple[list[dict[str, Any]], list[str]]:
    if not settings.GRAPHHOPPER_API_KEY:
        raise RoutingServiceError("GRAPHHOPPER_API_KEY is not configured.")
    url = "https://graphhopper.com/api/1/route"
    params = [
        ("point", f"{origin_lat},{origin_lon}"),
        ("point", f"{dest_lat},{dest_lon}"),
        ("profile", "truck"),
        ("algorithm", "alternative_route"),
        ("alternative_route.max_paths", "3"),
        ("alternative_route.max_weight_factor", "1.5"),
        ("alternative_route.max_share_factor", "0.7"),
        ("points_encoded", "false"),
        ("instructions", "true"),
        ("key", settings.GRAPHHOPPER_API_KEY),
    ]
    with httpx.Client(timeout=settings.EXTERNAL_API_TIMEOUT_SECONDS) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        data = resp.json()

    routes: list[dict[str, Any]] = []
    for path in data.get("paths", []):
        raw_coords = (path.get("points") or {}).get("coordinates") or []
        coords = [(float(c[1]), float(c[0])) for c in raw_coords]
        if len(coords) < 2:
            continue
        dist_miles = float(path.get("distance", 0.0)) * 0.000621371
        dur_seconds = float(path.get("time", 0.0)) / 1000.0
        maneuvers = []
        for instr in path.get("instructions") or []:
            interval = instr.get("interval") or [0, 0]
            maneuvers.append(
                {
                    "begin_shape_index": interval[0],
                    "end_shape_index": interval[1],
                    "time": float(instr.get("time", 0.0)) / 1000.0,
                    "length": float(instr.get("distance", 0.0)) * 0.000621371,
                    "street_names": [instr.get("street_name")] if instr.get("street_name") else [],
                }
            )
        cand = {
            "coordinates": coords,
            "distance_miles": dist_miles,
            "duration_seconds": dur_seconds,
            "maneuvers": maneuvers,
            "highways": _extract_major_highways(maneuvers),
            "has_tolls": False,
            "has_ferry": False,
        }
        if not any(
            _routes_are_too_similar(r["coordinates"], r["distance_miles"], cand["coordinates"], cand["distance_miles"])
            for r in routes
        ):
            routes.append(cand)

    warnings = []
    if len(routes) < 3:
        warnings.append(
            f"GraphHopper returned {len(routes)} distinct truck route(s) for this corridor."
        )
    return routes[:3], warnings


def _fetch_osrm_car_routes(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
) -> tuple[list[dict[str, Any]], list[str]]:
    url = (
        f"{settings.OSRM_BASE_URL}/route/v1/driving/"
        f"{origin_lon},{origin_lat};{dest_lon},{dest_lat}"
    )
    params = {
        "alternatives": "3",
        "overview": "full",
        "geometries": "geojson",
        "steps": "true",
    }
    with httpx.Client(timeout=settings.EXTERNAL_API_TIMEOUT_SECONDS) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        data = resp.json()

    routes: list[dict[str, Any]] = []
    for r in data.get("routes", []):
        raw_coords = (r.get("geometry") or {}).get("coordinates") or []
        coords = [(float(c[1]), float(c[0])) for c in raw_coords]
        if len(coords) < 2:
            continue
        dist_miles = float(r.get("distance", 0.0)) * 0.000621371
        dur_seconds = float(r.get("duration", 0.0))
        routes.append(
            {
                "coordinates": coords,
                "distance_miles": dist_miles,
                "duration_seconds": dur_seconds,
                "maneuvers": [],
                "highways": [],
                "has_tolls": False,
                "has_ferry": False,
            }
        )

    warnings = [
        "Routes were calculated using a standard car profile without truck-specific "
        "bridge height, weight, or commercial road restrictions."
    ]
    return routes[:3], warnings


def generate_alternative_routes(
    origin_lat: float,
    origin_lon: float,
    dest_lat: float,
    dest_lon: float,
    load_weight_lb: float,
) -> dict[str, Any]:
    """Fetch up to 3 distinct alternative routes and routing metadata."""
    provider = settings.ROUTING_PROVIDER
    cache_payload = json.dumps(
        {
            "provider": provider,
            "o": [round(origin_lat, 5), round(origin_lon, 5)],
            "d": [round(dest_lat, 5), round(dest_lon, 5)],
            "w": round(load_weight_lb, -2),
        },
        sort_keys=True,
    )
    cache_key = f"routes:{hashlib.sha256(cache_payload.encode('utf-8')).hexdigest()}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        if provider == "graphhopper":
            raw_routes, warnings = _fetch_graphhopper_routes(
                origin_lat, origin_lon, dest_lat, dest_lon
            )
            truck_supported = True
            profile_name = "truck"
        elif provider == "osrm":
            raw_routes, warnings = _fetch_osrm_car_routes(
                origin_lat, origin_lon, dest_lat, dest_lon
            )
            truck_supported = False
            profile_name = "car"
        else:
            raw_routes, warnings = _fetch_valhalla_routes(
                origin_lat, origin_lon, dest_lat, dest_lon, load_weight_lb
            )
            truck_supported = True
            profile_name = "truck"
    except httpx.HTTPError as exc:
        raise RoutingServiceError(f"Routing service request failed: {exc}") from exc

    if not raw_routes:
        raise RoutingServiceError(
            "No drivable routes could be found between the selected origin and destination."
        )

    result = {
        "provider": provider,
        "routing_profile": profile_name,
        "truck_restrictions_supported": truck_supported,
        "warnings": warnings,
        "routes": raw_routes,
    }
    cache.set(cache_key, result, timeout=settings.ROUTE_CACHE_TTL_SECONDS)
    return result
