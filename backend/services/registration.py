"""Registration for Cognito accounts: donors join directly, NGOs and volunteers request approval."""

from __future__ import annotations

import re
from typing import Any

import config
from errors import ApiError, validation
from ids import new_id
from store import get_store
from timeutil import isoformat, utcnow

REQUEST_ROLES = {"ngo", "volunteer"}
REQUEST_STATUSES = {"pending", "approved", "rejected"}
PHONE_PATTERN = re.compile(r"^[0-9+\-\s()]{7,20}$")

NGO_FIELDS = {
    "requestedRole",
    "organisationName",
    "contactPerson",
    "phone",
    "addressText",
    "lat",
    "lng",
    "acceptsNonVeg",
    "storageCapabilities",
}
VOLUNTEER_FIELDS = {"requestedRole", "name", "phone", "addressText", "lat", "lng"}


def _cognito():
    import boto3

    return boto3.client("cognito-idp", region_name=config.AWS_REGION)


def _require_cognito() -> None:
    if not config.COGNITO_USER_POOL_ID:
        raise ApiError(503, "REGISTRATION_UNAVAILABLE", "Cognito registration is not configured on this API.")


def current_groups(username: str) -> list[str]:
    _require_cognito()
    client = _cognito()
    groups: list[str] = []
    kwargs: dict[str, Any] = {"UserPoolId": config.COGNITO_USER_POOL_ID, "Username": username}
    while True:
        response = client.admin_list_groups_for_user(**kwargs)
        groups.extend(item["GroupName"] for item in response.get("Groups", []))
        token = response.get("NextToken")
        if not token:
            break
        kwargs["NextToken"] = token
    return [group for group in groups if group in config.ROLES]


def _text(body: dict[str, Any], field: str, maximum: int = 200) -> str:
    value = body.get(field)
    if not isinstance(value, str) or not value.strip():
        raise validation(f"{field} is required", field, "required")
    value = value.strip()
    if len(value) > maximum:
        raise validation(f"{field} must be at most {maximum} characters", field, "too long")
    return value


def _phone(body: dict[str, Any]) -> str:
    phone = _text(body, "phone", 20)
    if not PHONE_PATTERN.match(phone):
        raise validation("phone must be a valid phone number", "phone", "invalid")
    return phone


def _coordinate(body: dict[str, Any], field: str, low: float, high: float) -> float:
    value = body.get(field)
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise validation(f"{field} must be a number", field, "must be a number")
    value = float(value)
    if value < low or value > high:
        raise validation(f"{field} must be between {low} and {high}", field, "out of range")
    return value


def _reject_unknown(body: dict[str, Any], allowed: set[str]) -> None:
    extra = sorted(set(body) - allowed)
    if not extra:
        return
    field = extra[0]
    if field in {"capacityPlates", "demandPlates"}:
        message = f"{field} is set on the NGO profile after approval and is not part of registration."
    elif field in {"available", "availabilityStart", "availabilityEnd", "vehicleCapacityPlates"}:
        message = f"{field} is set on the volunteer profile after approval and is not part of registration."
    else:
        message = f"{field} is not accepted for this registration."
    raise validation(message, field, "not accepted")


def _requests_for(user_id: str) -> list[dict[str, Any]]:
    items = [item for item in get_store().list_registration_requests() if item.get("userId") == user_id]
    items.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
    return items


def request_view(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "requestId": item["requestId"],
        "userId": item["userId"],
        "email": item.get("email"),
        "requestedRole": item["requestedRole"],
        "status": item["status"],
        "details": item.get("details") or {},
        "createdAt": item.get("createdAt"),
        "updatedAt": item.get("updatedAt"),
        "reviewedBy": item.get("reviewedBy"),
        "reviewedAt": item.get("reviewedAt"),
        "rejectionReason": item.get("rejectionReason"),
        "ngoId": item.get("ngoId"),
        "volunteerId": item.get("volunteerId"),
    }


def _ensure_no_role(identity: dict[str, Any]) -> list[str]:
    groups = current_groups(identity["username"])
    if groups:
        raise ApiError(409, "CONFLICT", f"This account already has the {groups[0]} role.")
    return groups


def register_donor(identity: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(body, {"name"})
    name = body.get("name")
    if name is not None:
        name = _text(body, "name", 120)
    groups = current_groups(identity["username"])
    if groups == ["donor"]:
        return {
            "userId": identity["userId"],
            "role": "donor",
            "status": "approved",
            "displayName": name or identity.get("displayName"),
            "refreshTokenRequired": True,
        }
    if groups:
        raise ApiError(409, "CONFLICT", f"This account already has the {groups[0]} role.")
    pending = [item for item in _requests_for(identity["userId"]) if item.get("status") == "pending"]
    if pending:
        raise ApiError(409, "CONFLICT", "This account has a pending NGO or volunteer registration request.")

    client = _cognito()
    if name:
        client.admin_update_user_attributes(
            UserPoolId=config.COGNITO_USER_POOL_ID,
            Username=identity["username"],
            UserAttributes=[{"Name": "name", "Value": name}],
        )
    client.admin_add_user_to_group(
        UserPoolId=config.COGNITO_USER_POOL_ID,
        Username=identity["username"],
        GroupName="donor",
    )
    get_store().put_user(
        {
            "userId": identity["userId"],
            "role": "donor",
            "displayName": name or identity.get("displayName") or identity["userId"],
            "email": identity.get("email"),
            "ngoId": None,
            "volunteerId": None,
            "active": True,
            "cognitoUser": True,
        }
    )
    return {
        "userId": identity["userId"],
        "role": "donor",
        "status": "approved",
        "displayName": name or identity.get("displayName"),
        "refreshTokenRequired": True,
    }


def _ngo_details(body: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(body, NGO_FIELDS)
    storage = body.get("storageCapabilities")
    if not isinstance(storage, list) or not storage:
        raise validation("storageCapabilities must list at least one storage condition", "storageCapabilities", "required")
    cleaned = []
    for item in storage:
        if item not in config.STORAGE_CONDITIONS:
            raise validation("storageCapabilities contains an unknown storage condition", "storageCapabilities", "invalid")
        if item not in cleaned:
            cleaned.append(item)
    if not isinstance(body.get("acceptsNonVeg"), bool):
        raise validation("acceptsNonVeg must be true or false", "acceptsNonVeg", "must be a boolean")
    return {
        "organisationName": _text(body, "organisationName", 120),
        "contactPerson": _text(body, "contactPerson", 120),
        "phone": _phone(body),
        "addressText": _text(body, "addressText", 300),
        "lat": _coordinate(body, "lat", -90, 90),
        "lng": _coordinate(body, "lng", -180, 180),
        "acceptsNonVeg": body["acceptsNonVeg"],
        "storageCapabilities": cleaned,
    }


def _volunteer_details(body: dict[str, Any]) -> dict[str, Any]:
    _reject_unknown(body, VOLUNTEER_FIELDS)
    return {
        "name": _text(body, "name", 120),
        "phone": _phone(body),
        "addressText": _text(body, "addressText", 300),
        "lat": _coordinate(body, "lat", -90, 90),
        "lng": _coordinate(body, "lng", -180, 180),
    }


def submit_request(identity: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    role = body.get("requestedRole")
    if role == "admin":
        raise ApiError(403, "FORBIDDEN", "Admin accounts cannot be requested through registration.")
    if role not in REQUEST_ROLES:
        raise validation("requestedRole must be ngo or volunteer", "requestedRole", "invalid")
    details = _ngo_details(body) if role == "ngo" else _volunteer_details(body)
    _ensure_no_role(identity)
    if any(item.get("status") == "pending" for item in _requests_for(identity["userId"])):
        raise ApiError(409, "CONFLICT", "This account already has a pending registration request.")

    now = isoformat(utcnow())
    item = {
        "requestId": new_id("reg"),
        "userId": identity["userId"],
        "username": identity["username"],
        "email": identity.get("email"),
        "requestedRole": role,
        "status": "pending",
        "details": details,
        "createdAt": now,
        "updatedAt": now,
        "reviewedBy": None,
        "reviewedAt": None,
        "rejectionReason": None,
        "ngoId": None,
        "volunteerId": None,
    }
    get_store().put_registration_request(item)
    return request_view(item)


def registration_status(identity: dict[str, Any]) -> dict[str, Any]:
    groups = current_groups(identity["username"])
    requests = _requests_for(identity["userId"])
    return {
        "userId": identity["userId"],
        "email": identity.get("email"),
        "role": groups[0] if len(groups) == 1 else None,
        "request": request_view(requests[0]) if requests else None,
    }


def list_requests(user: dict[str, Any], query: dict[str, str]) -> dict[str, Any]:
    if user.get("role") != "admin":
        raise ApiError(403, "FORBIDDEN", "Only an admin can view registration requests.")
    status = query.get("status")
    if status is not None and status not in REQUEST_STATUSES:
        raise validation("status must be pending, approved, or rejected", "status", "invalid")
    role = query.get("requestedRole")
    if role is not None and role not in REQUEST_ROLES:
        raise validation("requestedRole must be ngo or volunteer", "requestedRole", "invalid")
    items = []
    for item in get_store().list_registration_requests():
        if status and item.get("status") != status:
            continue
        if role and item.get("requestedRole") != role:
            continue
        items.append(request_view(item))
    items.sort(key=lambda item: item.get("createdAt") or "")
    return {"items": items}


def _pending_request(user: dict[str, Any], request_id: str) -> dict[str, Any]:
    if user.get("role") != "admin":
        raise ApiError(403, "FORBIDDEN", "Only an admin can review registration requests.")
    item = get_store().get_registration_request(request_id)
    if item is None:
        raise ApiError(404, "NOT_FOUND", "Registration request not found.")
    if item.get("status") != "pending":
        raise ApiError(409, "CONFLICT", f"This registration request is already {item.get('status')}.")
    return item


def _create_ngo(item: dict[str, Any]) -> str:
    ngo_id = "ngo_" + item["requestId"].split("_", 1)[1]
    details = item["details"]
    if get_store().get_ngo(ngo_id) is None:
        get_store().put_ngo(
            {
                "ngoId": ngo_id,
                "name": details["organisationName"],
                "lat": details["lat"],
                "lng": details["lng"],
                "addressText": details["addressText"],
                "capacityPlates": 0,
                "demandPlates": 0,
                "reservedPlates": 0,
                "needLevel": 2,
                "acceptsNonVeg": details["acceptsNonVeg"],
                "storageCapabilities": details["storageCapabilities"],
                "dietaryRestrictions": [],
                "active": True,
                "phone": details["phone"],
                "contactPerson": details["contactPerson"],
                "updatedAt": isoformat(utcnow()),
                "version": 1,
            }
        )
    return ngo_id


def _create_volunteer(item: dict[str, Any]) -> str:
    volunteer_id = "vol_" + item["requestId"].split("_", 1)[1]
    details = item["details"]
    if get_store().get_volunteer(volunteer_id) is None:
        get_store().put_volunteer(
            {
                "volunteerId": volunteer_id,
                "name": details["name"],
                "lat": details["lat"],
                "lng": details["lng"],
                "addressText": details["addressText"],
                "phone": details["phone"],
                "available": False,
                "vehicleCapacityPlates": 0,
                "reservedPlates": 0,
                "availabilityStart": None,
                "availabilityEnd": None,
                "active": True,
                "version": 1,
            }
        )
    return volunteer_id


def approve_request(user: dict[str, Any], request_id: str) -> dict[str, Any]:
    item = _pending_request(user, request_id)
    _require_cognito()
    groups = current_groups(item["username"])
    role = item["requestedRole"]
    if groups and groups != [role]:
        raise ApiError(409, "CONFLICT", f"This account already has the {groups[0]} role.")

    attributes = []
    if role == "ngo":
        linked_id = _create_ngo(item)
        item["ngoId"] = linked_id
        attributes.append({"Name": "custom:ngoId", "Value": linked_id})
        display_name = item["details"]["organisationName"]
        stored_user = {"ngoId": linked_id, "volunteerId": None}
    else:
        linked_id = _create_volunteer(item)
        item["volunteerId"] = linked_id
        attributes.append({"Name": "custom:volunteerId", "Value": linked_id})
        display_name = item["details"]["name"]
        stored_user = {"ngoId": None, "volunteerId": linked_id}

    client = _cognito()
    client.admin_update_user_attributes(
        UserPoolId=config.COGNITO_USER_POOL_ID,
        Username=item["username"],
        UserAttributes=attributes,
    )
    if role not in groups:
        client.admin_add_user_to_group(
            UserPoolId=config.COGNITO_USER_POOL_ID,
            Username=item["username"],
            GroupName=role,
        )
    get_store().put_user(
        {
            "userId": item["userId"],
            "role": role,
            "displayName": display_name,
            "email": item.get("email"),
            "active": True,
            "cognitoUser": True,
            **stored_user,
        }
    )
    now = isoformat(utcnow())
    item["status"] = "approved"
    item["reviewedBy"] = user["userId"]
    item["reviewedAt"] = now
    item["updatedAt"] = now
    get_store().put_registration_request(item)
    return request_view(item)


def reject_request(user: dict[str, Any], request_id: str, body: dict[str, Any]) -> dict[str, Any]:
    item = _pending_request(user, request_id)
    reason = body.get("reason")
    if reason is not None:
        if not isinstance(reason, str):
            raise validation("reason must be a string", "reason", "must be a string")
        reason = reason.strip() or None
        if reason and len(reason) > 280:
            raise validation("reason must be at most 280 characters", "reason", "too long")
    _reject_unknown(body, {"reason"})
    now = isoformat(utcnow())
    item["status"] = "rejected"
    item["rejectionReason"] = reason
    item["reviewedBy"] = user["userId"]
    item["reviewedAt"] = now
    item["updatedAt"] = now
    get_store().put_registration_request(item)
    return request_view(item)
