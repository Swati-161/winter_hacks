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


def _road_entry(entry: dict[str, Any]) -> dict[str, Any] | None:
    if entry.get("Error") or "Duration" not in entry or "Distance" not in entry:
        return None
    try:
        distance_km = float(entry["Distance"]) / 1000.0
        duration_minutes = float(entry["Duration"]) / 60.0
    except (TypeError, ValueError):
        return None
    return {
        "distanceKm": distance_km,
        "etaMinutes": duration_minutes,
        "source": "location_service",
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
        road = _road_entry(row[index] or {})
        if road is not None:
            estimates[key] = road
    return estimates


def road_estimates_to_destination(
    origins: dict[str, tuple[float, float]],
    destination: tuple[float, float],
    client: Any | None = None,
) -> dict[str, dict[str, Any]]:
    """Return travel estimates from each origin to one destination, keyed by origin id.

    Coordinates are (lat, lng). Each origin uses the Amazon Location Service road
    distance and duration when available, and the straight-line estimate otherwise.
    """
    estimates = {key: straight_line(point, destination) for key, point in origins.items()}
    if not origins or not config.LOCATION_ROUTES_ENABLED:
        return estimates

    keys = list(origins)
    try:
        response = (client or _location_client()).calculate_route_matrix(
            Origins=[{"Position": [origins[key][1], origins[key][0]]} for key in keys],
            Destinations=[{"Position": [destination[1], destination[0]]}],
            TravelMode="Car",
        )
        matrix = response.get("RouteMatrix") or []
    except Exception:
        return estimates

    for index, key in enumerate(keys):
        if index >= len(matrix) or not matrix[index]:
            break
        road = _road_entry(matrix[index][0] or {})
        if road is not None:
            estimates[key] = road
    return estimates
