"""NGO directory and profile updates."""

from __future__ import annotations

from typing import Any

from errors import ApiError, validation
from services.serialize import public_ngo, self_ngo
from store import get_store
from timeutil import isoformat, utcnow


def list_ngos(user: dict[str, Any], query: dict[str, str]) -> dict[str, Any]:
    include_inactive = user["role"] == "admin" and query.get("active") == "false"
    items = []
    for ngo in get_store().list_ngos():
        if not include_inactive and not ngo.get("active", True):
            continue
        items.append(public_ngo(ngo))
    items.sort(key=lambda item: item["name"])
    return {"items": items, "nextCursor": None}


def get_ngo(user: dict[str, Any], ngo_id: str) -> dict[str, Any]:
    ngo = get_store().get_ngo(ngo_id)
    if ngo is None:
        raise ApiError(404, "NOT_FOUND", "NGO not found.")
    if user["role"] == "admin" or (user["role"] == "ngo" and user.get("ngoId") == ngo_id):
        return self_ngo(ngo)
    return public_ngo(ngo)


def patch_ngo(user: dict[str, Any], ngo_id: str, body: dict[str, Any]) -> dict[str, Any]:
    if user["role"] not in {"ngo", "admin"}:
        raise ApiError(403, "FORBIDDEN", "Only the NGO or an admin can update this profile.")
    if user["role"] == "ngo" and user.get("ngoId") != ngo_id:
        raise ApiError(403, "FORBIDDEN", "You can only update your own NGO profile.")
    ngo = get_store().get_ngo(ngo_id)
    if ngo is None:
        raise ApiError(404, "NOT_FOUND", "NGO not found.")
    if "version" not in body:
        raise validation("version is required", "version", "required")
    if int(body["version"]) != int(ngo.get("version") or 1):
        raise ApiError(409, "CONFLICT", "NGO profile was updated by someone else. Reload and retry.")

    updatable = [
        "demandPlates",
        "capacityPlates",
        "needLevel",
        "acceptsNonVeg",
        "storageCapabilities",
        "dietaryRestrictions",
        "active",
        "phone",
    ]
    changed = False
    for field in updatable:
        if field in body:
            ngo[field] = body[field]
            changed = True
    if not changed:
        raise validation("at least one field is required", None, "empty patch")
    if int(ngo["needLevel"]) not in {1, 2, 3}:
        raise validation("needLevel must be 1, 2, or 3", "needLevel", "invalid")
    if int(ngo["capacityPlates"]) < int(ngo.get("reservedPlates") or 0):
        raise validation("capacityPlates cannot be below reserved plates", "capacityPlates", "too small")

    ngo["version"] = int(ngo.get("version") or 1) + 1
    ngo["updatedAt"] = isoformat(utcnow())
    get_store().put_ngo(ngo)
    return self_ngo(ngo)
