"""Deterministic route recommendation service for RouteGuard."""

from __future__ import annotations

from typing import Any


def _format_duration_diff(seconds_diff: float) -> str:
    """Format a duration difference in human-readable minutes/hours."""
    total_minutes = round(abs(seconds_diff) / 60)
    if total_minutes < 1:
        return "less than 1 minute"
    hours, mins = divmod(total_minutes, 60)
    if hours == 0:
        return f"{mins} minute{'s' if mins != 1 else ''}"
    if mins == 0:
        return f"{hours} hour{'s' if hours != 1 else ''}"
    return f"{hours} hr {mins} min"


def recommend_safest_route(routes: list[dict[str, Any]]) -> dict[str, Any]:
    """Select the safest route using deterministic lexicographic ordering.

    Eligibility rules:
        1. Routes with any No Travel miles (> 0) are excluded from safe recommendations.
        2. Routes without complete weather coverage are excluded from verified safe
           recommendations.

    Priority order for eligible routes:
        1. Fewest Severe risk miles
        2. Fewest High risk miles
        3. Lowest distance-weighted average risk score
        4. Shortest travel duration (seconds)
    """
    if not routes:
        return {
            "recommended_route_id": None,
            "status": "no_routes",
            "explanation": "No routes were available to evaluate.",
            "weather_coverage_status": "unavailable",
        }

    routes_without_no_travel = [
        r for r in routes if float(r["summary"].get("no_travel_miles", 0.0)) <= 1e-6
    ]

    if not routes_without_no_travel:
        return {
            "recommended_route_id": None,
            "status": "no_safe_route",
            "explanation": "No safe route available. Consider delaying your departure.",
            "weather_coverage_status": (
                "complete"
                if all(r["summary"].get("weather_coverage_complete") for r in routes)
                else "partial"
            ),
        }

    verified_eligible = [
        r
        for r in routes_without_no_travel
        if r["summary"].get("weather_coverage_complete")
        and r["summary"].get("average_risk_score") is not None
    ]

    if not verified_eligible:
        return {
            "recommended_route_id": None,
            "status": "incomplete_coverage",
            "explanation": (
                "A safe recommendation cannot be verified because weather forecast "
                "coverage is incomplete along the candidate routes."
            ),
            "weather_coverage_status": "incomplete",
        }

    ranked = sorted(
        verified_eligible,
        key=lambda r: (
            float(r["summary"]["severe_risk_miles"]),
            float(r["summary"]["high_risk_miles"]),
            float(r["summary"]["average_risk_score"]),
            float(r["summary"]["total_duration_seconds"]),
        ),
    )

    best = ranked[0]
    best_id = best["route_id"]
    best_summary = best["summary"]

    # Build a grounded explanation comparing the winner against other candidate routes
    others = [r for r in routes if r["route_id"] != best_id]
    if not others:
        explanation = (
            f"{best['name']} is recommended as the only verified route with "
            f"{best_summary['severe_risk_miles']:.1f} severe-risk miles, "
            f"{best_summary['high_risk_miles']:.1f} high-risk miles, and an average risk "
            f"score of {best_summary['average_risk_score']:.2f}."
        )
    else:
        # Compare against the closest safety runner-up (ranked[1]) if available,
        # otherwise against the fastest excluded/incomplete alternative.
        comparison_target = (
            ranked[1]
            if len(ranked) >= 2
            else min(others, key=lambda r: float(r["summary"]["total_duration_seconds"]))
        )
        other_sum = comparison_target["summary"]
        parts: list[str] = []

        if other_sum["no_travel_miles"] > 0:
            parts.append(
                f"avoids No Travel conditions affecting {comparison_target['name']}"
            )
        elif not other_sum.get("weather_coverage_complete"):
            parts.append(
                f"has complete weather coverage unlike {comparison_target['name']}"
            )
        else:
            severe_saved = other_sum["severe_risk_miles"] - best_summary["severe_risk_miles"]
            high_saved = other_sum["high_risk_miles"] - best_summary["high_risk_miles"]

            if best_summary["severe_risk_miles"] == 0 and other_sum["severe_risk_miles"] > 0:
                parts.append(
                    f"avoids severe weather ({other_sum['severe_risk_miles']:.1f} mi on {comparison_target['name']})"
                )
            elif severe_saved > 0.05:
                parts.append(
                    f"has {severe_saved:.1f} fewer severe-risk miles than {comparison_target['name']}"
                )

            if high_saved > 0.05:
                parts.append(
                    f"has {high_saved:.1f} fewer high-risk miles than {comparison_target['name']}"
                )
            elif not parts:
                avg_diff = (other_sum["average_risk_score"] or 0.0) - (
                    best_summary["average_risk_score"] or 0.0
                )
                if avg_diff > 0.01:
                    parts.append(
                        f"has a lower average risk score ({best_summary['average_risk_score']:.2f} vs "
                        f"{other_sum['average_risk_score']:.2f} on {comparison_target['name']})"
                    )
                else:
                    parts.append(
                        "offers the shortest travel time among the safest-rated routes"
                    )

        time_diff = best_summary["total_duration_seconds"] - other_sum["total_duration_seconds"]
        if time_diff > 60:
            time_clause = f", while adding {_format_duration_diff(time_diff)} of travel time"
        elif time_diff < -60:
            time_clause = f" and is {_format_duration_diff(time_diff)} faster"
        else:
            time_clause = " with comparable travel time"

        explanation = (
            f"{best['name']} is recommended because it "
            + " and ".join(parts)
            + time_clause
            + "."
        )

    coverage_status = (
        "complete"
        if all(r["summary"].get("weather_coverage_complete") for r in routes)
        else "partial"
    )

    return {
        "recommended_route_id": best_id,
        "status": "recommended",
        "explanation": explanation,
        "weather_coverage_status": coverage_status,
    }
