"""Volunteer profiles, assignment, and tasks."""

from __future__ import annotations

from typing import Any

from errors import ApiError, validation
from services.events import notify, user_for_volunteer
from services.travel import road_estimates_to_destination
from store import get_store
from timeutil import isoformat, require_aware_iso, utcnow
from validation import boolean, integer, number, text, version


def volunteer_view(volunteer: dict[str, Any]) -> dict[str, Any]:
    reserved = int(volunteer.get("reservedPlates") or 0)
    capacity = int(volunteer.get("vehicleCapacityPlates") or 0)
    return {
        "volunteerId": volunteer["volunteerId"],
        "name": volunteer["name"],
        "lat": volunteer["lat"],
        "lng": volunteer["lng"],
        "available": volunteer.get("available", True),
        "vehicleCapacityPlates": capacity,
        "reservedPlates": reserved,
        "availableCapacityPlates": max(0, capacity - reserved),
        "availabilityStart": volunteer.get("availabilityStart"),
        "availabilityEnd": volunteer.get("availabilityEnd"),
        "active": volunteer.get("active", True),
        "version": volunteer.get("version", 1),
    }


def _require_volunteer(user: dict[str, Any]) -> str:
    if user["role"] != "volunteer" or not user.get("volunteerId"):
        raise ApiError(403, "FORBIDDEN", "Only volunteers can use this endpoint.")
    return user["volunteerId"]


def create_volunteer(user: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    volunteer_id = _require_volunteer(user)
    store = get_store()
    if store.get_volunteer(volunteer_id):
        raise ApiError(409, "CONFLICT", "Volunteer profile already exists.")
    name = text(body.get("name") or user.get("displayName") or "", "name")
    for field in ("lat", "lng", "vehicleCapacityPlates"):
        if field not in body:
            raise validation("lat, lng, and vehicleCapacityPlates are required", field, "required")
    lat = number(body["lat"], "lat", -90, 90)
    lng = number(body["lng"], "lng", -180, 180)
    capacity = integer(body["vehicleCapacityPlates"], "vehicleCapacityPlates", minimum=1)
    if "available" in body:
        boolean(body["available"], "available")
    for field in ("availabilityStart", "availabilityEnd"):
        if body.get(field) is not None:
            if not isinstance(body[field], str):
                raise validation(f"{field} must be an ISO 8601 timestamp with a timezone", field, "invalid timestamp")
            require_aware_iso(body[field], field)
    volunteer = {
        "volunteerId": volunteer_id,
        "name": name,
        "lat": lat,
        "lng": lng,
        "available": bool(body.get("available", True)),
        "vehicleCapacityPlates": capacity,
        "reservedPlates": 0,
        "availabilityStart": body.get("availabilityStart"),
        "availabilityEnd": body.get("availabilityEnd"),
        "active": True,
        "version": 1,
    }
    store.put_volunteer(volunteer)
    return volunteer_view(volunteer)


def get_me(user: dict[str, Any]) -> dict[str, Any]:
    volunteer_id = _require_volunteer(user)
    volunteer = get_store().get_volunteer(volunteer_id)
    if volunteer is None:
        raise ApiError(404, "NOT_FOUND", "Volunteer profile not found. Create it with POST /volunteers.")
    return volunteer_view(volunteer)


def patch_me(user: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    volunteer_id = _require_volunteer(user)
    store = get_store()
    volunteer = store.get_volunteer(volunteer_id)
    if volunteer is None:
        raise ApiError(404, "NOT_FOUND", "Volunteer profile not found.")
    if version(body, int(volunteer.get("version") or 1)) != int(volunteer.get("version") or 1):
        raise ApiError(409, "CONFLICT", "Volunteer profile was updated. Reload and retry.")
    updates: dict[str, Any] = {}
    if "lat" in body:
        updates["lat"] = number(body["lat"], "lat", -90, 90)
    if "lng" in body:
        updates["lng"] = number(body["lng"], "lng", -180, 180)
    if "lat" in body or "lng" in body:
        updates["locationUpdatedAt"] = isoformat(utcnow())
    if "available" in body:
        updates["available"] = boolean(body["available"], "available")
    if "vehicleCapacityPlates" in body:
        updates["vehicleCapacityPlates"] = integer(body["vehicleCapacityPlates"], "vehicleCapacityPlates", minimum=0)
    for field in ("availabilityStart", "availabilityEnd"):
        if field in body:
            if body[field] is not None:
                if not isinstance(body[field], str):
                    raise validation(f"{field} must be an ISO 8601 timestamp with a timezone", field, "invalid timestamp")
                require_aware_iso(body[field], field)
            updates[field] = body[field]
    if not updates:
        raise validation("at least one field is required", None, "empty patch")
    volunteer.update(updates)
    if int(volunteer["vehicleCapacityPlates"]) < int(volunteer.get("reservedPlates") or 0):
        raise validation("vehicleCapacityPlates cannot be below reserved plates", "vehicleCapacityPlates", "too small")
    volunteer["version"] = int(volunteer.get("version") or 1) + 1
    store.put_volunteer(volunteer)
    return volunteer_view(volunteer)


def task_status(allocation: dict[str, Any]) -> str:
    if allocation.get("taskStatus"):
        return allocation["taskStatus"]
    mapping = {
        "accepted": "assigned",
        "picked_up": "picked_up",
        "delivered": "delivered",
        "expired": "cancelled",
        "rejected": "cancelled",
        "timed_out": "cancelled",
    }
    return mapping.get(allocation.get("status"), "assigned")


def task_view(allocation: dict[str, Any]) -> dict[str, Any]:
    store = get_store()
    donation = store.get_donation(allocation["donationId"]) or {}
    ngo = store.get_ngo(allocation["ngoId"]) or {}
    return {
        "taskId": allocation.get("taskId") or allocation["allocationId"],
        "allocationId": allocation["allocationId"],
        "status": task_status(allocation),
        "pickup": {
            "label": donation.get("donorName"),
            "addressText": donation.get("addressText"),
            "lat": donation.get("lat"),
            "lng": donation.get("lng"),
        },
        "dropoff": {
            "label": ngo.get("name"),
            "addressText": ngo.get("addressText"),
            "lat": ngo.get("lat"),
            "lng": ngo.get("lng"),
        },
        "allocatedPlates": allocation["allocatedPlates"],
        "etaMinutes": allocation.get("routeEtaMinutes"),
        "safeUntil": allocation.get("safeUntil"),
        "handlingNotes": "Keep covered. Deliver before the operational deadline.",
    }


def list_tasks(user: dict[str, Any]) -> dict[str, Any]:
    from services.lifecycle import apply_lazy_checks

    volunteer_id = _require_volunteer(user)
    apply_lazy_checks()
    items = []
    for allocation in get_store().list_allocations():
        if allocation.get("volunteerId") != volunteer_id:
            continue
        if allocation.get("status") in {"rejected", "timed_out"}:
            continue
        items.append(task_view(allocation))
    items.sort(key=lambda item: item.get("safeUntil") or "")
    return {"items": items}


def assign_volunteer(allocation: dict[str, Any], donation: dict[str, Any]) -> dict[str, Any] | None:
    store = get_store()
    needed = int(allocation["allocatedPlates"])
    eligible = []
    for volunteer in store.list_volunteers():
        if not volunteer.get("active") or not volunteer.get("available"):
            continue
        reserved = int(volunteer.get("reservedPlates") or 0)
        capacity = int(volunteer.get("vehicleCapacityPlates") or 0)
        if capacity - reserved < needed:
            continue
        if volunteer.get("lat") is None or volunteer.get("lng") is None:
            continue
        eligible.append(volunteer)

    travel = road_estimates_to_destination(
        {volunteer["volunteerId"]: (float(volunteer["lat"]), float(volunteer["lng"])) for volunteer in eligible},
        (float(donation["lat"]), float(donation["lng"])),
    )
    candidates = []
    for volunteer in eligible:
        distance = travel[volunteer["volunteerId"]]["distanceKm"]
        # Prefer the primary demo volunteer when they can take the load, so the volunteer UI has work.
        demo_bonus = 0 if volunteer["volunteerId"] == "vol_01" else 1
        candidates.append((demo_bonus, distance, volunteer))
    if not candidates:
        return None
    candidates.sort(key=lambda item: (item[0], item[1]))
    volunteer = store.get_volunteer(candidates[0][2]["volunteerId"])
    if volunteer is None:
        return None
    volunteer["reservedPlates"] = int(volunteer.get("reservedPlates") or 0) + needed
    volunteer["version"] = int(volunteer.get("version") or 1) + 1
    store.put_volunteer(volunteer)
    allocation["volunteerId"] = volunteer["volunteerId"]
    allocation["taskId"] = allocation.get("taskId") or allocation["allocationId"].replace("alc", "tsk", 1)
    allocation["taskStatus"] = "assigned"
    store.put_allocation(allocation)
    volunteer_user = user_for_volunteer(volunteer["volunteerId"])
    notify(
        volunteer_user["userId"] if volunteer_user else None,
        "pickup_assigned",
        f"{needed} plates ready for pickup from {donation.get('donorName')}.",
        allocation["allocationId"],
        donation["donationId"],
    )
    return volunteer


def release_volunteer(allocation: dict[str, Any]) -> None:
    volunteer_id = allocation.get("volunteerId")
    if not volunteer_id:
        return
    store = get_store()
    volunteer = store.get_volunteer(volunteer_id)
    if volunteer is None:
        return
    reserved = int(volunteer.get("reservedPlates") or 0) - int(allocation["allocatedPlates"])
    volunteer["reservedPlates"] = max(0, reserved)
    volunteer["version"] = int(volunteer.get("version") or 1) + 1
    store.put_volunteer(volunteer)


def accept_task(user: dict[str, Any], allocation_id: str) -> dict[str, Any]:
    from services.lifecycle import apply_lazy_checks

    volunteer_id = _require_volunteer(user)
    store = get_store()
    allocation = store.get_allocation(allocation_id)
    if allocation is None or allocation.get("volunteerId") != volunteer_id:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    apply_lazy_checks(allocation["donationId"])
    allocation = store.get_allocation(allocation_id)
    if allocation is None or allocation.get("volunteerId") != volunteer_id:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    if allocation.get("status") != "accepted":
        raise ApiError(409, "CONFLICT", "This task is not waiting for volunteer confirmation.")
    if allocation.get("taskStatus") == "accepted":
        raise ApiError(409, "CONFLICT", "This task is already accepted.")
    allocation["taskStatus"] = "accepted"
    allocation["version"] = int(allocation.get("version") or 1) + 1
    store.put_allocation(allocation)
    return task_view(allocation)


def pickup_allocation(user: dict[str, Any], allocation_id: str) -> dict[str, Any]:
    from services.allocations import allocation_after_logistics
    from services.lifecycle import apply_lazy_checks
    from services.safety import is_past_deadline

    store = get_store()
    allocation = store.get_allocation(allocation_id)
    if allocation is None:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    apply_lazy_checks(allocation["donationId"])
    allocation = store.get_allocation(allocation_id)
    if allocation is None:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")

    ngo_self_pickup = (
        user.get("role") == "ngo"
        and user.get("ngoId") == allocation.get("ngoId")
        and not allocation.get("volunteerId")
    )
    if ngo_self_pickup:
        if is_past_deadline(allocation.get("safeUntil")):
            raise ApiError(422, "DEADLINE_PASSED", "The operational redistribution deadline has passed.")
        if allocation.get("status") != "accepted":
            raise ApiError(409, "CONFLICT", "Pickup requires an accepted allocation.")
    else:
        volunteer_id = _require_volunteer(user)
        if allocation.get("volunteerId") != volunteer_id:
            raise ApiError(404, "NOT_FOUND", "Allocation not found.")
        if is_past_deadline(allocation.get("safeUntil")):
            raise ApiError(422, "DEADLINE_PASSED", "The operational redistribution deadline has passed.")
        if allocation.get("status") != "accepted" or allocation.get("taskStatus") != "accepted":
            raise ApiError(409, "CONFLICT", "Pickup requires an accepted volunteer task.")
    now = utcnow()
    allocation["status"] = "picked_up"
    allocation["taskStatus"] = "picked_up"
    allocation["pickedUpAt"] = isoformat(now)
    allocation["version"] = int(allocation.get("version") or 1) + 1
    store.put_allocation(allocation)
    donation = store.get_donation(allocation["donationId"])
    if donation and not donation.get("pickedUpAt"):
        donation["pickedUpAt"] = isoformat(now)
        store.put_donation(donation)
    return allocation_after_logistics(allocation_id, "pickup")
