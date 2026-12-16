"""Unit tests for checkpoint interpolation, segment ETAs, and timezone handling."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from routing.services.checkpoint_service import (
    decode_polyline,
    generate_checkpoints,
    haversine_miles,
)


def _encode_polyline(coords: list[tuple[float, float]], precision: int = 6) -> str:
    factor = 10**precision
    output: list[str] = []
    prev_lat = 0
    prev_lon = 0
    for lat, lon in coords:
        ilat = round(lat * factor)
        ilon = round(lon * factor)
        for val in (ilat - prev_lat, ilon - prev_lon):
            v = ~(val << 1) if val < 0 else (val << 1)
            while v >= 0x20:
                output.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            output.append(chr(v + 63))
        prev_lat, prev_lon = ilat, ilon
    return "".join(output)


def test_decode_polyline6_roundtrip():
    original = [(41.878100, -87.629800), (40.750000, -86.900000), (39.768400, -86.158100)]
    encoded = _encode_polyline(original, precision=6)
    decoded = decode_polyline(encoded, precision=6)
    assert len(decoded) == len(original)
    for (olat, olon), (dlat, dlon) in zip(original, decoded):
        assert dlat == pytest.approx(olat, abs=1e-5)
        assert dlon == pytest.approx(olon, abs=1e-5)


@pytest.mark.parametrize("interval", [10, 25, 50])
def test_checkpoint_interpolation_and_short_final_segment(interval):
    # Create an L-shaped route (not straight line!) from Chicago south then east
    coords = [
        (41.8781, -87.6298),
        (40.8781, -87.6298),  # ~69 mi south
        (40.8781, -86.1581),  # ~76 mi east
    ]
    geom_dist = haversine_miles(*coords[0], *coords[1]) + haversine_miles(*coords[1], *coords[2])
    dep = datetime(2026, 12, 15, 8, 0, tzinfo=ZoneInfo("America/Chicago"))

    bundle = generate_checkpoints(
        coordinates=coords,
        total_distance_miles=geom_dist,
        total_duration_seconds=7200,
        departure_dt=dep,
        sampling_interval_miles=interval,
        maneuvers=None,
    )

    cps = bundle["checkpoints"]
    assert bundle["eta_method"] == "proportional"
    assert cps[0]["distance_miles"] == 0.0
    assert cps[0]["is_origin"] is True
    assert cps[-1]["is_destination"] is True
    assert cps[-1]["distance_miles"] == pytest.approx(geom_dist, abs=0.05)

    # Check intermediate checkpoint spacing and non-duplication
    for i in range(1, len(cps) - 1):
        assert cps[i]["distance_miles"] == pytest.approx(i * interval, abs=0.05)
        assert cps[i]["distance_miles"] > cps[i - 1]["distance_miles"]

    # Verify timezone conversion to UTC (CST is UTC-6)
    assert cps[0]["eta_utc"].startswith("2026-12-15T14:00:00")
    assert cps[-1]["eta_utc"].startswith("2026-12-15T16:00:00")


def test_checkpoint_eta_uses_segment_durations_when_available():
    # 3 vertices: segment 1 is slow urban traffic (50 mi in 2 hr), segment 2 is fast highway (50 mi in 1 hr)
    coords = [
        (41.0, -87.0),
        (41.724, -87.0),  # ~50 mi north
        (42.448, -87.0),  # ~50 mi north
    ]
    maneuvers = [
        {"begin_shape_index": 0, "end_shape_index": 1, "time": 7200.0, "length": 50.0},
        {"begin_shape_index": 1, "end_shape_index": 2, "time": 3600.0, "length": 50.0},
    ]
    dep = datetime(2026, 12, 15, 8, 0, tzinfo=timezone.utc)

    bundle = generate_checkpoints(
        coordinates=coords,
        total_distance_miles=100.0,
        total_duration_seconds=10800.0,
        departure_dt=dep,
        sampling_interval_miles=50,
        maneuvers=maneuvers,
    )

    cps = bundle["checkpoints"]
    assert bundle["eta_method"] == "segment_durations"
    assert len(cps) == 3
    # Midpoint at 50 miles should reflect 2 hours (7200s), NOT proportional 1.5 hours (5400s)
    assert cps[1]["elapsed_seconds"] == pytest.approx(7200.0, abs=10.0)
    assert datetime.fromisoformat(cps[1]["eta_utc"]) == dep + timedelta(seconds=cps[1]["elapsed_seconds"])
