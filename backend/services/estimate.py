"""Surplus estimator helper."""

from __future__ import annotations

from typing import Any

import config
from errors import validation


def estimate_surplus(body: dict[str, Any]) -> dict[str, Any]:
    if "guestsAttended" not in body:
        raise validation("guestsAttended is required", "guestsAttended", "required")
    try:
        guests_attended = float(body["guestsAttended"])
    except (TypeError, ValueError) as exc:
        raise validation("guestsAttended must be a number", "guestsAttended", "must be a number") from exc
    if guests_attended < 0:
        raise validation("guestsAttended must be >= 0", "guestsAttended", "must be >= 0")

    event_type = body.get("eventType")
    if event_type not in config.LEFTOVER_RATE:
        raise validation("eventType is invalid", "eventType", "unknown event type")

    used_proxy = False
    if body.get("guestsCateredFor") is not None:
        guests_catered = float(body["guestsCateredFor"])
    elif body.get("guestsInvited") is not None:
        guests_catered = float(body["guestsInvited"])
        used_proxy = True
    else:
        guests_catered = guests_attended

    leftover_rate = float(config.LEFTOVER_RATE[event_type])
    raw = (
        guests_attended * config.PLATES_PER_GUEST * leftover_rate
        + max(0.0, guests_catered - guests_attended) * config.PLATES_PER_GUEST * config.NO_SHOW_WASTE_RATE
    )
    estimated = int(round(raw))
    capped = False
    total_prepared = body.get("totalPlatesPrepared")
    if total_prepared is not None:
        prepared = int(total_prepared)
        if estimated > prepared:
            estimated = prepared
            capped = True

    attendance_mode = body.get("attendanceMode") or "actual"
    if attendance_mode not in {"expected", "actual"}:
        raise validation("attendanceMode must be expected or actual", "attendanceMode", "invalid")

    return {
        "estimatedPlates": estimated,
        "capped": capped,
        "usedGuestsInvitedProxy": used_proxy,
        "attendanceMode": attendance_mode,
        "formula": "round(guestsAttended * PLATES_PER_GUEST * LEFTOVER_RATE[eventType] + max(0, guestsCateredFor - guestsAttended) * PLATES_PER_GUEST * NO_SHOW_WASTE_RATE)",
        "explanation": "Heuristic only. Confirm untouched surplus before donating. Plate waste is not donatable.",
        "inputsUsed": {
            "guestsAttended": guests_attended,
            "guestsCateredFor": guests_catered,
            "eventType": event_type,
            "platesPerGuest": config.PLATES_PER_GUEST,
            "leftoverRate": leftover_rate,
            "noShowWasteRate": config.NO_SHOW_WASTE_RATE,
            "totalPlatesPrepared": total_prepared,
        },
    }
