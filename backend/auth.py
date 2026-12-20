"""Demo-mode identity. Cognito verification is a later phase."""

from __future__ import annotations

from typing import Any

import config
from errors import ApiError
from store import get_store


def _header(headers: dict[str, str], name: str) -> str | None:
    target = name.lower()
    for key, value in headers.items():
        if key.lower() == target:
            return value
    return None


def authenticate(headers: dict[str, str], required: bool = True) -> dict[str, Any] | None:
    if not required:
        return None

    demo_flag = (_header(headers, "X-FeastForward-Demo") or "").lower()
    if config.DEMO_MODE and demo_flag in {"1", "true", "yes"}:
        role = _header(headers, "X-FeastForward-Role")
        user_id = _header(headers, "X-FeastForward-User-Id")
        ngo_id = _header(headers, "X-FeastForward-Ngo-Id")
        if not role or not user_id:
            raise ApiError(401, "UNAUTHORIZED", "Demo role and user id headers are required.")
        if role not in config.ROLES:
            raise ApiError(401, "UNAUTHORIZED", "Unknown demo role.")
        user = get_store().get_user(user_id)
        if user is None or not user.get("active"):
            raise ApiError(401, "UNAUTHORIZED", "Unknown demo persona.")
        if user["role"] != role:
            raise ApiError(403, "FORBIDDEN", "Demo role does not match the seeded persona.")
        if role == "ngo":
            if not ngo_id or ngo_id != user.get("ngoId"):
                raise ApiError(403, "FORBIDDEN", "Demo NGO id does not match the seeded persona.")
        return user

    authorization = _header(headers, "Authorization")
    if authorization:
        scheme, _, token = authorization.partition(" ")
        if scheme.lower() != "bearer" or not token.strip():
            raise ApiError(401, "UNAUTHORIZED", "Authorization must use a Bearer token.")
        from cognito_auth import authenticate_bearer

        return authenticate_bearer(token.strip())

    raise ApiError(401, "UNAUTHORIZED", "Authentication required.")


def require_role(user: dict[str, Any], *roles: str) -> None:
    if user["role"] not in roles:
        raise ApiError(403, "FORBIDDEN", "This role cannot perform that action.")
