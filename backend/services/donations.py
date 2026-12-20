"""Donation create, list, and detail operations."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import config
from errors import ApiError, validation
from ids import new_id
from services.events import append_agent_event
from services.lifecycle import apply_lazy_checks
from services.matching import match_donation
from services.safety import compute_safe_until, is_past_deadline, review_reasons
from services.serialize import donation_view
from store import get_store
from timeutil import isoformat, require_aware_iso, utcnow
from validation import boolean, integer, number, pagination, text


def _timestamp(body: dict[str, Any], field: str):
    value = body.get(field)
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise validation(f"{field} must be an ISO 8601 timestamp with a timezone", field, "invalid timestamp")
    return require_aware_iso(value, field)


def _require_number(body: dict[str, Any], field: str, low: float, high: float) -> float:
    if field not in body:
        raise validation(f"{field} is required", field, "required")
    return number(body[field], field, low, high)


def create_donation(user: dict[str, Any], body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    if user["role"] != "donor":
        raise ApiError(403, "FORBIDDEN", "Only donors can create donations.")

    donor_name = text(body.get("donorName"), "donorName")
    if body.get("eventType") not in config.EVENT_TYPES:
        raise validation("eventType is invalid", "eventType", "unknown event type")
    food_items = body.get("foodItems")
    if not isinstance(food_items, list) or not food_items:
        raise validation("foodItems must be a non-empty list", "foodItems", "required")
    cleaned_items = []
    for index, item in enumerate(food_items):
        if not isinstance(item, dict) or not isinstance(item.get("name"), str) or not item["name"].strip():
            raise validation("each food item needs a name", f"foodItems[{index}].name", "required")
        if "isVeg" not in item:
            raise validation("each food item needs isVeg", f"foodItems[{index}].isVeg", "required")
        cleaned_items.append(
            {"name": item["name"].strip(), "isVeg": boolean(item["isVeg"], f"foodItems[{index}].isVeg")}
        )

    if "plates" not in body:
        raise validation("plates must be a positive integer", "plates", "must be >= 1")
    plates = integer(body["plates"], "plates", minimum=1)
    if body.get("category") not in config.FOOD_CATEGORIES:
        raise validation("category must be cooked or packaged", "category", "invalid")
    if body.get("untouchedConfirmed") is not True:
        raise validation("untouchedConfirmed must be true", "untouchedConfirmed", "must be true")

    lat = _require_number(body, "lat", -90, 90)
    lng = _require_number(body, "lng", -180, 180)
    address = text(body.get("addressText"), "addressText")

    handling = body.get("handlingHistory")
    if handling is not None and not isinstance(handling, dict):
        raise validation("handlingHistory must be an object", "handlingHistory", "must be an object")
    if isinstance(handling, dict):
        for field in ("keptCovered", "reheated", "packageIntact"):
            if handling.get(field) is not None:
                boolean(handling[field], f"handlingHistory.{field}")
        if handling.get("temperatureC") is not None:
            number(handling["temperatureC"], "handlingHistory.temperatureC")
        if handling.get("notes") is not None and not isinstance(handling["notes"], str):
            raise validation("handlingHistory.notes must be text", "handlingHistory.notes", "must be text")

    image_keys = body.get("imageKeys")
    if image_keys is not None and (
        not isinstance(image_keys, list) or any(not isinstance(item, str) for item in image_keys)
    ):
        raise validation("imageKeys must be a list of strings", "imageKeys", "must be a list")

    now = utcnow()
    cooked_at = _timestamp(body, "cookedAt")
    _timestamp(body, "expiryDate")
    if cooked_at and cooked_at > now + timedelta(minutes=2):
        raise validation("cookedAt cannot be in the future", "cookedAt", "must not be in the future")
    reasons = review_reasons(body)
    safe_until = None if reasons else compute_safe_until(body)
    if not reasons and is_past_deadline(safe_until, now):
        raise ApiError(422, "DEADLINE_PASSED", "The operational redistribution deadline has already passed.")

    donation_id = new_id("dnr")
    status = "needs_review" if reasons else "pending"
    donation = {
        "donationId": donation_id,
        "donorId": user["userId"],
        "donorName": donor_name,
        "eventType": body["eventType"],
        "foodItems": cleaned_items,
        "plates": plates,
        "allocatedPlates": 0,
        "deliveredPlates": 0,
        "category": body["category"],
        "cookedAt": body.get("cookedAt"),
        "expiryDate": body.get("expiryDate"),
        "storageCondition": body.get("storageCondition"),
        "handlingHistory": body.get("handlingHistory") or {},
        "untouchedConfirmed": True,
        "imageKeys": body.get("imageKeys") or [],
        "safetyReviewStatus": "needs_review" if reasons else "approved",
        "safeUntil": safe_until,
        "createdAt": isoformat(now),
        "matchedAt": None,
        "acceptedAt": None,
        "pickedUpAt": None,
        "deliveredAt": None,
        "lat": lat,
        "lng": lng,
        "addressText": address,
        "status": status,
        "matchReason": None,
        "matchSource": None,
        "triedNgoIds": [],
        "rejections": [],
        "peopleFed": 0,
        "containsNonVeg": any(not item["isVeg"] for item in cleaned_items),
        "agentLog": [],
        "version": 1,
    }
    get_store().put_donation(donation)
    append_agent_event(
        donation_id,
        "validate",
        "Donation stored." if not reasons else "Donation needs human review: " + ", ".join(reasons),
        tool_name="validate_donation",
        outcome="needs_review" if reasons else "approved",
    )
    if not reasons:
        match_donation(donation_id)

    response = {
        "donationId": donation_id,
        "status": status,
        "safetyReviewStatus": donation["safetyReviewStatus"],
        "safeUntil": safe_until,
        "createdAt": donation["createdAt"],
    }
    if reasons:
        response["reviewReasons"] = reasons
    return 202, response


def _visible(user: dict[str, Any], donation: dict[str, Any]) -> bool:
    store = get_store()
    if user["role"] == "admin":
        return True
    if user["role"] == "donor":
        return donation["donorId"] == user["userId"]
    allocations = [item for item in store.list_allocations() if item["donationId"] == donation["donationId"]]
    if user["role"] == "ngo":
        return any(item["ngoId"] == user.get("ngoId") for item in allocations)
    if user["role"] == "volunteer":
        volunteer_id = user.get("volunteerId")
        return any(item.get("volunteerId") == volunteer_id for item in allocations)
    return False


def list_donations(user: dict[str, Any], query: dict[str, str]) -> dict[str, Any]:
    apply_lazy_checks()
    status = query.get("status")
    limit, cursor = pagination(query)
    items = [item for item in get_store().list_donations() if _visible(user, item)]
    if status:
        items = [item for item in items if item.get("status") == status]
    items.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
    page = items[cursor : cursor + limit]
    next_cursor = str(cursor + limit) if cursor + limit < len(items) else None
    return {
        "items": [donation_view(item, include_log=False) for item in page],
        "nextCursor": next_cursor,
        "serverTime": isoformat(utcnow()),
    }


def get_donation(user: dict[str, Any], donation_id: str) -> dict[str, Any]:
    apply_lazy_checks(donation_id)
    donation = get_store().get_donation(donation_id)
    if donation is None or not _visible(user, donation):
        raise ApiError(404, "NOT_FOUND", "Donation not found.")
    return donation_view(donation, include_log=True)
