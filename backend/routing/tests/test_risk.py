"""Unit tests for RouteGuard weather and load-weight risk calculation."""

import pytest

from routing.services.risk_service import (
    RISK_HIGH,
    RISK_LOW,
    RISK_MODERATE,
    RISK_NO_TRAVEL,
    RISK_SEVERE,
    evaluate_checkpoint_risk,
    summarize_route_risk,
)


@pytest.mark.parametrize(
    "wind,rain,snow,load_lb,expected_level",
    [
        # Required wind thresholds
        (24.9, 0.0, 0.0, 20000, RISK_LOW),
        (25.0, 0.0, 0.0, 20000, RISK_MODERATE),
        (35.0, 0.0, 0.0, 20000, RISK_HIGH),
        (45.0, 0.0, 0.0, 20000, RISK_SEVERE),
        (55.0, 0.0, 0.0, 20000, RISK_NO_TRAVEL),
        # Required load weight override rules & exact boundaries
        (48.0, 0.0, 0.0, 35000, RISK_NO_TRAVEL),
        (38.0, 0.0, 0.0, 45000, RISK_SEVERE),
        (45.0, 0.0, 0.0, 30000, RISK_SEVERE),
        (35.0, 0.0, 0.0, 40000, RISK_HIGH),
        (55.0, 0.0, 0.0, 0, RISK_NO_TRAVEL),
        # Required rain thresholds
        (0.0, 0.09, 0.0, 20000, RISK_LOW),
        (0.0, 0.10, 0.0, 20000, RISK_MODERATE),
        (0.0, 0.25, 0.0, 20000, RISK_HIGH),
        (0.0, 0.50, 0.0, 20000, RISK_SEVERE),
        (0.0, 1.00, 0.0, 20000, RISK_SEVERE),
        (0.0, 1.01, 0.0, 20000, RISK_NO_TRAVEL),
        # Required snow thresholds
        (0.0, 0.0, 0.49, 20000, RISK_LOW),
        (0.0, 0.0, 0.5, 20000, RISK_MODERATE),
        (0.0, 0.0, 1.0, 20000, RISK_HIGH),
        (0.0, 0.0, 2.0, 20000, RISK_SEVERE),
        (0.0, 0.0, 3.0, 20000, RISK_SEVERE),
        (0.0, 0.0, 3.1, 20000, RISK_NO_TRAVEL),
        # Combined weather risks (max wins, load override never lowers higher hazard)
        (26.0, 0.30, 0.0, 20000, RISK_HIGH),
        (38.0, 1.05, 0.0, 45000, RISK_NO_TRAVEL),
        (30.0, 0.15, 2.5, 45000, RISK_SEVERE),
    ],
)
def test_risk_thresholds_and_overrides(wind, rain, snow, load_lb, expected_level):
    result = evaluate_checkpoint_risk(
        wind_mph=wind,
        rain_in_hr=rain,
        snow_in_hr=snow,
        load_weight_lb=load_lb,
    )
    assert result.weather_available is True
    assert result.risk_level == expected_level
    assert len(result.explanation) > 0


def test_load_override_explanation():
    result = evaluate_checkpoint_risk(
        wind_mph=48.0,
        rain_in_hr=0.04,
        snow_in_hr=0.0,
        load_weight_lb=35000,
    )
    assert result.risk_level == RISK_NO_TRAVEL
    assert result.risk_label == "No Travel"
    assert "48.0 mph" in result.explanation
    assert "30,000 lb" in result.explanation


def test_missing_weather_never_classified_low():
    result = evaluate_checkpoint_risk(
        wind_mph=None,
        rain_in_hr=0.0,
        snow_in_hr=0.0,
        load_weight_lb=35000,
    )
    assert result.weather_available is False
    assert result.risk_level is None
    assert result.risk_label == "Unknown"


def test_summarize_route_risk_conservative_and_short_final_segment():
    # 0 -> 25 (Low -> Mod = Mod, 25 mi)
    # 25 -> 50 (Mod -> High = High, 25 mi)
    # 50 -> 62.5 (High -> Low = High, 12.5 mi short final segment)
    checkpoints = [
        {
            "checkpoint_number": 1,
            "distance_miles": 0.0,
            "weather_available": True,
            "risk_level": RISK_LOW,
            "weather": {"wind_speed_mph": 10.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0},
            "segment_coordinates_to_next": [[-87.6, 41.8], [-87.4, 41.5]],
        },
        {
            "checkpoint_number": 2,
            "distance_miles": 25.0,
            "weather_available": True,
            "risk_level": RISK_MODERATE,
            "weather": {"wind_speed_mph": 28.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0},
            "segment_coordinates_to_next": [[-87.4, 41.5], [-87.2, 41.2]],
        },
        {
            "checkpoint_number": 3,
            "distance_miles": 50.0,
            "weather_available": True,
            "risk_level": RISK_HIGH,
            "weather": {"wind_speed_mph": 38.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0},
            "segment_coordinates_to_next": [[-87.2, 41.2], [-87.1, 41.0]],
        },
        {
            "checkpoint_number": 4,
            "distance_miles": 62.5,
            "weather_available": True,
            "risk_level": RISK_LOW,
            "weather": {"wind_speed_mph": 12.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0},
            "segment_coordinates_to_next": [],
        },
    ]

    summary, segments = summarize_route_risk(
        checkpoints=checkpoints,
        total_distance_miles=62.5,
        total_duration_seconds=3600,
        departure_time_iso="2026-12-15T08:00:00-06:00",
        arrival_time_iso="2026-12-15T09:00:00-06:00",
    )

    assert len(segments) == 3
    assert summary["moderate_risk_miles"] == 25.0
    assert summary["high_risk_miles"] == 37.5  # 25.0 + 12.5
    assert summary["low_risk_miles"] == 0.0
    assert summary["unknown_weather_miles"] == 0.0
    assert summary["weather_coverage_complete"] is True
    # Weighted avg = (1*25 + 2*37.5) / 62.5 = 100 / 62.5 = 1.6
    assert summary["average_risk_score"] == pytest.approx(1.6, abs=1e-4)
    total_cat = (
        summary["low_risk_miles"]
        + summary["moderate_risk_miles"]
        + summary["high_risk_miles"]
        + summary["severe_risk_miles"]
        + summary["no_travel_miles"]
        + summary["unknown_weather_miles"]
    )
    assert total_cat == pytest.approx(62.5, abs=1e-2)


def test_summarize_route_with_missing_weather_segment():
    checkpoints = [
        {
            "checkpoint_number": 1,
            "distance_miles": 0.0,
            "weather_available": True,
            "risk_level": RISK_LOW,
            "weather": {"wind_speed_mph": 10.0, "rain_in_hr": 0.0, "snow_in_hr": 0.0},
            "segment_coordinates_to_next": [],
        },
        {
            "checkpoint_number": 2,
            "distance_miles": 25.0,
            "weather_available": False,
            "risk_level": None,
            "weather": None,
            "segment_coordinates_to_next": [],
        },
    ]

    summary, _ = summarize_route_risk(
        checkpoints=checkpoints,
        total_distance_miles=25.0,
        total_duration_seconds=1800,
        departure_time_iso="2026-12-15T08:00:00Z",
        arrival_time_iso="2026-12-15T08:30:00Z",
    )
    assert summary["unknown_weather_miles"] == 25.0
    assert summary["weather_coverage_complete"] is False
    assert summary["average_risk_score"] is None
    assert summary["overall_risk_label"] == "Unknown"
