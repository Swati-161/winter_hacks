"""Route lookup using a straight-line Haversine fallback."""

from __future__ import annotations

from typing import Any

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
    return False


def get_route(user: dict[str, Any], route_id: str) -> dict[str, Any]:
    if user["role"] not in {"volunteer", "ngo", "admin"}:
        raise ApiError(403, "FORBIDDEN", "Only volunteers, involved NGOs, and admins can view routes.")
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
    if volunteer is not None and volunteer.get("lat") is not None and volunteer.get("lng") is not None:
        distance += haversine_km(float(volunteer["lat"]), float(volunteer["lng"]), pickup_lat, pickup_lng)

    task_id = allocation.get("taskId") or allocation["allocationId"].replace("alc", "tsk", 1)
    return {
        "routeId": task_id,
        "volunteerId": volunteer_id,
        "etaMinutes": round(travel_minutes(distance)),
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
            "coordinates": [[pickup_lng, pickup_lat], [dropoff_lng, dropoff_lat]],
        },
        "source": "haversine_fallback",
    }
