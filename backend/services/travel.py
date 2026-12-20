"""Road travel estimates from Amazon Location Service, with straight-line fallbacks."""

from __future__ import annotations

from typing import Any

import config
from geo import haversine_km, travel_minutes


def _location_client():
    import boto3
    from botocore.config import Config

    timeout = float(config.LOCATION_TIMEOUT_SECONDS)
    return boto3.client(
        "geo-routes",
        region_name=config.AWS_REGION,
        config=Config(connect_timeout=timeout, read_timeout=timeout, retries={"max_attempts": 1}),
    )


def straight_line(origin: tuple[float, float], destination: tuple[float, float]) -> dict[str, Any]:
    """origin and destination are (lat, lng)."""
    distance = haversine_km(origin[0], origin[1], destination[0], destination[1])
    return {
        "distanceKm": distance,
        "etaMinutes": travel_minutes(distance),
        "source": "haversine_fallback",
    }


def road_estimates(
    origin: tuple[float, float],
    destinations: dict[str, tuple[float, float]],
    client: Any | None = None,
) -> dict[str, dict[str, Any]]:
    """Return travel estimates from one origin to each destination, keyed by destination id.

    Coordinates are (lat, lng). Each destination uses the Amazon Location Service
    road distance and duration when available, and the straight-line estimate otherwise.
    """
    estimates = {key: straight_line(origin, point) for key, point in destinations.items()}
    if not destinations or not config.LOCATION_ROUTES_ENABLED:
        return estimates

    keys = list(destinations)
    try:
        response = (client or _location_client()).calculate_route_matrix(
            Origins=[{"Position": [origin[1], origin[0]]}],
            Destinations=[{"Position": [destinations[key][1], destinations[key][0]]} for key in keys],
            TravelMode="Car",
        )
        row = (response.get("RouteMatrix") or [[]])[0]
    except Exception:
        return estimates

    for index, key in enumerate(keys):
        if index >= len(row):
            break
        entry = row[index] or {}
        if entry.get("Error") or "Duration" not in entry or "Distance" not in entry:
            continue
        try:
            distance_km = float(entry["Distance"]) / 1000.0
            duration_minutes = float(entry["Duration"]) / 60.0
        except (TypeError, ValueError):
            continue
        estimates[key] = {
            "distanceKm": distance_km,
            "etaMinutes": duration_minutes,
            "source": "location_service",
        }
    return estimates
