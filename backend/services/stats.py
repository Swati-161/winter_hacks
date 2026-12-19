"""Aggregate impact metrics. Mass and CO2e are estimates."""

from __future__ import annotations

from typing import Any

import config
from services.lifecycle import apply_lazy_checks
from store import get_store
from timeutil import isoformat, minutes_between, parse_iso, utcnow


def get_stats() -> dict[str, Any]:
    apply_lazy_checks()
    store = get_store()
    donations = store.list_donations()
    allocations = store.list_allocations()
    delivered_allocations = [item for item in allocations if item["status"] == "delivered"]
    completed = [item for item in donations if item.get("status") == "delivered"]
    plates = sum(int(item.get("deliveredPlates") or 0) for item in delivered_allocations)
    people = sum(int(item.get("peopleFed") or 0) for item in delivered_allocations)
    mass = round(plates * config.KG_PER_PLATE, 2)
    co2e = round(mass * config.CO2E_PER_KG_FOOD, 2)

    durations = []
    for donation in donations:
        created = parse_iso(donation.get("createdAt"))
        matched = parse_iso(donation.get("matchedAt"))
        if created and matched:
            durations.append(minutes_between(matched, created))
    avg_match = round(sum(durations) / len(durations), 1) if durations else 0

    recent = sorted(delivered_allocations, key=lambda item: item.get("deliveredAt") or "", reverse=True)[:10]
    recent_deliveries = []
    for allocation in recent:
        donation = store.get_donation(allocation["donationId"]) or {}
        ngo = store.get_ngo(allocation["ngoId"]) or {}
        recent_deliveries.append(
            {
                "allocationId": allocation["allocationId"],
                "donationId": allocation["donationId"],
                "donorName": donation.get("donorName"),
                "ngoName": ngo.get("name"),
                "deliveredPlates": allocation.get("deliveredPlates") or 0,
                "peopleFed": allocation.get("peopleFed") or 0,
                "deliveredAt": allocation.get("deliveredAt"),
                "addressText": donation.get("addressText"),
            }
        )

    return {
        "donationsCompleted": len(completed),
        "platesRescued": plates,
        "peopleFed": people,
        "foodMassKg": mass,
        "co2eKg": co2e,
        "avgMatchMinutes": avg_match,
        "estimatesAreApproximate": True,
        "massFormula": "plates * KG_PER_PLATE",
        "co2eFormula": "kg * CO2E_PER_KG_FOOD",
        "syntheticData": True,
        "recentDeliveries": recent_deliveries,
        "serverTime": isoformat(utcnow()),
    }
