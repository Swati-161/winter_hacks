"""Notification inbox."""

from __future__ import annotations

from typing import Any

from errors import ApiError
from store import get_store
from timeutil import isoformat, utcnow


def list_notifications(user: dict[str, Any], query: dict[str, str]) -> dict[str, Any]:
    items = get_store().list_notifications(user["userId"])
    items.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
    unread = sum(1 for item in items if not item.get("readAt"))
    limit = min(int(query.get("limit") or 20), 50)
    cursor = int(query.get("cursor") or 0)
    page = items[cursor : cursor + limit]
    payload = []
    for item in page:
        payload.append(
            {
                "notificationId": item["notificationId"],
                "type": item["type"],
                "allocationId": item.get("allocationId"),
                "donationId": item.get("donationId"),
                "message": item["message"],
                "createdAt": item["createdAt"],
                "readAt": item.get("readAt"),
            }
        )
    next_cursor = str(cursor + limit) if cursor + limit < len(items) else None
    return {"items": payload, "unreadCount": unread, "nextCursor": next_cursor, "serverTime": isoformat(utcnow())}


def mark_read(user: dict[str, Any], notification_id: str, body: dict[str, Any]) -> dict[str, Any]:
    store = get_store()
    item = store.get_notification(user["userId"], notification_id)
    if item is None:
        raise ApiError(404, "NOT_FOUND", "Notification not found.")
    if body.get("read") is True and not item.get("readAt"):
        item["readAt"] = isoformat(utcnow())
        store.put_notification(item)
    return {
        "notificationId": item["notificationId"],
        "type": item["type"],
        "allocationId": item.get("allocationId"),
        "donationId": item.get("donationId"),
        "message": item["message"],
        "createdAt": item["createdAt"],
        "readAt": item.get("readAt"),
    }
