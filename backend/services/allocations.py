"""Allocation list, accept, and reject operations."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError, validation
from services.lifecycle import apply_lazy_checks
from services.matching import match_donation, refresh_donation_aggregates, release_allocation
from services.safety import is_past_deadline
from services.serialize import allocation_view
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
    refresh_donation_aggregates(donation["donationId"])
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
    match_donation(donation["donationId"])
    return {
        "allocation": allocation_view(get_store().get_allocation(allocation_id)),
        "donationId": donation["donationId"],
        "releasedPlates": released,
        "replanQueued": True,
    }
