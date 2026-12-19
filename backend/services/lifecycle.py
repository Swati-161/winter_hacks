"""Lazy timeout and expiry checks used on reads."""

from __future__ import annotations

from typing import Any

import config
from services.matching import match_donation, refresh_donation_aggregates, release_allocation
from store import get_store
from timeutil import isoformat, parse_iso, utcnow


def apply_lazy_checks(donation_id: str | None = None) -> None:
    store = get_store()
    donations = [store.get_donation(donation_id)] if donation_id else store.list_donations()
    now = utcnow()
    for donation in donations:
        if not donation:
            continue
        _expire_or_timeout(donation, now)


def _expire_or_timeout(donation: dict[str, Any], now) -> None:
    store = get_store()
    deadline = parse_iso(donation.get("safeUntil"))
    allocations = [item for item in store.list_allocations() if item["donationId"] == donation["donationId"]]
    changed = False

    if deadline and now >= deadline and donation.get("status") not in {"delivered", "expired", "needs_review"}:
        for allocation in allocations:
            if allocation["status"] in config.OPEN_ALLOCATION_STATUSES:
                allocation["status"] = "expired"
                allocation["version"] = int(allocation.get("version") or 1) + 1
                store.put_allocation(allocation)
                release_allocation(allocation, restore_tried=False)
                changed = True
        donation = store.get_donation(donation["donationId"]) or donation
        if donation.get("status") != "delivered":
            donation["status"] = "expired"
            donation["version"] = int(donation.get("version") or 1) + 1
            store.put_donation(donation)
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
            changed = True

    if changed:
        refresh_donation_aggregates(donation["donationId"])
        latest = store.get_donation(donation["donationId"])
        if latest and latest.get("status") not in {"expired", "needs_review", "delivered"}:
            remaining = int(latest["plates"]) - int(latest.get("allocatedPlates") or 0)
            if remaining > 0:
                match_donation(latest["donationId"])
