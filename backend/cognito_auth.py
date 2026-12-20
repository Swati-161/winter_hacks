"""Verify Cognito ID tokens and map them to FeastForward users."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import urllib.request
from typing import Any

import config
from errors import ApiError

_JWKS_CACHE: dict[str, Any] = {"keys": None, "fetchedAt": 0.0, "url": None}
_SHA256_DIGEST_INFO = bytes.fromhex("3031300d060960864801650304020105000420")


def _unauthorized(message: str = "Cognito token is invalid.") -> ApiError:
    return ApiError(401, "UNAUTHORIZED", message)


def _b64url_decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    try:
        return base64.urlsafe_b64decode(value + padding)
    except (ValueError, TypeError) as exc:
        raise _unauthorized() from exc


def _issuer() -> str:
    return f"https://cognito-idp.{config.AWS_REGION}.amazonaws.com/{config.COGNITO_USER_POOL_ID}"


def _jwks() -> list[dict[str, Any]]:
    url = f"{_issuer()}/.well-known/jwks.json"
    now = time.time()
    if _JWKS_CACHE["keys"] is not None and _JWKS_CACHE["url"] == url and now - _JWKS_CACHE["fetchedAt"] < 3600:
        return _JWKS_CACHE["keys"]
    try:
        with urllib.request.urlopen(url, timeout=3) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except Exception as exc:
        raise _unauthorized("Could not verify the Cognito token.") from exc
    keys = payload.get("keys") or []
    _JWKS_CACHE.update({"keys": keys, "fetchedAt": now, "url": url})
    return keys


def _verify_signature(signing_input: bytes, signature: bytes, key: dict[str, Any]) -> bool:
    if key.get("kty") != "RSA":
        return False
    modulus = int.from_bytes(_b64url_decode(key["n"]), "big")
    exponent = int.from_bytes(_b64url_decode(key["e"]), "big")
    size = (modulus.bit_length() + 7) // 8
    if len(signature) != size:
        return False
    encoded = pow(int.from_bytes(signature, "big"), exponent, modulus).to_bytes(size, "big")
    digest_info = _SHA256_DIGEST_INFO + hashlib.sha256(signing_input).digest()
    padding_length = size - len(digest_info) - 3
    if padding_length < 8:
        return False
    expected = b"\x00\x01" + (b"\xff" * padding_length) + b"\x00" + digest_info
    return hmac.compare_digest(encoded, expected)


def verify_id_token(token: str, keys: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise _unauthorized()
    try:
        header = json.loads(_b64url_decode(parts[0]))
        claims = json.loads(_b64url_decode(parts[1]))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise _unauthorized() from exc
    if not isinstance(header, dict) or not isinstance(claims, dict):
        raise _unauthorized()
    if header.get("alg") != "RS256":
        raise _unauthorized()

    key = next((item for item in (keys if keys is not None else _jwks()) if item.get("kid") == header.get("kid")), None)
    if key is None:
        raise _unauthorized()
    signature = _b64url_decode(parts[2])
    if not _verify_signature(f"{parts[0]}.{parts[1]}".encode("ascii"), signature, key):
        raise _unauthorized()

    now = time.time()
    if claims.get("iss") != _issuer():
        raise _unauthorized()
    if claims.get("aud") != config.COGNITO_CLIENT_ID:
        raise _unauthorized()
    if claims.get("token_use") != "id":
        raise _unauthorized("Use a Cognito ID token.")
    try:
        expires = float(claims.get("exp"))
    except (TypeError, ValueError) as exc:
        raise _unauthorized() from exc
    if expires <= now:
        raise _unauthorized("Cognito token has expired.")
    if not claims.get("sub"):
        raise _unauthorized()
    return claims


def user_from_claims(claims: dict[str, Any]) -> dict[str, Any]:
    groups = claims.get("cognito:groups") or []
    if isinstance(groups, str):
        groups = [groups]
    roles = [group for group in groups if group in config.ROLES]
    if len(set(roles)) != 1:
        raise ApiError(403, "FORBIDDEN", "Cognito user must belong to exactly one FeastForward role group.")
    role = roles[0]
    ngo_id = claims.get("custom:ngoId") or None
    volunteer_id = claims.get("custom:volunteerId") or None
    if role == "ngo" and not ngo_id:
        raise ApiError(403, "FORBIDDEN", "Cognito NGO user is missing custom:ngoId.")
    if role == "volunteer" and not volunteer_id:
        raise ApiError(403, "FORBIDDEN", "Cognito volunteer user is missing custom:volunteerId.")
    display_name = claims.get("name") or claims.get("cognito:username") or claims.get("email") or claims["sub"]
    return {
        "userId": claims["sub"],
        "role": role,
        "displayName": display_name,
        "email": claims.get("email"),
        "ngoId": ngo_id if role == "ngo" else None,
        "volunteerId": volunteer_id if role == "volunteer" else None,
        "active": True,
    }


def registration_identity(token: str) -> dict[str, Any]:
    """Identify a Cognito user for registration, including users who have no role group yet."""
    if not config.COGNITO_USER_POOL_ID or not config.COGNITO_CLIENT_ID:
        raise ApiError(503, "REGISTRATION_UNAVAILABLE", "Cognito registration is not configured on this API.")
    claims = verify_id_token(token)
    verified = claims.get("email_verified")
    if verified not in {True, "true"}:
        raise ApiError(403, "FORBIDDEN", "Confirm your email address before registering.")
    display_name = claims.get("name") or claims.get("email") or claims["sub"]
    return {
        "userId": claims["sub"],
        "username": claims.get("cognito:username") or claims["sub"],
        "email": claims.get("email"),
        "displayName": display_name,
    }


def authenticate_bearer(token: str) -> dict[str, Any]:
    if not config.COGNITO_USER_POOL_ID or not config.COGNITO_CLIENT_ID:
        raise ApiError(401, "UNAUTHORIZED", "Cognito auth is not enabled in this phase. Use demo headers.")
    return user_from_claims(verify_id_token(token))
