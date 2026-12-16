"""Weather risk corridor heatmap generation service (0-48h hourly frames)."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from routing.services.risk_service import evaluate_checkpoint_risk
from routing.services.weather_service import (
    build_hourly_time_index,
    extract_weather_at_eta,
    fetch_hourly_forecasts_for_points,
)


def _compute_corridor_bounds(
    route_geometries: list[list[list[float]]],
) -> tuple[float, float, float, float]:
    """Compute padded [west, south, east, north] bounding box around all routes.

    Input coordinates are GeoJSON [lon, lat].
    """
    lons: list[float] = []
    lats: list[float] = []
    for geom in route_geometries:
        for coord in geom:
            if len(coord) >= 2:
                lons.append(float(coord[0]))
                lats.append(float(coord[1]))

    if not lons or not lats:
        raise ValueError("Route geometries cannot be empty.")

    min_lon, max_lon = min(lons), max(lons)
    min_lat, max_lat = min(lats), max(lats)

    lat_span = max(0.3, max_lat - min_lat)
    lon_span = max(0.3, max_lon - min_lon)

    # Pad corridor by ~20% (min ~0.35 deg ~24 mi, capped to keep grid sharp)
    lat_pad = min(1.2, max(0.35, lat_span * 0.22))
    lon_pad = min(1.5, max(0.40, lon_span * 0.22))

    south = max(-85.0, min_lat - lat_pad)
    north = min(85.0, max_lat + lat_pad)
    west = max(-180.0, min_lon - lon_pad)
    east = min(180.0, max_lon + lon_pad)

    return west, south, east, north


def _choose_grid_dimensions(
    west: float, south: float, east: float, north: float
) -> tuple[int, int]:
    """Adapt grid resolution to corridor aspect ratio (<= 45 pts = single Open-Meteo call)."""
    mid_lat = (south + north) / 2.0
    width_deg = max(0.1, (east - west) * max(0.25, math.cos(math.radians(mid_lat))))
    height_deg = max(0.1, north - south)
    aspect = width_deg / height_deg

    if aspect >= 1.45:
        return 5, 9  # 45 pts
    if aspect <= 0.68:
        return 9, 5  # 45 pts
    return 6, 7  # 42 pts


def generate_corridor_heatmap(
    route_geometries: list[list[list[float]]],
    reference_time: datetime,
    load_weight_lb: float,
    hours: int = 48,
) -> dict[str, Any]:
    """Generate a compact 0-48h weather risk grid over the route corridor.

    Returns rows x cols grid coordinates and 49 hourly frames (offset 0..48h),
    where each frame contains flat arrays of risk levels (-1 for unavailable),
    wind speed, rain rate, snow rate, and temperature for smooth client-side
    bilinear interpolation.
    """
    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=timezone.utc)

    local_tz = reference_time.tzinfo
    ref_utc = reference_time.astimezone(timezone.utc).replace(
        minute=0, second=0, microsecond=0
    )

    west, south, east, north = _compute_corridor_bounds(route_geometries)
    rows, cols = _choose_grid_dimensions(west, south, east, north)

    lat_step = (north - south) / max(1, rows - 1)
    lon_step = (east - west) / max(1, cols - 1)

    grid_points: list[tuple[float, float]] = []
    for r in range(rows):
        # Top-to-bottom (north to south) aligns directly with HTML5 Canvas y=0..height
        lat = north - r * lat_step
        for c in range(cols):
            lon = west + c * lon_step
            grid_points.append((round(lat, 4), round(lon, 4)))

    forecasts = fetch_hourly_forecasts_for_points(grid_points, forecast_days=7)
    # Pre-parse hourly timestamp indices once per grid point (50x faster than per-frame parsing)
    parsed_indices = {
        idx: build_hourly_time_index(forecasts.get(idx))
        for idx in range(len(grid_points))
    }

    frames: list[dict[str, Any]] = []
    for offset_h in range(hours + 1):
        target_utc = ref_utc + timedelta(hours=offset_h)
        target_local = target_utc.astimezone(local_tz)

        risk_levels: list[int] = []
        wind_values: list[float | None] = []
        rain_values: list[float | None] = []
        snow_values: list[float | None] = []
        available_count = 0

        for idx in range(len(grid_points)):
            forecast = forecasts.get(idx)
            weather = extract_weather_at_eta(
                forecast, target_utc, preparsed_index=parsed_indices[idx]
            )
            if weather is None:
                risk_levels.append(-1)
                wind_values.append(None)
                rain_values.append(None)
                snow_values.append(None)
                continue

            risk_res = evaluate_checkpoint_risk(
                wind_mph=weather["wind_speed_mph"],
                rain_in_hr=weather["rain_in_hr"],
                snow_in_hr=weather["snow_in_hr"],
                load_weight_lb=load_weight_lb,
            )
            if not risk_res.weather_available or risk_res.risk_level is None:
                risk_levels.append(-1)
                wind_values.append(None)
                rain_values.append(None)
                snow_values.append(None)
            else:
                available_count += 1
                risk_levels.append(risk_res.risk_level)
                wind_values.append(weather["wind_speed_mph"])
                rain_values.append(weather["rain_in_hr"])
                snow_values.append(weather["snow_in_hr"])

        frames.append(
            {
                "hour_offset": offset_h,
                "timestamp_utc": target_utc.isoformat(),
                "timestamp_local": target_local.isoformat(),
                "available_cells": available_count,
                "total_cells": len(grid_points),
                "risk_levels": risk_levels,
                "wind_mph": wind_values,
                "rain_in_hr": rain_values,
                "snow_in_hr": snow_values,
            }
        )

    return {
        "bounds": {
            "west": round(west, 5),
            "south": round(south, 5),
            "east": round(east, 5),
            "north": round(north, 5),
        },
        "grid": {
            "rows": rows,
            "cols": cols,
            "point_count": len(grid_points),
        },
        "reference_time_utc": ref_utc.isoformat(),
        "reference_time_local": ref_utc.astimezone(local_tz).isoformat(),
        "hours": hours,
        "frames": frames,
    }
