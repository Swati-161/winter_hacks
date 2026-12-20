"""NGO directory and profile updates."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError, validation
from validation import boolean, integer, version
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
    if version(body, int(ngo.get("version") or 1)) != int(ngo.get("version") or 1):
        raise ApiError(409, "CONFLICT", "NGO profile was updated by someone else. Reload and retry.")

    for field in ("demandPlates", "capacityPlates"):
        if field in body:
            body = {**body, field: integer(body[field], field, minimum=0)}
    if "needLevel" in body:
        body = {**body, "needLevel": integer(body["needLevel"], "needLevel", minimum=1, maximum=3)}
    for field in ("acceptsNonVeg", "active"):
        if field in body:
            boolean(body[field], field)
    for field in ("storageCapabilities", "dietaryRestrictions"):
        if field in body:
            value = body[field]
            if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
                raise validation(f"{field} must be a list of strings", field, "must be a list")
    if "storageCapabilities" in body:
        unknown = [item for item in body["storageCapabilities"] if item not in config.STORAGE_CONDITIONS]
        if unknown:
            raise validation("storageCapabilities contains an unknown storage condition", "storageCapabilities", "invalid")
    if "phone" in body and body["phone"] is not None and not isinstance(body["phone"], str):
        raise validation("phone must be text", "phone", "must be text")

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
    if int(ngo["capacityPlates"]) < int(ngo.get("reservedPlates") or 0):
        raise validation("capacityPlates cannot be below reserved plates", "capacityPlates", "too small")

    ngo["version"] = int(ngo.get("version") or 1) + 1
    ngo["updatedAt"] = isoformat(utcnow())
    get_store().put_ngo(ngo)
    return self_ngo(ngo)
