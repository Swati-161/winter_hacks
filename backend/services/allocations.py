"""Allocation list, accept, and reject operations."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError, validation
from services.events import append_agent_event, notify, user_for_ngo, user_for_volunteer
from services.lifecycle import apply_lazy_checks
from services.matching import match_donation, refresh_donation_aggregates, release_allocation
from services.safety import is_past_deadline
from services.serialize import allocation_view, donation_view
from services.volunteers import assign_volunteer
from store import get_store
from timeutil import isoformat, utcnow


def _visible(user: dict[str, Any], allocation: dict[str, Any]) -> bool:
    if user["role"] == "admin":
        return True
    if user["role"] == "ngo":
        return allocation["ngoId"] == user.get("ngoId")
    if user["role"] == "volunteer":
        return allocation.get("volunteerId") == user.get("volunteerId")
    if user["role"] == "donor":
        donation = get_store().get_donation(allocation["donationId"])
        return bool(donation and donation["donorId"] == user["userId"])
    return False


def list_allocations(user: dict[str, Any], query: dict[str, str]) -> dict[str, Any]:
    apply_lazy_checks(query.get("donationId"))
    items = [item for item in get_store().list_allocations() if _visible(user, item)]
    if query.get("donationId"):
        items = [item for item in items if item["donationId"] == query["donationId"]]
    if query.get("status"):
        items = [item for item in items if item["status"] == query["status"]]
    items.sort(key=lambda item: item.get("createdAt") or item.get("matchedAt") or "", reverse=True)
    limit = min(int(query.get("limit") or 20), 50)
    cursor = int(query.get("cursor") or 0)
    page = items[cursor : cursor + limit]
    next_cursor = str(cursor + limit) if cursor + limit < len(items) else None
    return {
        "items": [allocation_view(item) for item in page],
        "nextCursor": next_cursor,
        "serverTime": isoformat(utcnow()),
    }


def get_allocation(user: dict[str, Any], allocation_id: str) -> dict[str, Any]:
    allocation = get_store().get_allocation(allocation_id)
    if allocation is None:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    apply_lazy_checks(allocation["donationId"])
    allocation = get_store().get_allocation(allocation_id)
    if allocation is None or not _visible(user, allocation):
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    return allocation_view(allocation)


def _load_owned(user: dict[str, Any], allocation_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    if user["role"] != "ngo":
        raise ApiError(403, "FORBIDDEN", "Only the assigned NGO can respond to this allocation.")
    allocation = get_store().get_allocation(allocation_id)
    if allocation is None or allocation["ngoId"] != user.get("ngoId"):
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    apply_lazy_checks(allocation["donationId"])
    allocation = get_store().get_allocation(allocation_id)
    donation = get_store().get_donation(allocation["donationId"]) if allocation else None
    if allocation is None or donation is None:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    return allocation, donation


def accept_allocation(user: dict[str, Any], allocation_id: str) -> dict[str, Any]:
    allocation, donation = _load_owned(user, allocation_id)
    now = utcnow()
    if is_past_deadline(allocation.get("safeUntil"), now):
        raise ApiError(422, "DEADLINE_PASSED", "The operational redistribution deadline has passed.")
    if allocation["status"] != "matched":
        raise ApiError(409, "CONFLICT", "This allocation is no longer waiting for a response.")
    allocation["status"] = "accepted"
    allocation["acceptedAt"] = isoformat(now)
    allocation["version"] = int(allocation.get("version") or 1) + 1
    get_store().put_allocation(allocation)
    if not donation.get("acceptedAt"):
        donation["acceptedAt"] = isoformat(now)
        get_store().put_donation(donation)
    allocation = get_store().get_allocation(allocation_id) or allocation
    assign_volunteer(allocation, donation)
    refresh_donation_aggregates(donation["donationId"])
    append_agent_event(
        donation["donationId"],
        "accept",
        "NGO accepted the allocation.",
        tool_name="assign_ngo",
        allocation_id=allocation_id,
        ngo_id=allocation["ngoId"],
    )
    notify(
        donation["donorId"],
        "allocation_accepted",
        f"{allocation['allocatedPlates']} plates accepted by the assigned NGO.",
        allocation_id,
        donation["donationId"],
    )
    return allocation_view(get_store().get_allocation(allocation_id))


def reject_allocation(user: dict[str, Any], allocation_id: str, body: dict[str, Any]) -> dict[str, Any]:
    reason = (body.get("reason") or "").strip()
    if len(reason) < 3 or len(reason) > 280:
        raise validation("reason must be 3 to 280 characters", "reason", "length")
    allocation, donation = _load_owned(user, allocation_id)
    if allocation["status"] != "matched":
        raise ApiError(409, "CONFLICT", "This allocation is no longer waiting for a response.")

    now = utcnow()
    released = int(allocation["allocatedPlates"])
    allocation["status"] = "rejected"
    allocation["rejectionReason"] = reason
    allocation["version"] = int(allocation.get("version") or 1) + 1
    get_store().put_allocation(allocation)
    release_allocation(allocation, restore_tried=True)

    donation = get_store().get_donation(donation["donationId"]) or donation
    tried = list(donation.get("triedNgoIds") or [])
    if allocation["ngoId"] not in tried:
        tried.append(allocation["ngoId"])
    rejections = list(donation.get("rejections") or [])
    rejections.append({"ngoId": allocation["ngoId"], "reason": reason, "at": isoformat(now)})
    log = list(donation.get("agentLog") or [])
    log.append({"at": isoformat(now), "action": "reallocate", "ngoId": allocation["ngoId"], "reason": reason})
    donation["triedNgoIds"] = tried
    donation["rejections"] = rejections
    donation["agentLog"] = log[-config.AGENT_LOG_LIMIT :]
    get_store().put_donation(donation)
    refresh_donation_aggregates(donation["donationId"])
    append_agent_event(
        donation["donationId"],
        "reallocate",
        reason,
        tool_name="reallocate_donation",
        allocation_id=allocation_id,
        ngo_id=allocation["ngoId"],
    )
    notify(
        donation["donorId"],
        "allocation_rejected",
        f"An NGO declined {released} plates. Replanning that quantity.",
        allocation_id,
        donation["donationId"],
    )
    match_donation(donation["donationId"])
    notify(
        donation["donorId"],
        "reassigned",
        f"{released} plates were replanned after a rejection.",
        allocation_id,
        donation["donationId"],
    )
    return {
        "allocation": allocation_view(get_store().get_allocation(allocation_id)),
        "donationId": donation["donationId"],
        "releasedPlates": released,
        "replanQueued": True,
    }


def allocation_after_logistics(allocation_id: str, action: str) -> dict[str, Any]:
    allocation = get_store().get_allocation(allocation_id)
    donation = get_store().get_donation(allocation["donationId"]) if allocation else None
    if allocation is None or donation is None:
        raise ApiError(404, "NOT_FOUND", "Allocation not found.")
    refresh_donation_aggregates(donation["donationId"])
    append_agent_event(
        donation["donationId"],
        action,
        f"Allocation marked {allocation['status']}.",
        tool_name="generate_delivery_plan",
        allocation_id=allocation_id,
        ngo_id=allocation["ngoId"],
    )
    ngo_user = user_for_ngo(allocation["ngoId"])
    if action == "pickup":
        picked_by = "A volunteer" if allocation.get("volunteerId") else "The NGO"
        notify(donation["donorId"], "pickup_deadline", f"{picked_by} picked up the donation.", allocation_id, donation["donationId"])
        notify(
            ngo_user["userId"] if ngo_user else None,
            "pickup_deadline",
            "Pickup confirmed. Prepare to receive the delivery.",
            allocation_id,
            donation["donationId"],
        )
    return allocation_view(get_store().get_allocation(allocation_id))


def deliver_allocation(user: dict[str, Any], allocation_id: str, body: dict[str, Any]) -> dict[str, Any]:
    allocation, donation = _load_owned(user, allocation_id)
    try:
        delivered_plates = int(body["deliveredPlates"])
        people_fed = int(body["peopleFed"])
    except (KeyError, TypeError, ValueError) as exc:
        raise validation("deliveredPlates and peopleFed are required integers", "deliveredPlates", "required") from exc
    if delivered_plates < 1:
        raise validation("deliveredPlates must be >= 1", "deliveredPlates", "must be >= 1")
    if people_fed < 0:
        raise validation("peopleFed must be >= 0", "peopleFed", "must be >= 0")
    if delivered_plates > int(allocation["allocatedPlates"]):
        raise validation("deliveredPlates cannot exceed allocatedPlates", "deliveredPlates", "too large")
    if allocation["status"] == "delivered":
        raise ApiError(409, "CONFLICT", "Delivery metrics were already recorded.")
    if allocation.get("volunteerId") and allocation["status"] != "picked_up":
        raise ApiError(409, "CONFLICT", "NGO delivery confirmation requires volunteer pickup first.")
    if not allocation.get("volunteerId") and allocation["status"] not in {"accepted", "picked_up"}:
        raise ApiError(409, "CONFLICT", "This allocation is not ready for delivery confirmation.")

    now = utcnow()
    allocation["status"] = "delivered"
    allocation["taskStatus"] = "delivered"
    allocation["deliveredPlates"] = delivered_plates
    allocation["peopleFed"] = people_fed
    allocation["deliveredAt"] = isoformat(now)
    allocation["version"] = int(allocation.get("version") or 1) + 1
    get_store().put_allocation(allocation)
    release_allocation(allocation, restore_tried=False, delivered_plates=delivered_plates)
    refresh_donation_aggregates(donation["donationId"])
    latest = get_store().get_donation(donation["donationId"]) or donation
    append_agent_event(
        donation["donationId"],
        "deliver",
        f"NGO recorded {delivered_plates} delivered plates and {people_fed} people fed.",
        tool_name="generate_delivery_plan",
        allocation_id=allocation_id,
        ngo_id=allocation["ngoId"],
    )
    notify(donation["donorId"], "delivered", f"{delivered_plates} plates were marked delivered.", allocation_id, donation["donationId"])
    volunteer_user = user_for_volunteer(allocation.get("volunteerId"))
    notify(
        volunteer_user["userId"] if volunteer_user else None,
        "delivered",
        "The NGO confirmed delivery.",
        allocation_id,
        donation["donationId"],
    )
    payload = allocation_view(get_store().get_allocation(allocation_id))
    payload["donationStatus"] = latest.get("status")
    payload["donationDeliveredPlates"] = latest.get("deliveredPlates")
    payload["donationPeopleFed"] = latest.get("peopleFed")
    payload["donation"] = donation_view(latest, include_log=False)
    return payload
