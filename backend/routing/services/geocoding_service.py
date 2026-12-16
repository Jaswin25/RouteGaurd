"""Geocoding and address autocomplete service using Photon (with Geoapify option)."""

from __future__ import annotations

import hashlib
import threading
from typing import Any

import httpx
from django.conf import settings
from django.core.cache import cache

_GEO_CLIENT_LOCK = threading.Lock()
_GEO_CLIENT: httpx.Client | None = None


def _get_geo_client() -> httpx.Client:
    global _GEO_CLIENT
    with _GEO_CLIENT_LOCK:
        if _GEO_CLIENT is None or _GEO_CLIENT.is_closed:
            _GEO_CLIENT = httpx.Client(
                timeout=settings.EXTERNAL_API_TIMEOUT_SECONDS,
                limits=httpx.Limits(max_connections=10, max_keepalive_connections=5),
                headers={"User-Agent": "RouteGuard/1.0"},
            )
        return _GEO_CLIENT


class GeocodingError(Exception):
    """Raised when the upstream geocoding service fails."""


def _format_photon_feature(feature: dict[str, Any]) -> dict[str, Any] | None:
    """Normalize a Photon GeoJSON feature into a RouteGuard location suggestion."""
    geom = feature.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        return None

    lon, lat = float(coords[0]), float(coords[1])
    props = feature.get("properties") or {}

    name = props.get("name") or ""
    housenumber = props.get("housenumber") or ""
    street = props.get("street") or ""
    city = props.get("city") or props.get("town") or props.get("village") or props.get("county") or ""
    state = props.get("state") or ""
    country = props.get("country") or ""
    postcode = props.get("postcode") or ""

    street_line = " ".join(part for part in (housenumber, street) if part).strip()
    parts: list[str] = []
    if name:
        parts.append(name)
    if street_line and street_line != name:
        parts.append(street_line)
    if city and city != name:
        parts.append(city)
    if state:
        parts.append(state)
    if postcode:
        parts.append(postcode)
    if country and props.get("countrycode", "").upper() not in ("US", "USA"):
        parts.append(country)

    label = ", ".join(dict.fromkeys(p for p in parts if p))
    if not label:
        label = f"{lat:.4f}, {lon:.4f}"

    short_parts = [p for p in (name or street_line or city, state) if p]
    short_label = ", ".join(dict.fromkeys(short_parts)) or label

    return {
        "label": label,
        "short_label": short_label,
        "latitude": round(lat, 6),
        "longitude": round(lon, 6),
        "city": city,
        "state": state,
        "country": country,
        "country_code": props.get("countrycode", ""),
        "osm_type": props.get("osm_value") or props.get("type") or "",
    }


def _search_photon(query: str, limit: int) -> list[dict[str, Any]]:
    url = f"{settings.PHOTON_BASE_URL}/api"
    params = {
        "q": query,
        "limit": limit,
        "lang": "en",
    }
    resp = _get_geo_client().get(url, params=params)
    resp.raise_for_status()
    payload = resp.json()

    results: list[dict[str, Any]] = []
    seen_labels: set[str] = set()
    for feat in payload.get("features", []):
        item = _format_photon_feature(feat)
        if item and item["label"] not in seen_labels:
            seen_labels.add(item["label"])
            results.append(item)
    return results


def _search_geoapify(query: str, limit: int) -> list[dict[str, Any]]:
    if not settings.GEOAPIFY_API_KEY:
        raise GeocodingError("GEOAPIFY_API_KEY is not configured.")
    url = "https://api.geoapify.com/v1/geocode/autocomplete"
    params = {
        "text": query,
        "limit": limit,
        "apiKey": settings.GEOAPIFY_API_KEY,
    }
    timeout = settings.EXTERNAL_API_TIMEOUT_SECONDS
    with httpx.Client(timeout=timeout) as client:
        resp = client.get(url, params=params)
        resp.raise_for_status()
        payload = resp.json()

    results: list[dict[str, Any]] = []
    for feat in payload.get("features", []):
        props = feat.get("properties") or {}
        lat = props.get("lat")
        lon = props.get("lon")
        if lat is None or lon is None:
            continue
        label = props.get("formatted") or f"{lat:.4f}, {lon:.4f}"
        city = props.get("city") or props.get("county") or ""
        state = props.get("state_code") or props.get("state") or ""
        short_label = ", ".join(p for p in (city or label, state) if p) or label
        results.append(
            {
                "label": label,
                "short_label": short_label,
                "latitude": round(float(lat), 6),
                "longitude": round(float(lon), 6),
                "city": city,
                "state": state,
                "country": props.get("country", ""),
                "country_code": (props.get("country_code") or "").upper(),
                "osm_type": props.get("result_type", ""),
            }
        )
    return results


def geocode_query(query: str, limit: int = 6) -> list[dict[str, Any]]:
    """Search for matching locations and return normalized coordinate suggestions."""
    cleaned = query.strip()
    if len(cleaned) < 2:
        return []

    cache_hash = hashlib.sha256(
        f"{settings.GEOCODING_PROVIDER}:{limit}:{cleaned.lower()}".encode("utf-8")
    ).hexdigest()
    cache_key = f"geocode:{cache_hash}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        if settings.GEOCODING_PROVIDER == "geoapify" and settings.GEOAPIFY_API_KEY:
            results = _search_geoapify(cleaned, limit)
        else:
            results = _search_photon(cleaned, limit)
    except httpx.HTTPError as exc:
        raise GeocodingError(f"Geocoding request failed: {exc}") from exc

    cache.set(cache_key, results, timeout=settings.GEOCODE_CACHE_TTL_SECONDS)
    return results
