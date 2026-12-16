"""Open-Meteo hourly weather forecast client with batching, caching, and retries."""

from __future__ import annotations

import hashlib
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from django.conf import settings
from django.core.cache import cache

_HTTP_CLIENT_LOCK = threading.Lock()
_HTTP_CLIENT: httpx.Client | None = None


def _get_http_client() -> httpx.Client:
    """Return a shared connection-pooled httpx.Client to avoid repeated TLS handshakes."""
    global _HTTP_CLIENT
    with _HTTP_CLIENT_LOCK:
        if _HTTP_CLIENT is None or _HTTP_CLIENT.is_closed:
            _HTTP_CLIENT = httpx.Client(
                timeout=settings.EXTERNAL_API_TIMEOUT_SECONDS,
                limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
                headers={"User-Agent": "RouteGuard/1.0"},
            )
        return _HTTP_CLIENT

HOURLY_VARIABLES = (
    "temperature_2m,wind_speed_10m,wind_gusts_10m,rain,snowfall,weather_code"
)

WMO_WEATHER_DESCRIPTIONS: dict[int, str] = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snowfall",
    73: "Moderate snowfall",
    75: "Heavy snowfall",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}


class WeatherServiceError(Exception):
    """Raised when Open-Meteo fails completely for a request."""


def describe_weather_code(code: int | None) -> str:
    """Return a concise description for a WMO weather interpretation code."""
    if code is None:
        return "Unknown"
    return WMO_WEATHER_DESCRIPTIONS.get(int(code), f"Condition code {code}")


def _coord_cache_key(lat: float, lon: float, forecast_days: int) -> str:
    rounded = f"{round(lat, 2):.2f},{round(lon, 2):.2f}:{forecast_days}"
    digest = hashlib.md5(rounded.encode("utf-8")).hexdigest()
    return f"weather:om:{digest}"


def _fetch_open_meteo_chunk(
    coords: list[tuple[float, float]],
    forecast_days: int = 7,
) -> list[dict[str, Any] | None]:
    """Fetch Open-Meteo hourly forecast for a batch of up to 50 coordinates with retries."""
    if not coords:
        return []

    lats = ",".join(f"{lat:.4f}" for lat, _ in coords)
    lons = ",".join(f"{lon:.4f}" for _, lon in coords)
    params = {
        "latitude": lats,
        "longitude": lons,
        "hourly": HOURLY_VARIABLES,
        "temperature_unit": "fahrenheit",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",
        "timezone": "UTC",
        "forecast_days": str(forecast_days),
    }

    last_exc: Exception | None = None
    client = _get_http_client()
    for attempt in range(3):
        try:
            resp = client.get(
                settings.OPEN_METEO_BASE_URL,
                params=params,
            )
            if resp.status_code in (429, 500, 502, 503, 504):
                raise httpx.HTTPStatusError(
                    f"Transient Open-Meteo status {resp.status_code}",
                    request=resp.request,
                    response=resp,
                )
            resp.raise_for_status()
            payload = resp.json()

            # Single coordinate returns a dict; multiple coordinates return a list
            if isinstance(payload, dict):
                return [payload]
            if isinstance(payload, list):
                return payload
            return [None] * len(coords)
        except (httpx.HTTPError, ValueError) as exc:
            last_exc = exc
            if attempt < 2:
                time.sleep(0.4 * (2**attempt))

    raise WeatherServiceError(f"Open-Meteo request failed after retries: {last_exc}")


def fetch_hourly_forecasts_for_points(
    points: list[tuple[float, float]],
    forecast_days: int = 7,
) -> dict[int, dict[str, Any] | None]:
    """Fetch hourly forecast payloads for a list of (lat, lon) points.

    Deduplicates rounded coordinates, reads from Django cache first, batches
    cache misses into chunks of 45 coordinates, and queries with bounded
    concurrency.
    """
    results: dict[int, dict[str, Any] | None] = {}
    missing_by_cache_key: dict[str, tuple[float, float]] = {}
    index_to_cache_key: dict[int, str] = {}

    for idx, (lat, lon) in enumerate(points):
        ckey = _coord_cache_key(lat, lon, forecast_days)
        index_to_cache_key[idx] = ckey
        cached = cache.get(ckey)
        if cached is not None:
            results[idx] = cached
        elif ckey not in missing_by_cache_key:
            missing_by_cache_key[ckey] = (lat, lon)

    if missing_by_cache_key:
        unique_keys = list(missing_by_cache_key.keys())
        unique_coords = [missing_by_cache_key[k] for k in unique_keys]
        chunk_size = 45
        chunks = [
            (
                unique_keys[i : i + chunk_size],
                unique_coords[i : i + chunk_size],
            )
            for i in range(0, len(unique_coords), chunk_size)
        ]

        fetched_by_key: dict[str, dict[str, Any] | None] = {}
        with ThreadPoolExecutor(max_workers=4) as executor:
            future_to_keys = {
                executor.submit(_fetch_open_meteo_chunk, chunk_coords, forecast_days): chunk_keys
                for chunk_keys, chunk_coords in chunks
            }
            for fut in as_completed(future_to_keys):
                chunk_keys = future_to_keys[fut]
                try:
                    chunk_data = fut.result()
                    for k, item in zip(chunk_keys, chunk_data):
                        fetched_by_key[k] = item
                        if item is not None:
                            cache.set(k, item, timeout=settings.WEATHER_CACHE_TTL_SECONDS)
                except WeatherServiceError:
                    for k in chunk_keys:
                        fetched_by_key[k] = None

        for idx, ckey in index_to_cache_key.items():
            if idx not in results:
                results[idx] = fetched_by_key.get(ckey)

    return results


def build_hourly_time_index(forecast_payload: dict[str, Any] | None) -> dict[datetime, int]:
    """Map UTC datetime slots in Open-Meteo hourly response to array indices."""
    if not forecast_payload:
        return {}
    hourly = forecast_payload.get("hourly") or {}
    times = hourly.get("time") or []
    mapping: dict[datetime, int] = {}
    for idx, ts in enumerate(times):
        try:
            dt = datetime.fromisoformat(ts)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            else:
                dt = dt.astimezone(timezone.utc)
            mapping[dt] = idx
        except ValueError:
            continue
    return mapping


def extract_weather_at_eta(
    forecast_payload: dict[str, Any] | None,
    eta_utc: datetime,
    preparsed_index: dict[datetime, int] | None = None,
) -> dict[str, Any] | None:
    """Match a checkpoint's UTC arrival time to the nearest hourly Open-Meteo slot.

    Returns None if the forecast is missing, ETA falls outside the available
    forecast horizon (> 45 minutes from nearest slot), or core weather metrics
    are missing.
    """
    if not forecast_payload:
        return None

    hourly = forecast_payload.get("hourly") or {}
    time_index = preparsed_index if preparsed_index is not None else build_hourly_time_index(forecast_payload)
    if not time_index:
        return None

    if eta_utc.tzinfo is None:
        eta_utc = eta_utc.replace(tzinfo=timezone.utc)
    else:
        eta_utc = eta_utc.astimezone(timezone.utc)

    # Round ETA to nearest hour (Open-Meteo hourly slots are on the hour in UTC)
    rounded_hour = eta_utc.replace(minute=0, second=0, microsecond=0)
    if eta_utc.minute >= 30:
        rounded_hour += timedelta(hours=1)

    slot_idx = time_index.get(rounded_hour)
    matched_dt = rounded_hour
    if slot_idx is None:
        # Check floor/ceil within 60 minutes in case of edge boundaries
        floor_hour = eta_utc.replace(minute=0, second=0, microsecond=0)
        ceil_hour = floor_hour + timedelta(hours=1)
        if floor_hour in time_index and abs((eta_utc - floor_hour).total_seconds()) <= 3600:
            slot_idx = time_index[floor_hour]
            matched_dt = floor_hour
        elif ceil_hour in time_index and abs((ceil_hour - eta_utc).total_seconds()) <= 3600:
            slot_idx = time_index[ceil_hour]
            matched_dt = ceil_hour
        else:
            return None

    def _val(key: str) -> float | None:
        arr = hourly.get(key)
        if not isinstance(arr, list) or slot_idx >= len(arr):
            return None
        v = arr[slot_idx]
        return float(v) if v is not None else None

    wind = _val("wind_speed_10m")
    rain = _val("rain")
    snow = _val("snowfall")
    temp = _val("temperature_2m")
    gusts = _val("wind_gusts_10m")
    raw_code = _val("weather_code")
    code = int(raw_code) if raw_code is not None else None

    if wind is None or rain is None or snow is None:
        return None

    return {
        "forecast_time_utc": matched_dt.isoformat(),
        "temperature_f": round(temp, 1) if temp is not None else None,
        "wind_speed_mph": round(max(0.0, wind), 1),
        "wind_gusts_mph": round(max(0.0, gusts), 1) if gusts is not None else None,
        "rain_in_hr": round(max(0.0, rain), 3),
        "snow_in_hr": round(max(0.0, snow), 3),
        "weather_code": code,
        "condition_text": describe_weather_code(code),
    }
