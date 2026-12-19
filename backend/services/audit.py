"""Paginated donation agent-event log."""

from __future__ import annotations

from typing import Any

from errors import ApiError
from services.donations import _visible
from services.lifecycle import apply_lazy_checks
from store import get_store


def list_agent_events(user: dict[str, Any], donation_id: str, query: dict[str, str]) -> dict[str, Any]:
    apply_lazy_checks(donation_id)
    donation = get_store().get_donation(donation_id)
    if donation is None or not _visible(user, donation):
        if user["role"] != "admin":
            raise ApiError(404, "NOT_FOUND", "Donation not found.")
        if donation is None:
            raise ApiError(404, "NOT_FOUND", "Donation not found.")
    items = get_store().list_agent_events(donation_id)
    items.sort(key=lambda item: item.get("timestamp") or "", reverse=True)
    limit = min(int(query.get("limit") or 20), 50)
    cursor = int(query.get("cursor") or 0)
    page = items[cursor : cursor + limit]
    next_cursor = str(cursor + limit) if cursor + limit < len(items) else None
    return {"items": page, "nextCursor": next_cursor}
