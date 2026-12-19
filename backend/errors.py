"""HTTP API errors matching the frontend contract."""

from __future__ import annotations

from typing import Any


class ApiError(Exception):
    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details = details or []

    def to_dict(self) -> dict[str, Any]:
        payload: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.details:
            payload["details"] = self.details
        return payload


def validation(message: str, field: str | None = None, issue: str | None = None) -> ApiError:
    details = [{"field": field, "issue": issue or message}] if field else None
    return ApiError(400, "VALIDATION_ERROR", message, details)
