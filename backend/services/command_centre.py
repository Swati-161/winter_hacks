"""Admin overview of donations, NGOs, volunteers, allocations, and deadline alerts."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError
from services.lifecycle import apply_lazy_checks
from services.serialize import ngo_capacity
from store import get_store
from timeutil import isoformat, minutes_between, parse_iso, utcnow

FINISHED_DONATION_STATUSES = {"delivered", "expired", "needs_review"}


def get_command_centre(user: dict[str, Any]) -> dict[str, Any]:
    if user["role"] != "admin":
        raise ApiError(403, "FORBIDDEN", "Only admins can view the command centre.")

    apply_lazy_checks()
    store = get_store()
    now = utcnow()

    donations = []
    alerts = []
    for donation in store.list_donations():
        donations.append(
            {
                "donationId": donation["donationId"],
                "lat": donation["lat"],
                "lng": donation["lng"],
                "status": donation.get("status"),
                "plates": donation["plates"],
                "safeUntil": donation.get("safeUntil"),
            }
        )
        if donation.get("status") in FINISHED_DONATION_STATUSES:
            continue
        deadline = parse_iso(donation.get("safeUntil"))
        if deadline is None:
            continue
        remaining = minutes_between(deadline, now)
        if 0 <= remaining <= config.WARNING_MINUTES:
            alerts.append(
                {
                    "kind": "deadline",
                    "donationId": donation["donationId"],
                    "message": f"{int(remaining)} minutes remaining",
                }
            )
        elif remaining < 0 and int(donation.get("deliveredPlates") or 0) < int(donation["plates"]):
            if any(
                item["donationId"] == donation["donationId"] and item["status"] == "picked_up"
                for item in store.list_allocations()
            ):
                alerts.append(
                    {
                        "kind": "deadline",
                        "donationId": donation["donationId"],
                        "message": "The operational deadline passed. Food already picked up can still be delivered.",
                    }
                )

    ngos = []
    for ngo in store.list_ngos():
        available, _unmet = ngo_capacity(ngo)
        ngos.append(
            {
                "ngoId": ngo["ngoId"],
                "ngoName": ngo.get("name") or ngo["ngoId"],
                "lat": ngo["lat"],
                "lng": ngo["lng"],
                "needLevel": ngo["needLevel"],
                "availableCapacityPlates": available,
            }
        )

    volunteers = [
        {
            "volunteerId": volunteer["volunteerId"],
            "volunteerName": volunteer.get("name") or volunteer["volunteerId"],
            "lat": volunteer["lat"],
            "lng": volunteer["lng"],
            "available": bool(volunteer.get("available", True)),
        }
        for volunteer in store.list_volunteers()
    ]

    allocations = [
        {
            "allocationId": allocation["allocationId"],
            "donationId": allocation["donationId"],
            "ngoId": allocation["ngoId"],
            "volunteerId": allocation.get("volunteerId"),
            "allocatedPlates": allocation["allocatedPlates"],
            "status": allocation["status"],
        }
        for allocation in store.list_allocations()
    ]

    donations.sort(key=lambda item: item["donationId"])
    ngos.sort(key=lambda item: item["ngoId"])
    volunteers.sort(key=lambda item: item["volunteerId"])
    allocations.sort(key=lambda item: item["allocationId"])
    alerts.sort(key=lambda item: item["donationId"])

    return {
        "serverTime": isoformat(now),
        "donations": donations,
        "ngos": ngos,
        "volunteers": volunteers,
        "allocations": allocations,
        "alerts": alerts,
    }
