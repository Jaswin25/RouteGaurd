"""API endpoint and error-handling tests for RouteGuard."""

from unittest.mock import patch

import pytest
from django.test import Client

from routing.services.routing_service import RoutingServiceError


@pytest.fixture
def api_client():
    return Client()


def test_health_endpoint(api_client):
    resp = api_client.get("/api/health/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert "routing_provider" in data


def test_geocode_validation_short_query(api_client):
    resp = api_client.get("/api/geocode/?q=a")
    assert resp.status_code == 400


def test_routes_validation_rejects_negative_load_and_bad_interval(api_client):
    payload = {
        "origin": {"latitude": 41.8781, "longitude": -87.6298},
        "destination": {"latitude": 39.7684, "longitude": -86.1581},
        "departure_time": "2026-12-15T08:00:00-06:00",
        "load_weight": -500,
        "sampling_interval": 15,
    }
    resp = api_client.post(
        "/api/routes/",
        data=payload,
        content_type="application/json",
    )
    assert resp.status_code == 400


@patch("routing.views.generate_alternative_routes")
def test_routes_handles_routing_api_failure(mock_routes, api_client):
    mock_routes.side_effect = RoutingServiceError("Upstream Valhalla timeout")
    payload = {
        "origin": {"latitude": 41.8781, "longitude": -87.6298},
        "destination": {"latitude": 39.7684, "longitude": -86.1581},
        "departure_time": "2026-12-15T08:00:00-06:00",
        "load_weight": 35000,
        "sampling_interval": 25,
    }
    resp = api_client.post(
        "/api/routes/",
        data=payload,
        content_type="application/json",
    )
    assert resp.status_code == 502
    assert "Upstream Valhalla timeout" in resp.json()["error"]


@patch("routing.views.fetch_hourly_forecasts_for_points")
@patch("routing.views.generate_alternative_routes")
def test_routes_pipeline_and_missing_weather_handling(mock_routes, mock_weather, api_client):
    # Two synthetic test routes for end-to-end serializer + pipeline verification
    coords_a = [(41.8781, -87.6298), (40.8, -87.0), (39.7684, -86.1581)]
    coords_b = [(41.8781, -87.6298), (40.5, -86.2), (39.7684, -86.1581)]

    mock_routes.return_value = {
        "provider": "valhalla",
        "routing_profile": "truck",
        "truck_restrictions_supported": True,
        "warnings": [],
        "routes": [
            {
                "coordinates": coords_a,
                "distance_miles": 184.0,
                "duration_seconds": 10800.0,
                "maneuvers": [],
                "highways": ["I-65 S"],
                "has_tolls": False,
                "has_ferry": False,
            },
            {
                "coordinates": coords_b,
                "distance_miles": 195.0,
                "duration_seconds": 11700.0,
                "maneuvers": [],
                "highways": ["US-41 S"],
                "has_tolls": False,
                "has_ferry": False,
            },
        ],
    }

    # Simulate partial weather failure (all None -> Unknown weather)
    mock_weather.return_value = {}

    payload = {
        "origin": {"latitude": 41.8781, "longitude": -87.6298},
        "destination": {"latitude": 39.7684, "longitude": -86.1581},
        "departure_time": "2026-12-15T14:00:00Z",
        "load_weight": 35000,
        "sampling_interval": 50,
    }
    resp = api_client.post(
        "/api/routes/",
        data=payload,
        content_type="application/json",
    )
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["routes"]) == 2
    assert body["recommendation_status"] == "incomplete_coverage"
    assert body["recommended_route_id"] is None
    assert body["routes"][0]["summary"]["overall_risk_label"] == "Unknown"


@patch("routing.services.heatmap_service.fetch_hourly_forecasts_for_points")
def test_heatmap_endpoint_returns_49_hourly_frames(mock_weather, api_client):
    # Return valid forecast for all grid points
    times = [f"2026-12-15T{h:02d}:00" for h in range(24)] + [
        f"2026-12-16T{h:02d}:00" for h in range(24)
    ] + [f"2026-12-17T{h:02d}:00" for h in range(24)]
    sample_payload = {
        "hourly": {
            "time": times,
            "temperature_2m": [34.0] * 72,
            "wind_speed_10m": [18.0] * 72,
            "wind_gusts_10m": [25.0] * 72,
            "rain": [0.0] * 72,
            "snowfall": [0.0] * 72,
            "weather_code": [2] * 72,
        }
    }
    mock_weather.side_effect = lambda pts, forecast_days=7: {
        i: sample_payload for i in range(len(pts))
    }

    payload = {
        "route_geometries": [[[-87.6298, 41.8781], [-86.1581, 39.7684]]],
        "reference_time": "2026-12-15T08:00:00Z",
        "load_weight": 35000,
        "hours": 48,
    }
    resp = api_client.post(
        "/api/heatmap/",
        data=payload,
        content_type="application/json",
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["hours"] == 48
    assert len(data["frames"]) == 49
    assert data["grid"]["rows"] * data["grid"]["cols"] == len(data["frames"][0]["risk_levels"])
