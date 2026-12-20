"""Lazy timeout and expiry checks used on reads."""

from __future__ import annotations

from typing import Any

import config
from services.events import append_agent_event, notify
from services.matching import match_donation, refresh_donation_aggregates, release_allocation
from store import get_store
from timeutil import isoformat, parse_iso, utcnow


def apply_lazy_checks(donation_id: str | None = None) -> None:
    store = get_store()
    donations = [store.get_donation(donation_id)] if donation_id else store.list_donations()
    allocations = store.list_allocations()
    by_donation: dict[str, list[dict[str, Any]]] = {}
    for allocation in allocations:
        by_donation.setdefault(allocation["donationId"], []).append(allocation)
    now = utcnow()
    for donation in donations:
        if not donation:
            continue
        related = by_donation.get(donation["donationId"], [])
        status = donation.get("status")
        if status in {"delivered", "needs_review"}:
            continue
        if status == "expired" and int(donation.get("deliveredPlates") or 0) == 0 and not any(
            item["status"] == "picked_up" for item in related
        ):
            continue
        _expire_or_timeout(donation, now, related)


def _expire_or_timeout(donation: dict[str, Any], now, allocations: list[dict[str, Any]]) -> None:
    store = get_store()
    deadline = parse_iso(donation.get("safeUntil"))
    changed = False

    if deadline and now >= deadline and donation.get("status") not in {"delivered", "expired", "needs_review"}:
        for allocation in allocations:
            if allocation["status"] in {"matched", "accepted"}:
                allocation["status"] = "expired"
                allocation["taskStatus"] = "cancelled"
                allocation["version"] = int(allocation.get("version") or 1) + 1
                store.put_allocation(allocation)
                release_allocation(allocation, restore_tried=False)
                changed = True
        refresh_donation_aggregates(donation["donationId"])
        donation = store.get_donation(donation["donationId"]) or donation
        delivered = int(donation.get("deliveredPlates") or 0)
        still_moving = any(
            item["status"] == "picked_up"
            for item in store.list_allocations()
            if item["donationId"] == donation["donationId"]
        )
        expired_plates = sum(
            int(item["allocatedPlates"])
            for item in store.list_allocations()
            if item["donationId"] == donation["donationId"] and item["status"] == "expired"
        )
        if delivered > 0 and not still_moving and delivered + expired_plates >= int(donation["plates"]):
            donation["status"] = "delivered"
            donation["deliveredAt"] = donation.get("deliveredAt") or isoformat(now)
            store.put_donation(donation)
            return
        if delivered > 0 or still_moving:
            if changed:
                notify(
                    donation.get("donorId"),
                    "donation_expired",
                    "The operational deadline passed. Food already picked up can still be delivered.",
                    None,
                    donation["donationId"],
                )
            return
        donation["status"] = "expired"
        donation["version"] = int(donation.get("version") or 1) + 1
        store.put_donation(donation)
        notify(donation.get("donorId"), "donation_expired", "The operational deadline passed for this donation.", None, donation["donationId"])
        append_agent_event(donation["donationId"], "expire", "Donation reached the operational deadline.", tool_name="validate_donation", outcome="expired")
        return

    for allocation in allocations:
        if allocation["status"] != "matched":
            continue
        response_deadline = parse_iso(allocation.get("responseDeadline"))
        if response_deadline and now >= response_deadline:
            allocation["status"] = "timed_out"
            allocation["version"] = int(allocation.get("version") or 1) + 1
            store.put_allocation(allocation)
            release_allocation(allocation, restore_tried=True)
            donation = store.get_donation(donation["donationId"]) or donation
            tried = list(donation.get("triedNgoIds") or [])
            if allocation["ngoId"] not in tried:
                tried.append(allocation["ngoId"])
            donation["triedNgoIds"] = tried
            log = list(donation.get("agentLog") or [])
            log.append(
                {
                    "at": isoformat(now),
                    "action": "timeout",
                    "ngoId": allocation["ngoId"],
                    "reason": "NGO did not respond before the response deadline.",
                }
            )
            donation["agentLog"] = log[-config.AGENT_LOG_LIMIT :]
            store.put_donation(donation)
            append_agent_event(
                donation["donationId"],
                "timeout",
                "NGO did not respond before the response deadline.",
                tool_name="reallocate_donation",
                allocation_id=allocation["allocationId"],
                ngo_id=allocation["ngoId"],
                outcome="timed_out",
            )
            notify(
                donation.get("donorId"),
                "allocation_timed_out",
                "An NGO did not respond in time. Replanning that quantity.",
                allocation["allocationId"],
                donation["donationId"],
            )
            changed = True

    if changed:
        refresh_donation_aggregates(donation["donationId"])
        latest = store.get_donation(donation["donationId"])
        if latest and latest.get("status") not in {"expired", "needs_review", "delivered"}:
            remaining = int(latest["plates"]) - int(latest.get("allocatedPlates") or 0)
            if remaining > 0:
                match_donation(latest["donationId"])
