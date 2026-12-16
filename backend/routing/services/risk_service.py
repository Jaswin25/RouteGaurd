"""Weather and load-weight risk evaluation service for RouteGuard.

Risk levels:
    0 = Low
    1 = Moderate
    2 = High
    3 = Severe
    4 = No Travel
    None = Unknown (missing or out-of-range forecast; never downgraded to Low)

Boundary resolution:
    Shared threshold boundaries resolve to the higher severity tier:
    - Wind (mph): <25 Low, 25..34.99 Moderate, 35..44.99 High, 45..54.99 Severe, >=55 No Travel
    - Rain (in/hr): <0.10 Low, 0.10..0.249 Moderate, 0.25..0.499 High, 0.50..1.00 Severe, >1.00 No Travel
    - Snow (in/hr): <0.5 Low, 0.5..0.99 Moderate, 1.0..1.99 High, 2.0..3.0 Severe, >3.0 No Travel
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

RISK_LOW = 0
RISK_MODERATE = 1
RISK_HIGH = 2
RISK_SEVERE = 3
RISK_NO_TRAVEL = 4

RISK_LABELS: dict[int, str] = {
    RISK_LOW: "Low",
    RISK_MODERATE: "Moderate",
    RISK_HIGH: "High",
    RISK_SEVERE: "Severe",
    RISK_NO_TRAVEL: "No Travel",
}


@dataclass(frozen=True)
class CheckpointRiskResult:
    """Result of evaluating weather and load weight risk at a checkpoint."""

    weather_available: bool
    risk_level: int | None
    risk_label: str
    wind_risk: int | None
    rain_risk: int | None
    snow_risk: int | None
    load_override_risk: int | None
    explanation: str


def evaluate_wind_risk(wind_mph: float) -> int:
    """Evaluate baseline wind risk level (0-4) from sustained wind speed in mph."""
    if wind_mph >= 55.0:
        return RISK_NO_TRAVEL
    if wind_mph >= 45.0:
        return RISK_SEVERE
    if wind_mph >= 35.0:
        return RISK_HIGH
    if wind_mph >= 25.0:
        return RISK_MODERATE
    return RISK_LOW


def evaluate_rain_risk(rain_in_hr: float) -> int:
    """Evaluate rainfall risk level (0-4) from rainfall rate in inches/hour."""
    if rain_in_hr > 1.00:
        return RISK_NO_TRAVEL
    if rain_in_hr >= 0.50:
        return RISK_SEVERE
    if rain_in_hr >= 0.25:
        return RISK_HIGH
    if rain_in_hr >= 0.10:
        return RISK_MODERATE
    return RISK_LOW


def evaluate_snow_risk(snow_in_hr: float) -> int:
    """Evaluate snowfall risk level (0-4) from snowfall rate in inches/hour."""
    if snow_in_hr > 3.0:
        return RISK_NO_TRAVEL
    if snow_in_hr >= 2.0:
        return RISK_SEVERE
    if snow_in_hr >= 1.0:
        return RISK_HIGH
    if snow_in_hr >= 0.5:
        return RISK_MODERATE
    return RISK_LOW


def evaluate_load_override_risk(wind_mph: float, load_weight_lb: float) -> int:
    """Evaluate truck load-weight wind override rules (0-4).

    Rule 1: wind >= 55 mph -> No Travel for every load weight.
    Rule 2: 45 <= wind < 55 mph AND load_weight > 30,000 lb -> No Travel.
    Rule 3: 35 <= wind < 45 mph AND load_weight > 40,000 lb -> Severe.
    """
    if wind_mph >= 55.0:
        return RISK_NO_TRAVEL
    if 45.0 <= wind_mph < 55.0 and load_weight_lb > 30000.0:
        return RISK_NO_TRAVEL
    if 35.0 <= wind_mph < 45.0 and load_weight_lb > 40000.0:
        return RISK_SEVERE
    return RISK_LOW


def _build_explanation(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lb: float,
    wind_risk: int,
    rain_risk: int,
    snow_risk: int,
    load_risk: int,
    final_risk: int,
) -> str:
    """Generate a clear, human-readable explanation of the checkpoint risk."""
    if final_risk == RISK_LOW:
        return (
            f"Clear or mild conditions (wind {wind_mph:.1f} mph, "
            f"rain {rain_in_hr:.2f} in/hr, snow {snow_in_hr:.2f} in/hr)."
        )

    reasons: list[str] = []

    # Highlight load-weight override explicitly when it elevates wind risk
    if load_risk == final_risk and load_risk > wind_risk:
        if 45.0 <= wind_mph < 55.0 and load_weight_lb > 30000.0:
            reasons.append(
                f"Wind speed is {wind_mph:.1f} mph and the load exceeds 30,000 lb."
            )
        elif 35.0 <= wind_mph < 45.0 and load_weight_lb > 40000.0:
            reasons.append(
                f"Wind speed is {wind_mph:.1f} mph and the load exceeds 40,000 lb."
            )
    elif wind_risk == final_risk and wind_risk > RISK_LOW:
        reasons.append(f"Wind speed is {wind_mph:.1f} mph.")

    if rain_risk == final_risk and rain_risk > RISK_LOW:
        reasons.append(f"Rainfall rate is {rain_in_hr:.2f} in/hr.")

    if snow_risk == final_risk and snow_risk > RISK_LOW:
        reasons.append(f"Snowfall rate is {snow_in_hr:.2f} in/hr.")

    # Mention secondary elevated hazards if not already at final_risk
    secondary: list[str] = []
    if RISK_LOW < wind_risk < final_risk and not (load_risk == final_risk and load_risk > wind_risk):
        secondary.append(f"wind {wind_mph:.1f} mph")
    if RISK_LOW < rain_risk < final_risk:
        secondary.append(f"rain {rain_in_hr:.2f} in/hr")
    if RISK_LOW < snow_risk < final_risk:
        secondary.append(f"snow {snow_in_hr:.2f} in/hr")

    if secondary:
        reasons.append(f"Secondary hazards: {', '.join(secondary)}.")

    return " ".join(reasons)


def evaluate_checkpoint_risk(
    wind_mph: float | None,
    rain_in_hr: float | None,
    snow_in_hr: float | None,
    load_weight_lb: float,
) -> CheckpointRiskResult:
    """Compute final weather + load risk for a single checkpoint or grid cell."""
    if wind_mph is None or rain_in_hr is None or snow_in_hr is None:
        return CheckpointRiskResult(
            weather_available=False,
            risk_level=None,
            risk_label="Unknown",
            wind_risk=None,
            rain_risk=None,
            snow_risk=None,
            load_override_risk=None,
            explanation="Weather forecast data is unavailable for this location or arrival time.",
        )

    wind = max(0.0, float(wind_mph))
    rain = max(0.0, float(rain_in_hr))
    snow = max(0.0, float(snow_in_hr))
    load_lb = max(0.0, float(load_weight_lb))

    wind_risk = evaluate_wind_risk(wind)
    rain_risk = evaluate_rain_risk(rain)
    snow_risk = evaluate_snow_risk(snow)
    load_risk = evaluate_load_override_risk(wind, load_lb)

    final_risk = max(wind_risk, rain_risk, snow_risk, load_risk)
    explanation = _build_explanation(
        wind_mph=wind,
        rain_in_hr=rain,
        snow_in_hr=snow,
        load_weight_lb=load_lb,
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        load_risk=load_risk,
        final_risk=final_risk,
    )

    return CheckpointRiskResult(
        weather_available=True,
        risk_level=final_risk,
        risk_label=RISK_LABELS[final_risk],
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        load_override_risk=load_risk,
        explanation=explanation,
    )


def summarize_route_risk(
    checkpoints: list[dict[str, Any]],
    total_distance_miles: float,
    total_duration_seconds: float,
    departure_time_iso: str,
    arrival_time_iso: str,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Compute conservative segment risks and overall route summary metrics.

    Each segment between consecutive checkpoints takes the higher risk level of
    its two endpoint checkpoints. If either endpoint lacks weather data, the
    segment is classified as Unknown and excluded from verified evaluated miles.
    """
    miles_by_level: dict[int | None, float] = {
        RISK_LOW: 0.0,
        RISK_MODERATE: 0.0,
        RISK_HIGH: 0.0,
        RISK_SEVERE: 0.0,
        RISK_NO_TRAVEL: 0.0,
        None: 0.0,
    }
    segments: list[dict[str, Any]] = []
    weighted_risk_sum = 0.0
    evaluated_distance = 0.0

    for idx in range(len(checkpoints) - 1):
        cp_start = checkpoints[idx]
        cp_end = checkpoints[idx + 1]
        seg_dist = max(0.0, float(cp_end["distance_miles"]) - float(cp_start["distance_miles"]))

        start_avail = bool(cp_start.get("weather_available")) and cp_start.get("risk_level") is not None
        end_avail = bool(cp_end.get("weather_available")) and cp_end.get("risk_level") is not None

        if not start_avail or not end_avail:
            seg_risk: int | None = None
            seg_label = "Unknown"
            miles_by_level[None] += seg_dist
        else:
            seg_risk = max(int(cp_start["risk_level"]), int(cp_end["risk_level"]))
            seg_label = RISK_LABELS[seg_risk]
            miles_by_level[seg_risk] += seg_dist
            weighted_risk_sum += seg_risk * seg_dist
            evaluated_distance += seg_dist

        segments.append(
            {
                "segment_index": idx,
                "start_checkpoint": cp_start["checkpoint_number"],
                "end_checkpoint": cp_end["checkpoint_number"],
                "start_distance_miles": round(float(cp_start["distance_miles"]), 2),
                "end_distance_miles": round(float(cp_end["distance_miles"]), 2),
                "distance_miles": round(seg_dist, 3),
                "start_shape_index": cp_start.get("shape_index", 0),
                "end_shape_index": cp_end.get("shape_index", 0),
                "coordinates": cp_start.get("segment_coordinates_to_next", []),
                "risk_level": seg_risk,
                "risk_label": seg_label,
            }
        )

    # Edge case: single-point route (0 miles)
    if len(checkpoints) == 1:
        cp0 = checkpoints[0]
        if cp0.get("weather_available") and cp0.get("risk_level") is not None:
            overall_risk_level: int | None = int(cp0["risk_level"])
            overall_risk_label = RISK_LABELS[overall_risk_level]
            average_risk: float | None = float(overall_risk_level)
            weather_coverage_complete = True
            coverage_pct = 100.0
        else:
            overall_risk_level = None
            overall_risk_label = "Unknown"
            average_risk = None
            weather_coverage_complete = False
            coverage_pct = 0.0
    else:
        average_risk = round(weighted_risk_sum / evaluated_distance, 4) if evaluated_distance > 0 else None
        if miles_by_level[RISK_NO_TRAVEL] > 0:
            overall_risk_level = RISK_NO_TRAVEL
        elif miles_by_level[RISK_SEVERE] > 0:
            overall_risk_level = RISK_SEVERE
        elif miles_by_level[RISK_HIGH] > 0:
            overall_risk_level = RISK_HIGH
        elif miles_by_level[RISK_MODERATE] > 0:
            overall_risk_level = RISK_MODERATE
        elif evaluated_distance == 0:
            overall_risk_level = None
        else:
            overall_risk_level = RISK_LOW

        overall_risk_label = RISK_LABELS[overall_risk_level] if overall_risk_level is not None else "Unknown"
        weather_coverage_complete = miles_by_level[None] <= 1e-4 and evaluated_distance > 0
        coverage_pct = (
            round(min(100.0, (evaluated_distance / total_distance_miles) * 100.0), 1)
            if total_distance_miles > 0
            else 0.0
        )

    available_cps = [cp for cp in checkpoints if cp.get("weather_available")]
    max_wind_mph = max((cp["weather"]["wind_speed_mph"] for cp in available_cps), default=None)
    max_rain_in_hr = max((cp["weather"]["rain_in_hr"] for cp in available_cps), default=None)
    max_snow_in_hr = max((cp["weather"]["snow_in_hr"] for cp in available_cps), default=None)

    summary = {
        "total_distance_miles": round(total_distance_miles, 2),
        "total_duration_seconds": round(total_duration_seconds),
        "departure_time": departure_time_iso,
        "arrival_time": arrival_time_iso,
        "checkpoint_count": len(checkpoints),
        "low_risk_miles": round(miles_by_level[RISK_LOW], 2),
        "moderate_risk_miles": round(miles_by_level[RISK_MODERATE], 2),
        "high_risk_miles": round(miles_by_level[RISK_HIGH], 2),
        "severe_risk_miles": round(miles_by_level[RISK_SEVERE], 2),
        "no_travel_miles": round(miles_by_level[RISK_NO_TRAVEL], 2),
        "unknown_weather_miles": round(miles_by_level[None], 2),
        "evaluated_miles": round(evaluated_distance, 2),
        "weather_coverage_complete": weather_coverage_complete,
        "weather_coverage_pct": coverage_pct,
        "average_risk_score": average_risk,
        "max_wind_speed_mph": round(max_wind_mph, 1) if max_wind_mph is not None else None,
        "max_rain_rate_in_hr": round(max_rain_in_hr, 2) if max_rain_in_hr is not None else None,
        "max_snow_rate_in_hr": round(max_snow_in_hr, 2) if max_snow_in_hr is not None else None,
        "overall_risk_level": overall_risk_level,
        "overall_risk_label": overall_risk_label,
    }
    return summary, segments
