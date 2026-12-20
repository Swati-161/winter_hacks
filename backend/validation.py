"""Shared checks for request values, so invalid input returns 400 instead of 500."""

from __future__ import annotations

import math
from typing import Any

from errors import validation


def integer(value: Any, field: str, minimum: int | None = None, maximum: int | None = None) -> int:
    if isinstance(value, bool):
        raise validation(f"{field} must be an integer", field, "must be an integer")
    if isinstance(value, float):
        if not value.is_integer():
            raise validation(f"{field} must be an integer", field, "must be an integer")
        value = int(value)
    elif isinstance(value, str):
        text = value.strip()
        if not text.lstrip("+-").isdigit():
            raise validation(f"{field} must be an integer", field, "must be an integer")
        value = int(text)
    if not isinstance(value, int):
        raise validation(f"{field} must be an integer", field, "must be an integer")
    if minimum is not None and value < minimum:
        raise validation(f"{field} must be >= {minimum}", field, f"must be >= {minimum}")
    if maximum is not None and value > maximum:
        raise validation(f"{field} must be <= {maximum}", field, f"must be <= {maximum}")
    return value


def number(value: Any, field: str, minimum: float | None = None, maximum: float | None = None) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise validation(f"{field} must be a number", field, "must be a number")
    try:
        result = float(value)
    except (TypeError, ValueError) as exc:
        raise validation(f"{field} must be a number", field, "must be a number") from exc
    if not math.isfinite(result):
        raise validation(f"{field} must be a finite number", field, "must be finite")
    if minimum is not None and result < minimum:
        raise validation(f"{field} must be between {minimum} and {maximum}", field, "out of range")
    if maximum is not None and result > maximum:
        raise validation(f"{field} must be between {minimum} and {maximum}", field, "out of range")
    return result


def boolean(value: Any, field: str) -> bool:
    if not isinstance(value, bool):
        raise validation(f"{field} must be true or false", field, "must be a boolean")
    return value


def text(value: Any, field: str, required: bool = True) -> str:
    if value is None and not required:
        return ""
    if not isinstance(value, str):
        raise validation(f"{field} must be text", field, "must be text")
    value = value.strip()
    if required and not value:
        raise validation(f"{field} is required", field, "required")
    return value


def pagination(query: dict[str, str], default_limit: int = 20, max_limit: int = 50) -> tuple[int, int]:
    """Return (limit, cursor). limit is 1..max_limit and cursor is >= 0."""
    raw_limit = query.get("limit")
    limit = default_limit if raw_limit in (None, "") else integer(raw_limit, "limit", minimum=1)
    limit = min(limit, max_limit)
    raw_cursor = query.get("cursor")
    cursor = 0 if raw_cursor in (None, "") else integer(raw_cursor, "cursor", minimum=0)
    return limit, cursor


def version(body: dict[str, Any], current: int) -> int:
    if "version" not in body:
        raise validation("version is required", "version", "required")
    return integer(body["version"], "version", minimum=1)
