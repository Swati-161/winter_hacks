"""Bedrock text parser for donor quick post, with a deterministic fallback."""

from __future__ import annotations

import json
import re
from typing import Any

import config
from ai.agent import bedrock_client, call_with_timeout
from errors import ApiError, validation
from timeutil import isoformat, parse_iso, utcnow

FALLBACK_MESSAGE = "Couldn't read that automatically. Please fill in the details."
WARNING = "Images and text cannot certify food safety."
CONFIDENCE_VALUES = {"high", "medium", "low", "missing"}
MAX_TEXT_LENGTH = 4000

EXTRACTED_FIELDS = [
    "donorName",
    "eventType",
    "foodItems",
    "plates",
    "category",
    "cookedAt",
    "expiryDate",
    "storageCondition",
    "handlingHistory",
    "addressText",
    "lat",
    "lng",
]

STORAGE_WORDS = {
    "hot_held": ("hot held", "hot-held", "hot holding", "kept hot"),
    "room_temp": ("room temperature", "room temp"),
    "refrigerated": ("refrigerat", "fridge", "chilled"),
    "frozen": ("frozen", "freezer"),
    "packaged_ambient": ("packaged ambient", "ambient"),
    "packaged_refrigerated": ("packaged refrigerated",),
}

SYSTEM_PROMPT = """Extract donation details from the donor's text and return one JSON object only.
Use this exact schema:
{
  "extracted": {
    "donorName": string or null,
    "eventType": "wedding" | "corporate" | "festival" | "restaurant" | "other" | null,
    "foodItems": [{"name": string, "isVeg": boolean}],
    "plates": integer or null,
    "category": "cooked" | "packaged" | null,
    "cookedAt": ISO 8601 timestamp with timezone or null,
    "expiryDate": ISO 8601 timestamp with timezone or null,
    "storageCondition": "hot_held" | "room_temp" | "refrigerated" | "frozen" | "packaged_ambient" | "packaged_refrigerated" | null,
    "handlingHistory": null,
    "addressText": string or null,
    "lat": null,
    "lng": null
  },
  "fieldConfidence": {
    "donorName": "high" | "medium" | "low" | "missing",
    "eventType": "high" | "medium" | "low" | "missing",
    "foodItems": "high" | "medium" | "low" | "missing",
    "plates": "high" | "medium" | "low" | "missing",
    "category": "high" | "medium" | "low" | "missing",
    "cookedAt": "high" | "medium" | "low" | "missing",
    "expiryDate": "high" | "medium" | "low" | "missing",
    "storageCondition": "high" | "medium" | "low" | "missing",
    "handlingHistory": "missing",
    "addressText": "high" | "medium" | "low" | "missing",
    "lat": "missing",
    "lng": "missing"
  }
}
Rules:
- Copy only details stated in the text. Use null for anything that is not stated.
- Never invent latitude or longitude. lat and lng are always null.
- Never invent storage, handling, or confirmation details. handlingHistory is always null.
- Approximate quantities have low confidence.
- Timestamps must include a timezone. Use the current time given in the request only to interpret a time stated in the text, and mark that timestamp low confidence.
- Do not certify food safety.
- Return JSON without markdown."""


def fallback_response() -> dict[str, Any]:
    return {
        "source": "fallback",
        "extracted": {},
        "fieldConfidence": {},
        "unconfirmedFields": [],
        "warnings": [],
        "fallbackMessage": FALLBACK_MESSAGE,
    }


def _text(value: Any, limit: int = 200) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    return cleaned[:limit] if cleaned else None


def _timestamp(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = parse_iso(value)
    return isoformat(parsed) if parsed else None


def _storage_stated(text: str, storage: str) -> bool:
    lowered = text.lower()
    if storage == "packaged_refrigerated":
        return "packaged" in lowered and any(word in lowered for word in ("refrigerat", "fridge", "chilled"))
    words = STORAGE_WORDS.get(storage, ())
    return any(word in lowered for word in words)


def _food_items(value: Any) -> list[dict[str, Any]] | None:
    if not isinstance(value, list):
        return None
    items = []
    for item in value:
        if not isinstance(item, dict):
            continue
        name = _text(item.get("name"), 120)
        if name is None or not isinstance(item.get("isVeg"), bool):
            continue
        items.append({"name": name, "isVeg": item["isVeg"]})
    return items or None


def _json_object(text: str) -> dict[str, Any] | None:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        parsed = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


def normalize_extraction(payload: dict[str, Any], source_text: str) -> dict[str, Any]:
    raw = payload.get("extracted")
    if not isinstance(raw, dict):
        raw = payload
    confidence_raw = payload.get("fieldConfidence")
    if not isinstance(confidence_raw, dict):
        confidence_raw = {}

    plates = raw.get("plates")
    if isinstance(plates, float) and plates.is_integer():
        plates = int(plates)
    if isinstance(plates, str) and plates.strip().isdigit():
        plates = int(plates.strip())
    if isinstance(plates, bool) or not isinstance(plates, int) or plates < 1:
        plates = None

    category = raw.get("category") if raw.get("category") in config.FOOD_CATEGORIES else None
    storage = raw.get("storageCondition") if raw.get("storageCondition") in config.STORAGE_CONDITIONS else None
    if storage and not _storage_stated(source_text, storage):
        storage = None
    if storage and category == "cooked" and storage not in {"hot_held", "room_temp", "refrigerated", "frozen"}:
        storage = None
    if storage and category == "packaged" and storage not in {"packaged_ambient", "packaged_refrigerated"}:
        if storage == "refrigerated" and _storage_stated(source_text, "packaged_refrigerated"):
            storage = "packaged_refrigerated"
        else:
            storage = None

    extracted = {
        "donorName": _text(raw.get("donorName")),
        "eventType": raw.get("eventType") if raw.get("eventType") in config.EVENT_TYPES else None,
        "foodItems": _food_items(raw.get("foodItems")),
        "plates": plates,
        "category": category,
        "cookedAt": _timestamp(raw.get("cookedAt")),
        "expiryDate": _timestamp(raw.get("expiryDate")),
        "storageCondition": storage,
        "handlingHistory": None,
        "addressText": _text(raw.get("addressText"), 300),
        "lat": None,
        "lng": None,
    }

    confidence: dict[str, str] = {}
    unconfirmed: list[str] = []
    for field in EXTRACTED_FIELDS:
        value = extracted[field]
        missing = value is None or value == []
        level = confidence_raw.get(field)
        if level not in CONFIDENCE_VALUES:
            level = "medium" if not missing else "missing"
        if missing or field in {"lat", "lng", "handlingHistory"}:
            level = "missing"
        if field in {"cookedAt", "expiryDate"} and not missing and level == "high":
            level = "low"
        confidence[field] = level
        if level != "high" or field in {"lat", "lng", "handlingHistory"}:
            unconfirmed.append(field)

    return {
        "source": "bedrock",
        "extracted": extracted,
        "fieldConfidence": confidence,
        "unconfirmedFields": unconfirmed,
        "warnings": [WARNING],
        "fallbackMessage": None,
    }


def _ask_bedrock(text: str, client: Any) -> dict[str, Any]:
    response = client.converse(
        modelId=config.BEDROCK_MODEL_ID,
        system=[{"text": SYSTEM_PROMPT}],
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "text": (
                            f"Current time: {isoformat(utcnow())}.\n"
                            f"Donor text:\n{text}"
                        )
                    }
                ],
            }
        ],
        inferenceConfig={"maxTokens": 800, "temperature": 0},
    )
    blocks = response["output"]["message"].get("content", [])
    combined = "\n".join(block["text"] for block in blocks if isinstance(block, dict) and isinstance(block.get("text"), str))
    parsed = _json_object(combined)
    if parsed is None:
        raise ValueError("Bedrock did not return a JSON object.")
    return parsed


def parse_donation(user: dict[str, Any], body: dict[str, Any], client: Any | None = None) -> dict[str, Any]:
    if user["role"] != "donor":
        raise ApiError(403, "FORBIDDEN", "Only donors can parse donation text.")
    text = body.get("text")
    image_key = body.get("imageKey")
    if text is not None and not isinstance(text, str):
        raise validation("text must be a string", "text", "must be a string")
    if image_key is not None and not isinstance(image_key, str):
        raise validation("imageKey must be a string", "imageKey", "must be a string")
    has_text = isinstance(text, str) and bool(text.strip())
    has_image = isinstance(image_key, str) and bool(image_key.strip())
    if not has_text and not has_image:
        raise validation("text or imageKey is required", "text", "required")
    if not has_text or not config.BEDROCK_MODEL_ID:
        return fallback_response()
    if len(text) > MAX_TEXT_LENGTH:
        raise validation(f"text must be at most {MAX_TEXT_LENGTH} characters", "text", "too long")

    source_text = text.strip()
    try:
        payload = call_with_timeout(
            lambda: _ask_bedrock(source_text, client or bedrock_client()),
            float(config.BEDROCK_TIMEOUT_SECONDS),
        )
        return normalize_extraction(payload, source_text)
    except Exception:
        return fallback_response()
