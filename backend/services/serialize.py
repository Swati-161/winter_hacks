"""Read-model shaping for API responses."""

from __future__ import annotations

from typing import Any

import config
from store import get_store
from timeutil import isoformat, minutes_between, parse_iso, utcnow


def ngo_capacity(ngo: dict[str, Any]) -> tuple[int, int]:
    reserved = int(ngo.get("reservedPlates") or 0)
    capacity = int(ngo.get("capacityPlates") or 0)
    demand = int(ngo.get("demandPlates") or 0)
    available = max(0, capacity - reserved)
    unmet = max(0, demand - reserved)
    return available, unmet


def public_ngo(ngo: dict[str, Any]) -> dict[str, Any]:
    available, unmet = ngo_capacity(ngo)
    return {
        "ngoId": ngo["ngoId"],
        "name": ngo["name"],
        "lat": ngo["lat"],
        "lng": ngo["lng"],
        "addressText": ngo["addressText"],
        "capacityPlates": ngo["capacityPlates"],
        "demandPlates": ngo["demandPlates"],
        "reservedPlates": ngo.get("reservedPlates") or 0,
        "availableCapacityPlates": available,
        "unmetDemandPlates": unmet,
        "needLevel": ngo["needLevel"],
        "acceptsNonVeg": ngo["acceptsNonVeg"],
        "storageCapabilities": ngo.get("storageCapabilities") or [],
        "dietaryRestrictions": ngo.get("dietaryRestrictions") or [],
        "active": ngo.get("active", True),
    }


def self_ngo(ngo: dict[str, Any]) -> dict[str, Any]:
    payload = public_ngo(ngo)
    payload["phone"] = ngo.get("phone")
    payload["updatedAt"] = ngo.get("updatedAt")
    payload["version"] = ngo.get("version", 1)
    return payload


def allocation_summary(allocation: dict[str, Any], ngo_name: str) -> dict[str, Any]:
    return {
        "allocationId": allocation["allocationId"],
        "ngoId": allocation["ngoId"],
        "ngoName": ngo_name,
        "volunteerId": allocation.get("volunteerId"),
        "allocatedPlates": allocation["allocatedPlates"],
        "status": allocation["status"],
        "responseDeadline": allocation.get("responseDeadline"),
        "routeEtaMinutes": allocation.get("routeEtaMinutes"),
    }


def donation_allocations(donation_id: str) -> list[dict[str, Any]]:
    store = get_store()
    items = [item for item in store.list_allocations() if item["donationId"] == donation_id]
    items.sort(key=lambda item: item.get("createdAt") or item.get("matchedAt") or "")
    return items


def donation_view(donation: dict[str, Any], include_log: bool = True) -> dict[str, Any]:
    store = get_store()
    now = utcnow()
    allocations = donation_allocations(donation["donationId"])
    summaries = []
    for allocation in allocations:
        ngo = store.get_ngo(allocation["ngoId"]) or {}
        summaries.append(allocation_summary(allocation, ngo.get("name") or allocation["ngoId"]))

    remaining = max(0, int(donation["plates"]) - int(donation.get("allocatedPlates") or 0))
    warning = False
    deadline = parse_iso(donation.get("safeUntil"))
    if deadline is not None:
        warning = 0 <= minutes_between(deadline, now) <= config.WARNING_MINUTES

    payload = {
        "donationId": donation["donationId"],
        "donorId": donation["donorId"],
        "donorName": donation["donorName"],
        "eventType": donation["eventType"],
        "foodItems": donation["foodItems"],
        "plates": donation["plates"],
        "allocatedPlates": donation.get("allocatedPlates") or 0,
        "deliveredPlates": donation.get("deliveredPlates") or 0,
        "remainingPlates": remaining,
        "category": donation["category"],
        "cookedAt": donation.get("cookedAt"),
        "expiryDate": donation.get("expiryDate"),
        "storageCondition": donation.get("storageCondition"),
        "handlingHistory": donation.get("handlingHistory") or {},
        "untouchedConfirmed": donation.get("untouchedConfirmed", False),
        "imageKeys": donation.get("imageKeys") or [],
        "safetyReviewStatus": donation.get("safetyReviewStatus"),
        "safeUntil": donation.get("safeUntil"),
        "createdAt": donation.get("createdAt"),
        "matchedAt": donation.get("matchedAt"),
        "acceptedAt": donation.get("acceptedAt"),
        "pickedUpAt": donation.get("pickedUpAt"),
        "deliveredAt": donation.get("deliveredAt"),
        "lat": donation["lat"],
        "lng": donation["lng"],
        "addressText": donation["addressText"],
        "status": donation["status"],
        "matchReason": donation.get("matchReason"),
        "matchSource": donation.get("matchSource"),
        "triedNgoIds": donation.get("triedNgoIds") or [],
        "rejections": donation.get("rejections") or [],
        "peopleFed": donation.get("peopleFed") or 0,
        "containsNonVeg": donation.get("containsNonVeg", False),
        "warning": warning,
        "allocations": summaries,
        "serverTime": isoformat(now),
    }
    if include_log:
        payload["agentLog"] = donation.get("agentLog") or []
    return payload


def allocation_view(allocation: dict[str, Any]) -> dict[str, Any]:
    store = get_store()
    donation = store.get_donation(allocation["donationId"]) or {}
    ngo = store.get_ngo(allocation["ngoId"]) or {}
    return {
        "allocationId": allocation["allocationId"],
        "donationId": allocation["donationId"],
        "ngoId": allocation["ngoId"],
        "ngoName": ngo.get("name") or allocation["ngoId"],
        "volunteerId": allocation.get("volunteerId"),
        "allocatedPlates": allocation["allocatedPlates"],
        "deliveredPlates": allocation.get("deliveredPlates") or 0,
        "peopleFed": allocation.get("peopleFed") or 0,
        "status": allocation["status"],
        "matchReason": allocation.get("matchReason"),
        "routeEtaMinutes": allocation.get("routeEtaMinutes"),
        "safeUntil": allocation.get("safeUntil"),
        "matchedAt": allocation.get("matchedAt"),
        "responseDeadline": allocation.get("responseDeadline"),
        "acceptedAt": allocation.get("acceptedAt"),
        "pickedUpAt": allocation.get("pickedUpAt"),
        "deliveredAt": allocation.get("deliveredAt"),
        "rejectionReason": allocation.get("rejectionReason"),
        "version": allocation.get("version", 1),
        "donation": {
            "donorName": donation.get("donorName"),
            "foodItems": donation.get("foodItems") or [],
            "addressText": donation.get("addressText"),
            "lat": donation.get("lat"),
            "lng": donation.get("lng"),
            "category": donation.get("category"),
            "containsNonVeg": donation.get("containsNonVeg", False),
        },
        "serverTime": isoformat(utcnow()),
    }
