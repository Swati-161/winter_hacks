"""Deterministic greedy matching used as the Phase 1 allocator."""

from __future__ import annotations

from typing import Any

import config
from geo import haversine_km, travel_minutes
from ids import new_id
from services.events import append_agent_event, notify, user_for_ngo
from services.serialize import ngo_capacity
from services.travel import road_estimates
from services.volunteers import release_volunteer
from store import get_store
from timeutil import add_minutes, isoformat, minutes_between, parse_iso, utcnow


def refresh_donation_aggregates(donation_id: str) -> dict[str, Any] | None:
    store = get_store()
    donation = store.get_donation(donation_id)
    if donation is None:
        return None
    allocations = [item for item in store.list_allocations() if item["donationId"] == donation_id]
    active = [item for item in allocations if item["status"] in config.ACTIVE_ALLOCATION_STATUSES]
    expired_plates = sum(int(item["allocatedPlates"]) for item in allocations if item["status"] == "expired")
    open_allocation = any(item["status"] in {"matched", "accepted", "picked_up"} for item in allocations)
    donation["allocatedPlates"] = sum(int(item["allocatedPlates"]) for item in active)
    donation["deliveredPlates"] = sum(int(item.get("deliveredPlates") or 0) for item in allocations if item["status"] == "delivered")
    donation["peopleFed"] = sum(int(item.get("peopleFed") or 0) for item in allocations if item["status"] == "delivered")

    if donation.get("status") == "expired" and int(donation.get("deliveredPlates") or 0) == 0:
        allocations_now = [item for item in store.list_allocations() if item["donationId"] == donation_id]
        if not any(item["status"] == "picked_up" for item in allocations_now):
            store.put_donation(donation)
            return donation
    if donation.get("safetyReviewStatus") == "needs_review":
        donation["status"] = "needs_review"
        store.put_donation(donation)
        return donation

    remaining = int(donation["plates"]) - int(donation["allocatedPlates"])
    statuses = {item["status"] for item in active}
    if donation["deliveredPlates"] >= donation["plates"] and donation["plates"] > 0:
        donation["status"] = "delivered"
        donation["deliveredAt"] = donation.get("deliveredAt") or isoformat(utcnow())
    elif (
        donation["deliveredPlates"] > 0
        and not open_allocation
        and donation["deliveredPlates"] + expired_plates >= int(donation["plates"])
    ):
        donation["status"] = "delivered"
        donation["deliveredAt"] = donation.get("deliveredAt") or isoformat(utcnow())
    elif donation["deliveredPlates"] > 0 and remaining == 0 and statuses <= {"delivered"}:
        donation["status"] = "delivered"
    elif donation["deliveredPlates"] > 0:
        donation["status"] = "partially_delivered"
    elif "picked_up" in statuses:
        donation["status"] = "in_transit"
    elif "accepted" in statuses and remaining == 0:
        donation["status"] = "accepted"
    elif "accepted" in statuses:
        # Plates that no NGO has taken stay visible as partially matched until the operational deadline.
        donation["status"] = "partially_matched"
    elif remaining == 0 and active:
        donation["status"] = "matched"
    elif active and remaining > 0:
        donation["status"] = "partially_matched"
    elif donation.get("status") == "matching":
        donation["status"] = "unmatched"
    elif not active:
        donation["status"] = "unmatched" if donation.get("matchedAt") else donation.get("status") or "pending"

    store.put_donation(donation)
    return donation


def release_allocation(allocation: dict[str, Any], restore_tried: bool, delivered_plates: int = 0) -> None:
    """Free the NGO and volunteer reservations. Delivered plates also reduce the NGO's demand."""
    store = get_store()
    ngo = store.get_ngo(allocation["ngoId"])
    if ngo is None:
        return
    reserved = int(ngo.get("reservedPlates") or 0) - int(allocation["allocatedPlates"])
    ngo["reservedPlates"] = max(0, reserved)
    ngo["demandPlates"] = max(0, int(ngo.get("demandPlates") or 0) - delivered_plates)
    ngo["version"] = int(ngo.get("version") or 1) + 1
    store.put_ngo(ngo)
    release_volunteer(allocation)


def _eligible(
    donation: dict[str, Any],
    ngo: dict[str, Any],
    remaining: int,
    now,
    travel: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    if not ngo.get("active"):
        return None
    if ngo["ngoId"] in (donation.get("triedNgoIds") or []):
        return None
    available, unmet = ngo_capacity(ngo)
    if available <= 0 or unmet <= 0:
        return None
    if donation.get("containsNonVeg") and not ngo.get("acceptsNonVeg"):
        return None
    storage = donation.get("storageCondition")
    capabilities = ngo.get("storageCapabilities") or []
    packaged_ok = storage == "packaged_ambient" or (
        storage == "packaged_refrigerated" and "refrigerated" in capabilities
    )
    if capabilities and storage not in capabilities and not packaged_ok:
        return None

    straight_distance = haversine_km(donation["lat"], donation["lng"], ngo["lat"], ngo["lng"])
    if straight_distance > config.MAX_RADIUS_KM:
        return None
    if travel is None:
        distance = straight_distance
        eta = travel_minutes(distance)
    else:
        distance = float(travel["distanceKm"])
        eta = float(travel["etaMinutes"])
    deadline = parse_iso(donation.get("safeUntil"))
    if deadline is None:
        return None
    needed = config.PICKUP_LEAD_MINUTES + eta + config.UNLOAD_MINUTES + config.SAFETY_BUFFER_MINUTES
    if minutes_between(deadline, now) < needed:
        return None

    take_cap = min(available, unmet, remaining)
    fit = min(ngo["capacityPlates"], remaining) / max(ngo["capacityPlates"], remaining)
    score = (
        config.W_DIST * (1 - min(distance, config.MAX_RADIUS_KM) / config.MAX_RADIUS_KM)
        + config.W_NEED * (int(ngo["needLevel"]) / 3)
        + config.W_FIT * fit
    )
    fill_ratio = take_cap / max(remaining, 1)
    return {
        "ngo": ngo,
        "distanceKm": distance,
        "etaMinutes": round(eta),
        "travelSource": (travel or {}).get("source", "haversine_fallback"),
        "score": score,
        "takeCap": take_cap,
        "fillRatio": fill_ratio,
    }


def match_donation(donation_id: str) -> dict[str, Any] | None:
    store = get_store()
    donation = store.get_donation(donation_id)
    if donation is None:
        return None
    if donation.get("safetyReviewStatus") != "approved" or not donation.get("safeUntil"):
        donation["status"] = "needs_review"
        store.put_donation(donation)
        return donation

    now = utcnow()
    deadline = parse_iso(donation["safeUntil"])
    if deadline and now >= deadline:
        donation["status"] = "expired"
        store.put_donation(donation)
        return donation

    donation["status"] = "matching"
    store.put_donation(donation)
    append_agent_event(donation_id, "candidates", "Deterministic candidate filter and greedy allocation started.", tool_name="optimize_allocation")

    remaining = int(donation["plates"]) - int(donation.get("allocatedPlates") or 0)
    ngos = store.list_ngos()
    nearby = {
        ngo["ngoId"]: (float(ngo["lat"]), float(ngo["lng"]))
        for ngo in ngos
        if ngo.get("lat") is not None
        and ngo.get("lng") is not None
        and haversine_km(donation["lat"], donation["lng"], ngo["lat"], ngo["lng"]) <= config.MAX_RADIUS_KM
    }
    travel = road_estimates((float(donation["lat"]), float(donation["lng"])), nearby)
    road_count = sum(1 for item in travel.values() if item["source"] == "location_service")
    if nearby:
        append_agent_event(
            donation_id,
            "travel",
            (
                f"Road travel estimates from Amazon Location Service used for {road_count} of {len(nearby)} nearby NGOs."
                if road_count
                else "Straight-line travel estimates used because road travel estimates were unavailable."
            ),
            tool_name="estimate_travel",
        )

    candidates = []
    for ngo in ngos:
        item = _eligible(donation, ngo, remaining, now, travel.get(ngo["ngoId"]))
        if item:
            candidates.append(item)

    candidates.sort(key=lambda item: (item["fillRatio"] >= config.MIN_CAPACITY_FILL, item["score"]), reverse=True)

    greedy_plan = []
    planned_remaining = remaining
    for candidate in candidates:
        if planned_remaining <= 0:
            break
        ngo = store.get_ngo(candidate["ngo"]["ngoId"])
        if ngo is None:
            continue
        available, unmet = ngo_capacity(ngo)
        take = min(planned_remaining, available, unmet)
        if take <= 0:
            continue
        greedy_plan.append(
            {
                "candidate": candidate,
                "ngoId": ngo["ngoId"],
                "plates": take,
                "reason": (
                    f"{take} plates, {candidate['distanceKm']:.1f} km, ETA {candidate['etaMinutes']} min, "
                    f"NGO needLevel {ngo['needLevel']}."
                ),
            }
        )
        planned_remaining -= take

    from ai.agent import choose_plan

    plan, match_source = choose_plan(donation, candidates, greedy_plan, remaining)

    created = []
    for step in plan:
        if remaining <= 0:
            break
        candidate = step["candidate"]
        ngo = store.get_ngo(step["ngoId"])
        if ngo is None:
            continue
        available, unmet = ngo_capacity(ngo)
        take = min(int(step["plates"]), remaining, available, unmet)
        if take <= 0:
            continue
        allocation_id = new_id("alc")
        reason = step["reason"]
        if take != int(step["plates"]):
            reason = (
                f"{take} plates, {candidate['distanceKm']:.1f} km, ETA {candidate['etaMinutes']} min, "
                f"NGO needLevel {ngo['needLevel']}."
            )
        allocation = {
            "allocationId": allocation_id,
            "donationId": donation_id,
            "ngoId": ngo["ngoId"],
            "volunteerId": None,
            "allocatedPlates": take,
            "deliveredPlates": 0,
            "peopleFed": 0,
            "status": "matched",
            "matchReason": reason,
            "routeEtaMinutes": candidate["etaMinutes"],
            "safeUntil": donation["safeUntil"],
            "matchedAt": isoformat(now),
            "responseDeadline": isoformat(add_minutes(now, config.RESPONSE_TIMEOUT_MINUTES)),
            "acceptedAt": None,
            "pickedUpAt": None,
            "deliveredAt": None,
            "rejectionReason": None,
            "createdAt": isoformat(now),
            "version": 1,
        }
        ngo["reservedPlates"] = int(ngo.get("reservedPlates") or 0) + take
        ngo["version"] = int(ngo.get("version") or 1) + 1
        store.put_ngo(ngo)
        store.put_allocation(allocation)
        created.append(allocation)
        remaining -= take

        log = list(donation.get("agentLog") or [])
        log.append(
            {
                "at": isoformat(now),
                "action": "assign",
                "ngoId": ngo["ngoId"],
                "reason": reason,
            }
        )
        donation["agentLog"] = log[-config.AGENT_LOG_LIMIT :]
        append_agent_event(
            donation_id,
            "assign",
            reason,
            tool_name="assign_ngo",
            allocation_id=allocation_id,
            ngo_id=ngo["ngoId"],
        )
        ngo_user = user_for_ngo(ngo["ngoId"])
        notify(
            ngo_user["userId"] if ngo_user else None,
            "allocation_offered",
            f"{take} plates offered from {donation.get('donorName')}.",
            allocation_id,
            donation_id,
        )

    if created and not donation.get("matchedAt"):
        donation["matchedAt"] = isoformat(now)
    if created:
        if len(created) == 1:
            donation["matchReason"] = created[0]["matchReason"]
        elif match_source == "agent":
            donation["matchReason"] = " ".join(
                f"{item['ngoId']}: {item['matchReason']}" for item in created
            )
        else:
            donation["matchReason"] = f"Split across {len(created)} NGOs by capacity and travel time."
        donation["matchSource"] = match_source
    store.put_donation(donation)
    return refresh_donation_aggregates(donation_id)
