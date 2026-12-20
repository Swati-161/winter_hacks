"""Route lookup using Amazon Location Service, with a straight-line Haversine fallback."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError
from geo import haversine_km, travel_minutes
from services.lifecycle import apply_lazy_checks
from store import get_store


def _find_allocation(route_id: str) -> dict[str, Any] | None:
    store = get_store()
    allocation = store.get_allocation(route_id)
    if allocation is not None:
        return allocation
    for item in store.list_allocations():
        task_id = item.get("taskId") or item["allocationId"].replace("alc", "tsk", 1)
        if task_id == route_id or item["allocationId"] == route_id:
            return item
    return None


def _visible(user: dict[str, Any], allocation: dict[str, Any]) -> bool:
    if user["role"] == "admin":
        return True
    if user["role"] == "volunteer":
        return bool(allocation.get("volunteerId")) and allocation.get("volunteerId") == user.get("volunteerId")
    if user["role"] == "ngo":
        return allocation.get("ngoId") == user.get("ngoId")
    if user["role"] == "donor":
        donation = get_store().get_donation(allocation["donationId"])
        return donation is not None and donation.get("donorId") == user.get("userId")
    return False


def _location_client():
    import boto3
    from botocore.config import Config

    timeout = float(config.LOCATION_TIMEOUT_SECONDS)
    return boto3.client(
        "geo-routes",
        region_name=config.AWS_REGION,
        config=Config(connect_timeout=timeout, read_timeout=timeout, retries={"max_attempts": 1}),
    )


def _duration_seconds(leg: dict[str, Any]) -> float:
    details = leg.get("VehicleLegDetails") or {}
    summary = details.get("Summary") or {}
    overview = summary.get("Overview") or {}
    if "Duration" in overview:
        return float(overview["Duration"])
    if "Duration" in summary:
        return float(summary["Duration"])
    raise ValueError("Location Service leg has no duration.")


def road_route(
    pickup: tuple[float, float],
    dropoff: tuple[float, float],
    volunteer: tuple[float, float] | None,
    client: Any | None = None,
) -> tuple[list[list[float]], float]:
    """Return road geometry from pickup to dropoff and total travel seconds.

    Points are (lng, lat). When a volunteer is assigned, travel from the volunteer
    to the pickup is included in the duration.
    """
    request: dict[str, Any] = {
        "Destination": [dropoff[0], dropoff[1]],
        "TravelMode": "Car",
        "LegGeometryFormat": "Simple",
    }
    if volunteer is None:
        request["Origin"] = [pickup[0], pickup[1]]
    else:
        request["Origin"] = [volunteer[0], volunteer[1]]
        request["Waypoints"] = [{"Position": [pickup[0], pickup[1]]}]

    response = (client or _location_client()).calculate_routes(**request)
    routes = response.get("Routes") or []
    if not routes:
        raise ValueError("Location Service returned no route.")
    legs = routes[0].get("Legs") or []
    expected_legs = 1 if volunteer is None else 2
    if len(legs) != expected_legs:
        raise ValueError("Location Service returned an unexpected number of legs.")

    delivery_leg = legs[-1]
    line = (delivery_leg.get("Geometry") or {}).get("LineString") or []
    coordinates = [[float(point[0]), float(point[1])] for point in line]
    if len(coordinates) < 2:
        raise ValueError("Location Service returned no road geometry.")
    seconds = sum(_duration_seconds(leg) for leg in legs)
    return coordinates, seconds


def get_route(user: dict[str, Any], route_id: str) -> dict[str, Any]:
    if user["role"] not in {"donor", "volunteer", "ngo", "admin"}:
        raise ApiError(403, "FORBIDDEN", "Only the donor, the assigned volunteer, involved NGOs, and admins can view routes.")
    allocation = _find_allocation(route_id)
    if allocation is None or not _visible(user, allocation):
        raise ApiError(404, "NOT_FOUND", "Route not found.")
    apply_lazy_checks(allocation["donationId"])
    allocation = _find_allocation(route_id) or allocation

    store = get_store()
    donation = store.get_donation(allocation["donationId"])
    ngo = store.get_ngo(allocation["ngoId"])
    if donation is None or ngo is None:
        raise ApiError(404, "NOT_FOUND", "Route not found.")

    pickup_lat = float(donation["lat"])
    pickup_lng = float(donation["lng"])
    dropoff_lat = float(ngo["lat"])
    dropoff_lng = float(ngo["lng"])
    distance = haversine_km(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)

    volunteer_id = allocation.get("volunteerId")
    volunteer = store.get_volunteer(volunteer_id) if volunteer_id else None
    volunteer_point = None
    if volunteer is not None and volunteer.get("lat") is not None and volunteer.get("lng") is not None:
        volunteer_point = (float(volunteer["lng"]), float(volunteer["lat"]))
        distance += haversine_km(float(volunteer["lat"]), float(volunteer["lng"]), pickup_lat, pickup_lng)

    coordinates = [[pickup_lng, pickup_lat], [dropoff_lng, dropoff_lat]]
    eta_minutes = round(travel_minutes(distance))
    source = "haversine_fallback"

    if config.LOCATION_ROUTES_ENABLED:
        try:
            coordinates, seconds = road_route(
                (pickup_lng, pickup_lat),
                (dropoff_lng, dropoff_lat),
                volunteer_point,
            )
            eta_minutes = max(1, round(seconds / 60)) if seconds > 0 else 0
            source = "location_service"
        except Exception:
            source = "haversine_fallback"

    task_id = allocation.get("taskId") or allocation["allocationId"].replace("alc", "tsk", 1)
    return {
        "routeId": task_id,
        "volunteerId": volunteer_id,
        "volunteerName": (volunteer.get("name") or volunteer_id) if volunteer is not None else None,
        "volunteerLocation": (
            {
                "lat": float(volunteer["lat"]),
                "lng": float(volunteer["lng"]),
                "updatedAt": volunteer.get("locationUpdatedAt"),
            }
            if volunteer_point is not None and volunteer is not None
            else None
        ),
        "allocationStatus": allocation.get("status"),
        "etaMinutes": eta_minutes,
        "stops": [
            {
                "seq": 1,
                "kind": "pickup",
                "allocationId": allocation["allocationId"],
                "lat": pickup_lat,
                "lng": pickup_lng,
            },
            {
                "seq": 2,
                "kind": "dropoff",
                "allocationId": allocation["allocationId"],
                "lat": dropoff_lat,
                "lng": dropoff_lng,
            },
        ],
        "geometry": {
            "type": "LineString",
            "coordinates": coordinates,
        },
        "source": source,
    }
