"""Route geometry decoding, distance interpolation, and checkpoint ETA calculation."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

EARTH_RADIUS_MILES = 3958.7613


def decode_polyline(encoded: str, precision: int = 6) -> list[tuple[float, float]]:
    """Decode an encoded polyline string into a list of (latitude, longitude) tuples."""
    if not encoded:
        return []

    coordinates: list[tuple[float, float]] = []
    index = 0
    lat = 0
    lon = 0
    factor = 10**precision
    length = len(encoded)

    while index < length:
        for is_lon in (False, True):
            shift = 0
            result = 0
            while True:
                if index >= length:
                    break
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lon:
                lon += delta
            else:
                lat += delta
        coordinates.append((lat / factor, lon / factor))

    return coordinates


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in miles between two (lat, lon) points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_MILES * c


def _build_vertex_times(
    coordinates: list[tuple[float, float]],
    cum_geom_dist: list[float],
    total_duration_seconds: float,
    maneuvers: list[dict[str, Any]] | None,
) -> tuple[list[float], str]:
    """Compute cumulative travel time (seconds) at every polyline vertex.

    Uses maneuver/segment durations when valid maneuver shape indices are
    available; otherwise falls back to proportional distance interpolation.
    """
    n = len(coordinates)
    if n == 0:
        return [], "proportional"
    if n == 1:
        return [0.0], "proportional"

    geom_total = cum_geom_dist[-1]

    if maneuvers:
        vertex_times = [0.0] * n
        assigned = False
        try:
            running_time = 0.0
            sorted_maneuvers = sorted(
                maneuvers,
                key=lambda m: int(m.get("begin_shape_index", 0)),
            )
            last_idx = 0
            for m in sorted_maneuvers:
                b_idx = max(0, min(n - 1, int(m.get("begin_shape_index", 0))))
                e_idx = max(b_idx, min(n - 1, int(m.get("end_shape_index", b_idx))))
                seg_time = float(m.get("time", 0.0) or 0.0)

                # Fill any gap prior to b_idx cleanly
                if b_idx > last_idx:
                    for idx in range(last_idx + 1, b_idx + 1):
                        vertex_times[idx] = running_time

                span_dist = cum_geom_dist[e_idx] - cum_geom_dist[b_idx]
                for idx in range(b_idx + 1, e_idx + 1):
                    if span_dist > 0:
                        frac = (cum_geom_dist[idx] - cum_geom_dist[b_idx]) / span_dist
                    else:
                        frac = (idx - b_idx) / max(1, (e_idx - b_idx))
                    vertex_times[idx] = running_time + seg_time * frac

                running_time += seg_time
                last_idx = e_idx
                assigned = True

            if assigned and running_time > 0:
                # Normalize slightly so final vertex matches total_duration_seconds
                for idx in range(last_idx + 1, n):
                    vertex_times[idx] = running_time
                if total_duration_seconds > 0 and running_time > 0:
                    time_scale = total_duration_seconds / running_time
                    vertex_times = [t * time_scale for t in vertex_times]
                return vertex_times, "segment_durations"
        except (TypeError, ValueError, KeyError):
            pass

    # Fallback: proportional distance timing
    if geom_total > 0:
        vertex_times = [
            (d / geom_total) * total_duration_seconds for d in cum_geom_dist
        ]
    else:
        vertex_times = [0.0] * n
    return vertex_times, "proportional"


def _interpolate_along_route(
    target_distance: float,
    coordinates: list[tuple[float, float]],
    scaled_distances: list[float],
    vertex_times: list[float],
) -> tuple[float, float, float, int]:
    """Interpolate (lat, lon, elapsed_seconds, nearest_lower_vertex_idx) at target_distance."""
    if target_distance <= 0.0 or len(coordinates) == 1:
        return coordinates[0][0], coordinates[0][1], 0.0, 0

    if target_distance >= scaled_distances[-1]:
        return (
            coordinates[-1][0],
            coordinates[-1][1],
            vertex_times[-1],
            len(coordinates) - 1,
        )

    # Binary search for vertex interval [lo, lo + 1]
    lo = 0
    hi = len(scaled_distances) - 1
    while lo + 1 < hi:
        mid = (lo + hi) // 2
        if scaled_distances[mid] <= target_distance:
            lo = mid
        else:
            hi = mid

    d0 = scaled_distances[lo]
    d1 = scaled_distances[lo + 1]
    span = d1 - d0
    frac = (target_distance - d0) / span if span > 1e-9 else 0.0
    frac = max(0.0, min(1.0, frac))

    lat = coordinates[lo][0] + (coordinates[lo + 1][0] - coordinates[lo][0]) * frac
    lon = coordinates[lo][1] + (coordinates[lo + 1][1] - coordinates[lo][1]) * frac
    elapsed = vertex_times[lo] + (vertex_times[lo + 1] - vertex_times[lo]) * frac
    return lat, lon, elapsed, lo


def generate_checkpoints(
    coordinates: list[tuple[float, float]],
    total_distance_miles: float,
    total_duration_seconds: float,
    departure_dt: datetime,
    sampling_interval_miles: float,
    maneuvers: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Generate weather checkpoints at exact cumulative distances along route geometry.

    Args:
        coordinates: Ordered [(lat, lon), ...] vertices of the decoded route geometry.
        total_distance_miles: Total route distance reported by routing engine (or geometry sum).
        total_duration_seconds: Total estimated route duration in seconds.
        departure_dt: Timezone-aware departure datetime.
        sampling_interval_miles: Sampling distance (10, 25, or 50 miles).
        maneuvers: Optional routing step/maneuver list with begin/end shape indices & durations.

    Returns:
        Dict with checkpoints list, eta_method, departure_utc_iso, arrival_utc_iso, etc.
    """
    if not coordinates:
        raise ValueError("Route coordinates cannot be empty.")

    if departure_dt.tzinfo is None:
        departure_dt = departure_dt.replace(tzinfo=timezone.utc)

    local_tz = departure_dt.tzinfo
    departure_utc = departure_dt.astimezone(timezone.utc)

    cum_geom_dist: list[float] = [0.0]
    for i in range(1, len(coordinates)):
        step = haversine_miles(
            coordinates[i - 1][0],
            coordinates[i - 1][1],
            coordinates[i][0],
            coordinates[i][1],
        )
        cum_geom_dist.append(cum_geom_dist[-1] + step)

    geom_total = cum_geom_dist[-1]
    effective_total_distance = (
        float(total_distance_miles) if total_distance_miles > 0 else geom_total
    )

    if geom_total > 0:
        scale = effective_total_distance / geom_total
        scaled_distances = [d * scale for d in cum_geom_dist]
    else:
        scaled_distances = [0.0] * len(coordinates)

    vertex_times, eta_method = _build_vertex_times(
        coordinates=coordinates,
        cum_geom_dist=cum_geom_dist,
        total_duration_seconds=float(total_duration_seconds),
        maneuvers=maneuvers,
    )

    # Build exact sampling distances: 0, interval, 2*interval, ..., destination
    sample_distances: list[float] = [0.0]
    if effective_total_distance > 0.01:
        step = float(sampling_interval_miles)
        d = step
        while d < effective_total_distance - 0.01:
            sample_distances.append(d)
            d += step
        sample_distances.append(effective_total_distance)

    checkpoints: list[dict[str, Any]] = []
    interpolated_points: list[tuple[float, float, float, int]] = []

    for target_d in sample_distances:
        lat, lon, elapsed, v_idx = _interpolate_along_route(
            target_distance=target_d,
            coordinates=coordinates,
            scaled_distances=scaled_distances,
            vertex_times=vertex_times,
        )
        interpolated_points.append((lat, lon, elapsed, v_idx))

    for idx, (target_d, (lat, lon, elapsed, v_idx)) in enumerate(
        zip(sample_distances, interpolated_points)
    ):
        eta_utc = departure_utc + timedelta(seconds=elapsed)
        eta_local = eta_utc.astimezone(local_tz)

        # Build exact polyline slice from this checkpoint to the next checkpoint for map coloring
        seg_coords: list[list[float]] = []
        if idx < len(interpolated_points) - 1:
            next_lat, next_lon, _, next_v_idx = interpolated_points[idx + 1]
            seg_coords.append([round(lon, 6), round(lat, 6)])
            for k in range(v_idx + 1, min(next_v_idx + 1, len(coordinates))):
                v_lat, v_lon = coordinates[k]
                if abs(v_lat - lat) > 1e-7 or abs(v_lon - lon) > 1e-7:
                    seg_coords.append([round(v_lon, 6), round(v_lat, 6)])
            if (
                not seg_coords
                or abs(seg_coords[-1][1] - next_lat) > 1e-7
                or abs(seg_coords[-1][0] - next_lon) > 1e-7
            ):
                seg_coords.append([round(next_lon, 6), round(next_lat, 6)])

        checkpoints.append(
            {
                "checkpoint_number": idx + 1,
                "latitude": round(lat, 6),
                "longitude": round(lon, 6),
                "distance_miles": round(target_d, 3),
                "elapsed_seconds": round(elapsed, 1),
                "eta_utc": eta_utc.isoformat(),
                "eta_local": eta_local.isoformat(),
                "shape_index": v_idx,
                "is_origin": idx == 0,
                "is_destination": idx == len(sample_distances) - 1,
                "segment_coordinates_to_next": seg_coords,
            }
        )

    arrival_utc = departure_utc + timedelta(seconds=float(total_duration_seconds))
    arrival_local = arrival_utc.astimezone(local_tz)

    return {
        "checkpoints": checkpoints,
        "eta_method": eta_method,
        "departure_utc": departure_utc.isoformat(),
        "departure_local": departure_dt.isoformat(),
        "arrival_utc": arrival_utc.isoformat(),
        "arrival_local": arrival_local.isoformat(),
    }
