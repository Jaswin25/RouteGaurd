"""Unit tests for deterministic RouteGuard route recommendation logic."""

from routing.services.recommendation_service import recommend_safest_route


def _make_route(
    route_id: str,
    name: str,
    severe: float = 0.0,
    high: float = 0.0,
    no_travel: float = 0.0,
    avg_risk: float | None = 0.5,
    duration: float = 3600.0,
    coverage_complete: bool = True,
):
    return {
        "route_id": route_id,
        "name": name,
        "summary": {
            "severe_risk_miles": severe,
            "high_risk_miles": high,
            "no_travel_miles": no_travel,
            "average_risk_score": avg_risk,
            "total_duration_seconds": duration,
            "weather_coverage_complete": coverage_complete,
        },
    }


def test_lexicographic_priority_prefers_fewer_severe_and_high_miles_over_speed():
    r1 = _make_route("route-1", "Route 1", severe=0.0, high=24.0, avg_risk=0.7, duration=10800)
    r2 = _make_route("route-2", "Route 2", severe=0.0, high=0.0, avg_risk=0.4, duration=11520)
    r3 = _make_route("route-3", "Route 3", severe=10.0, high=0.0, avg_risk=0.5, duration=10200)

    rec = recommend_safest_route([r1, r2, r3])
    assert rec["status"] == "recommended"
    assert rec["recommended_route_id"] == "route-2"
    assert "Route 2" in rec["explanation"]
    assert "24.0 fewer high-risk miles" in rec["explanation"]


def test_excludes_no_travel_routes():
    r1 = _make_route("route-1", "Route 1", severe=0.0, high=0.0, no_travel=5.0, avg_risk=0.2, duration=3000)
    r2 = _make_route("route-2", "Route 2", severe=10.0, high=0.0, no_travel=0.0, avg_risk=0.9, duration=4000)

    rec = recommend_safest_route([r1, r2])
    assert rec["status"] == "recommended"
    assert rec["recommended_route_id"] == "route-2"


def test_all_routes_no_travel():
    r1 = _make_route("route-1", "Route 1", no_travel=12.0)
    r2 = _make_route("route-2", "Route 2", no_travel=25.0)

    rec = recommend_safest_route([r1, r2])
    assert rec["status"] == "no_safe_route"
    assert rec["recommended_route_id"] is None
    assert rec["explanation"] == "No safe route available. Consider delaying your departure."


def test_incomplete_coverage_cannot_be_verified_safe():
    r1 = _make_route("route-1", "Route 1", coverage_complete=False, avg_risk=0.1)
    r2 = _make_route("route-2", "Route 2", coverage_complete=False, avg_risk=0.2)

    rec = recommend_safest_route([r1, r2])
    assert rec["status"] == "incomplete_coverage"
    assert rec["recommended_route_id"] is None
    assert "incomplete" in rec["explanation"].lower()


def test_tiebreaker_uses_avg_risk_then_duration():
    r1 = _make_route("route-1", "Route 1", severe=0.0, high=0.0, avg_risk=0.30, duration=4200)
    r2 = _make_route("route-2", "Route 2", severe=0.0, high=0.0, avg_risk=0.30, duration=3800)

    rec = recommend_safest_route([r1, r2])
    assert rec["recommended_route_id"] == "route-2"
