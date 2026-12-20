"""HTTP router shared by the local server and Lambda."""

from __future__ import annotations

import base64
import hashlib
import json
import os
from typing import Any
from urllib.parse import parse_qs

import config
from auth import authenticate
from errors import ApiError
from services.command_centre import get_command_centre
from services.routes import get_route
from services.allocations import (
    accept_allocation,
    deliver_allocation,
    get_allocation,
    list_allocations,
    reject_allocation,
)
from services.audit import list_agent_events
from services.donations import create_donation, get_donation, list_donations
from services.estimate import estimate_surplus
from services.ngos import get_ngo, list_ngos, patch_ngo
from services.notifications import list_notifications, mark_read
from services.stats import get_stats
from services.uploads import create_presigned_upload, store_local_upload
from services.volunteers import accept_task, create_volunteer, get_me, list_tasks, patch_me, pickup_allocation
from urllib.parse import unquote
from store import begin_request_cache, end_request_cache, get_store
from timeutil import isoformat, utcnow

PUBLIC_PATHS = {("GET", "/health"), ("GET", "/config"), ("GET", "/demo/personas")}


def _json_default(value: Any) -> Any:
    from decimal import Decimal

    if isinstance(value, Decimal):
        if value % 1 == 0:
            return int(value)
        return float(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def _headers(event: dict[str, Any]) -> dict[str, str]:
    raw = event.get("headers") or {}
    return {str(key): str(value) for key, value in raw.items() if value is not None}


def _method_path(event: dict[str, Any]) -> tuple[str, str]:
    http = (event.get("requestContext") or {}).get("http") or {}
    method = (event.get("httpMethod") or http.get("method") or "GET").upper()
    path = event.get("rawPath") or event.get("path") or http.get("path") or "/"
    if path != "/" and path.endswith("/"):
        path = path[:-1]
    return method, path


def _query(event: dict[str, Any]) -> dict[str, str]:
    params = event.get("queryStringParameters") or {}
    if params:
        return {str(key): str(value) for key, value in params.items() if value is not None}
    raw = event.get("rawQueryString") or ""
    parsed = parse_qs(raw, keep_blank_values=True)
    return {key: values[-1] for key, values in parsed.items()}


def _body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if not raw:
        return {}
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ApiError(400, "VALIDATION_ERROR", "Request body must be JSON.") from exc
    if parsed is None:
        return {}
    if not isinstance(parsed, dict):
        raise ApiError(400, "VALIDATION_ERROR", "Request body must be a JSON object.")
    return parsed


def _cors_headers(headers: dict[str, str]) -> dict[str, str]:
    origin = None
    for key, value in headers.items():
        if key.lower() == "origin":
            origin = value
            break
    allow_origin = origin if origin in config.CORS_ORIGINS else config.CORS_ORIGINS[0]
    return {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": allow_origin,
        "Access-Control-Allow-Headers": "Authorization,Content-Type,Idempotency-Key,X-FeastForward-Demo,X-FeastForward-Role,X-FeastForward-User-Id,X-FeastForward-Ngo-Id",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,OPTIONS",
        "Access-Control-Allow-Credentials": "true",
    }


def _response(status: int, payload: Any, headers: dict[str, str]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": _cors_headers(headers),
        "body": "" if payload is None else json.dumps(payload, default=_json_default),
    }


def _idempotency_key(headers: dict[str, str]) -> str | None:
    for key, value in headers.items():
        if key.lower() == "idempotency-key":
            return value
    return None


def _replay_or_store(
    headers: dict[str, str],
    method: str,
    path: str,
    body: dict[str, Any],
    compute,
    user_id: str = "",
) -> tuple[int, Any]:
    key = _idempotency_key(headers)
    body_hash = hashlib.sha256(json.dumps(body, sort_keys=True).encode("utf-8")).hexdigest()
    store = get_store()
    if key:
        key = f"{user_id}:{key}"
        existing = store.get_idempotency(key)
        if existing:
            if existing.get("bodyHash") != body_hash or existing.get("path") != path:
                raise ApiError(409, "CONFLICT", "Idempotency-Key was reused with a different request.")
            return int(existing["status"]), existing["response"]
    status, payload = compute()
    if key:
        store.put_idempotency(
            key,
            {"bodyHash": body_hash, "path": path, "method": method, "status": status, "response": payload},
        )
    return status, payload


def _route(method: str, path: str, user: dict[str, Any] | None, query: dict[str, str], body: dict[str, Any], headers: dict[str, str]) -> tuple[int, Any]:
    if method == "GET" and path == "/health":
        return 200, {
            "ok": True,
            "service": "feastforward",
            "demoMode": config.DEMO_MODE,
            "serverTime": isoformat(utcnow()),
        }
    if method == "GET" and path == "/config":
        return 200, config.public_config()
    if method == "GET" and path == "/demo/personas":
        if not config.DEMO_MODE:
            raise ApiError(404, "NOT_FOUND", "Demo personas are disabled.")
        items = []
        for persona in get_store().list_users():
            if persona.get("cognitoUser") or not persona.get("role"):
                continue
            items.append(
                {
                    "userId": persona["userId"],
                    "role": persona["role"],
                    "displayName": persona["displayName"],
                    "ngoId": persona.get("ngoId"),
                    "volunteerId": persona.get("volunteerId"),
                }
            )
        items.sort(key=lambda item: item["userId"])
        return 200, {"items": items}

    assert user is not None
    if method == "GET" and path == "/me":
        return 200, {
            "userId": user["userId"],
            "role": user["role"],
            "displayName": user["displayName"],
            "email": user.get("email"),
            "ngoId": user.get("ngoId"),
            "volunteerId": user.get("volunteerId"),
            "active": user.get("active", True),
            "demoMode": config.DEMO_MODE,
        }
    if method == "POST" and path == "/estimate":
        if user["role"] not in {"donor", "admin"}:
            raise ApiError(403, "FORBIDDEN", "Only donors can use the estimator.")
        return 200, estimate_surplus(body)
    if method == "POST" and path == "/donations":
        return _replay_or_store(headers, method, path, body, lambda: create_donation(user, body), user["userId"])
    if method == "GET" and path == "/donations":
        return 200, list_donations(user, query)
    if method == "GET" and path.startswith("/donations/") and path.endswith("/agent-events"):
        donation_id = path.split("/")[2]
        return 200, list_agent_events(user, donation_id, query)
    if method == "GET" and path.startswith("/donations/") and path.count("/") == 2:
        return 200, get_donation(user, path.split("/")[2])
    if method == "GET" and path == "/ngos":
        return 200, list_ngos(user, query)
    if method == "GET" and path.startswith("/ngos/") and path.count("/") == 2:
        return 200, get_ngo(user, path.split("/")[2])
    if method == "PATCH" and path.startswith("/ngos/") and path.count("/") == 2:
        return 200, patch_ngo(user, path.split("/")[2], body)
    if method == "GET" and path == "/allocations":
        return 200, list_allocations(user, query)
    if method == "GET" and path.startswith("/allocations/") and path.count("/") == 2:
        return 200, get_allocation(user, path.split("/")[2])
    if method == "POST" and path.endswith("/accept") and path.startswith("/allocations/"):
        allocation_id = path.split("/")[2]
        return _replay_or_store(headers, method, path, body, lambda: (200, accept_allocation(user, allocation_id)), user["userId"])
    if method == "POST" and path.endswith("/reject") and path.startswith("/allocations/"):
        allocation_id = path.split("/")[2]
        return _replay_or_store(headers, method, path, body, lambda: (200, reject_allocation(user, allocation_id, body)), user["userId"])
    if method == "POST" and path.endswith("/volunteer-accept") and path.startswith("/allocations/"):
        allocation_id = path.split("/")[2]
        return _replay_or_store(headers, method, path, body, lambda: (200, accept_task(user, allocation_id)), user["userId"])
    if method == "POST" and path.endswith("/pickup") and path.startswith("/allocations/"):
        allocation_id = path.split("/")[2]
        return _replay_or_store(headers, method, path, body, lambda: (200, pickup_allocation(user, allocation_id)), user["userId"])
    if method == "POST" and path.endswith("/deliver") and path.startswith("/allocations/"):
        allocation_id = path.split("/")[2]
        return _replay_or_store(headers, method, path, body, lambda: (200, deliver_allocation(user, allocation_id, body)), user["userId"])
    if method == "POST" and path == "/volunteers":
        return 201, create_volunteer(user, body)
    if method == "GET" and path == "/volunteers/me":
        return 200, get_me(user)
    if method == "PATCH" and path == "/volunteers/me":
        return 200, patch_me(user, body)
    if method == "GET" and path == "/volunteers/me/tasks":
        return 200, list_tasks(user)
    if method == "GET" and path == "/notifications":
        return 200, list_notifications(user, query)
    if method == "PATCH" and path.startswith("/notifications/") and path.count("/") == 2:
        return 200, mark_read(user, path.split("/")[2], body)
    if method == "GET" and path == "/stats":
        return 200, get_stats()
    if method == "POST" and path == "/ai/parse-donation":
        from ai.parse import parse_donation

        return 200, parse_donation(user, body)
    if method == "POST" and path == "/uploads/presign":
        return 200, create_presigned_upload(user, body)

    if method == "GET" and path.startswith("/routes/") and path.count("/") == 2:
        return 200, get_route(user, path.split("/")[2])
    if method == "GET" and path == "/command-centre":
        return 200, get_command_centre(user)

    if method == "GET" and path == "/registrations/requests":
        from services.registration import list_requests

        return 200, list_requests(user, query)
    if method == "POST" and path.startswith("/registrations/requests/") and path.endswith("/approve") and path.count("/") == 4:
        from services.registration import approve_request

        return 200, approve_request(user, path.split("/")[3])
    if method == "POST" and path.startswith("/registrations/requests/") and path.endswith("/reject") and path.count("/") == 4:
        from services.registration import reject_request

        return 200, reject_request(user, path.split("/")[3], body)

    later = (
        path.startswith("/routes/")
        or path in {"/uploads/presign", "/command-centre"}
    )
    if later:
        raise ApiError(404, "NOT_FOUND", "This endpoint is not available in Phase 2.")
    raise ApiError(404, "NOT_FOUND", "Route not found.")


APPLICANT_PATHS = {
    ("POST", "/registrations/donor"),
    ("POST", "/registrations/requests"),
    ("GET", "/registrations/me"),
}


def _registration_applicant(
    method: str, path: str, headers: dict[str, str], body: dict[str, Any]
) -> tuple[int, Any] | None:
    if (method, path) not in APPLICANT_PATHS:
        return None
    authorization = None
    for key, value in headers.items():
        if key.lower() == "authorization":
            authorization = value
            break
    if not authorization:
        raise ApiError(401, "UNAUTHORIZED", "Registration requires a Cognito ID token.")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise ApiError(401, "UNAUTHORIZED", "Authorization must use a Bearer token.")
    from cognito_auth import registration_identity
    from services.registration import register_donor, registration_status, submit_request

    identity = registration_identity(token.strip())
    if method == "POST" and path == "/registrations/donor":
        return 200, register_donor(identity, body)
    if method == "POST" and path == "/registrations/requests":
        return 201, submit_request(identity, body)
    return 200, registration_status(identity)


def handle_event(event: dict[str, Any]) -> dict[str, Any]:
    begin_request_cache()
    try:
        return _handle_event(event)
    finally:
        end_request_cache()


def _handle_event(event: dict[str, Any]) -> dict[str, Any]:
    headers = _headers(event)
    method, path = _method_path(event)
    try:
        get_store()
        if method == "OPTIONS":
            return _response(204, None, headers)
        query = _query(event)
        if method == "PUT" and path.startswith("/uploads/file/"):
            raw = event.get("body") or ""
            if event.get("isBase64Encoded"):
                content = base64.b64decode(raw)
            elif isinstance(raw, bytes):
                content = raw
            else:
                content = raw.encode("latin-1")
            key = unquote(path[len("/uploads/file/"):])
            return _response(200, store_local_upload(key, query, headers, content), headers)
        body = _body(event) if method in {"POST", "PATCH", "PUT"} else {}
        registration = _registration_applicant(method, path, headers, body)
        if registration is not None:
            return _response(registration[0], registration[1], headers)
        public = (method, path) in PUBLIC_PATHS
        user = None if public else authenticate(headers, required=True)
        status, payload = _route(method, path, user, query, body, headers)
        return _response(status, payload, headers)
    except ApiError as exc:
        return _response(exc.status, exc.to_dict(), headers)
    except Exception as exc:
        if os.environ.get("DEBUG_ERRORS") == "true":
            return _response(500, {"code": "INTERNAL", "message": str(exc)}, headers)
        return _response(500, {"code": "INTERNAL", "message": "Unexpected server error."}, headers)
