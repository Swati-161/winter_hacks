"""In-app notifications and agent-event audit records."""

from __future__ import annotations

from typing import Any

from ids import new_id
from store import get_store
from timeutil import isoformat, utcnow


def user_for_ngo(ngo_id: str) -> dict[str, Any] | None:
    for user in get_store().list_users():
        if user.get("role") == "ngo" and user.get("ngoId") == ngo_id:
            return user
    return None


def user_for_volunteer(volunteer_id: str | None) -> dict[str, Any] | None:
    if not volunteer_id:
        return None
    for user in get_store().list_users():
        if user.get("role") == "volunteer" and user.get("volunteerId") == volunteer_id:
            return user
    return None


def notify(
    user_id: str | None,
    ntype: str,
    message: str,
    allocation_id: str | None = None,
    donation_id: str | None = None,
) -> None:
    if not user_id:
        return
    item = {
        "notificationId": new_id("ntf"),
        "userId": user_id,
        "type": ntype,
        "allocationId": allocation_id,
        "donationId": donation_id,
        "message": message,
        "createdAt": isoformat(utcnow()),
        "readAt": None,
    }
    get_store().put_notification(item)


def append_agent_event(
    donation_id: str,
    action: str,
    reason: str,
    *,
    tool_name: str,
    allocation_id: str | None = None,
    ngo_id: str | None = None,
    outcome: str = "committed",
    correlation_id: str | None = None,
) -> dict[str, Any]:
    event = {
        "eventId": new_id("evt"),
        "donationId": donation_id,
        "action": action,
        "timestamp": isoformat(utcnow()),
        "toolName": tool_name,
        "allocationId": allocation_id,
        "ngoId": ngo_id,
        "reason": reason,
        "outcome": outcome,
        "correlationId": correlation_id or new_id("corr"),
    }
    get_store().put_agent_event(event)
    return event
