"""Operational deadline calculation. This is not a food-safety certification."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

import config
from timeutil import isoformat, parse_iso, utcnow


def review_reasons(payload: dict[str, Any]) -> list[str]:
    reasons: list[str] = []
    category = payload.get("category")
    handling = payload.get("handlingHistory") or {}
    if category == "cooked":
        if not payload.get("cookedAt"):
            reasons.append("cookedAt missing")
        if not payload.get("storageCondition"):
            reasons.append("storageCondition missing")
        if handling.get("keptCovered") is None:
            reasons.append("handlingHistory.keptCovered missing")
        storage = payload.get("storageCondition")
        if storage == "frozen":
            reasons.append("frozen cooked food needs human review")
        if storage and storage not in config.COOKED_WINDOW_HOURS and storage != "frozen":
            reasons.append("storageCondition is not valid for cooked food")
    elif category == "packaged":
        if not payload.get("expiryDate"):
            reasons.append("expiryDate missing")
        if handling.get("packageIntact") is None:
            reasons.append("handlingHistory.packageIntact missing")
        elif handling.get("packageIntact") is False:
            reasons.append("package is not intact")
        storage = payload.get("storageCondition")
        if storage not in {"packaged_ambient", "packaged_refrigerated", "refrigerated"}:
            reasons.append("storageCondition is not valid for packaged food")
    else:
        reasons.append("category missing or invalid")
    return reasons


def compute_safe_until(payload: dict[str, Any]) -> str | None:
    if review_reasons(payload):
        return None
    if payload["category"] == "cooked":
        cooked_at = parse_iso(payload["cookedAt"])
        if cooked_at is None:
            return None
        hours = config.COOKED_WINDOW_HOURS.get(payload["storageCondition"])
        if hours is None:
            return None
        return isoformat(cooked_at + timedelta(hours=float(hours)))
    expiry = parse_iso(payload["expiryDate"])
    return isoformat(expiry) if expiry else None


def is_past_deadline(safe_until: str | None, now=None) -> bool:
    deadline = parse_iso(safe_until)
    if deadline is None:
        return False
    current = now or utcnow()
    return current >= deadline
