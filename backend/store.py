"""Persistence interface plus local JSON and DynamoDB implementations."""

from __future__ import annotations

import json
import os
import threading
from contextvars import ContextVar
from copy import deepcopy
from decimal import Decimal
from typing import Any, Protocol

_request_cache: ContextVar[dict[str, list[dict[str, Any]]] | None] = ContextVar("request_cache", default=None)


def begin_request_cache() -> None:
    _request_cache.set({})


def end_request_cache() -> None:
    _request_cache.set(None)

import config
import seed_data


def to_dynamo(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {key: to_dynamo(item) for key, item in value.items()}
    if isinstance(value, list):
        return [to_dynamo(item) for item in value]
    return value


def from_dynamo(value: Any) -> Any:
    if isinstance(value, Decimal):
        if value % 1 == 0:
            return int(value)
        return float(value)
    if isinstance(value, dict):
        return {key: from_dynamo(item) for key, item in value.items()}
    if isinstance(value, list):
        return [from_dynamo(item) for item in value]
    return value


class Store(Protocol):
    def get_user(self, user_id: str) -> dict[str, Any] | None: ...
    def list_users(self) -> list[dict[str, Any]]: ...
    def put_user(self, item: dict[str, Any]) -> None: ...
    def get_ngo(self, ngo_id: str) -> dict[str, Any] | None: ...
    def list_ngos(self) -> list[dict[str, Any]]: ...
    def put_ngo(self, item: dict[str, Any]) -> None: ...
    def get_donation(self, donation_id: str) -> dict[str, Any] | None: ...
    def list_donations(self) -> list[dict[str, Any]]: ...
    def put_donation(self, item: dict[str, Any]) -> None: ...
    def get_allocation(self, allocation_id: str) -> dict[str, Any] | None: ...
    def list_allocations(self) -> list[dict[str, Any]]: ...
    def put_allocation(self, item: dict[str, Any]) -> None: ...
    def get_idempotency(self, key: str) -> dict[str, Any] | None: ...
    def put_idempotency(self, key: str, item: dict[str, Any]) -> None: ...
    def get_volunteer(self, volunteer_id: str) -> dict[str, Any] | None: ...
    def list_volunteers(self) -> list[dict[str, Any]]: ...
    def put_volunteer(self, item: dict[str, Any]) -> None: ...
    def get_notification(self, user_id: str, notification_id: str) -> dict[str, Any] | None: ...
    def list_notifications(self, user_id: str | None = None) -> list[dict[str, Any]]: ...
    def put_notification(self, item: dict[str, Any]) -> None: ...
    def list_agent_events(self, donation_id: str) -> list[dict[str, Any]]: ...
    def put_agent_event(self, item: dict[str, Any]) -> None: ...
    def get_registration_request(self, request_id: str) -> dict[str, Any] | None: ...
    def list_registration_requests(self) -> list[dict[str, Any]]: ...
    def put_registration_request(self, item: dict[str, Any]) -> None: ...
    def is_empty(self) -> bool: ...
    def volunteers_empty(self) -> bool: ...


class LocalStore:
    def __init__(self, path: str | None = None, persist: bool = True) -> None:
        self.path = path or config.LOCAL_DATA_PATH
        self.persist = persist
        self._lock = threading.RLock()
        self.users: dict[str, dict[str, Any]] = {}
        self.ngos: dict[str, dict[str, Any]] = {}
        self.donations: dict[str, dict[str, Any]] = {}
        self.allocations: dict[str, dict[str, Any]] = {}
        self.idempotency: dict[str, dict[str, Any]] = {}
        self.volunteers: dict[str, dict[str, Any]] = {}
        self.notifications: dict[str, dict[str, Any]] = {}
        self.agent_events: dict[str, dict[str, Any]] = {}
        self.registration_requests: dict[str, dict[str, Any]] = {}
        if persist:
            self._load()

    def _load(self) -> None:
        if not os.path.exists(self.path):
            return
        with open(self.path, encoding="utf-8") as handle:
            payload = json.load(handle)
        self.users = payload.get("users", {})
        self.ngos = payload.get("ngos", {})
        self.donations = payload.get("donations", {})
        self.allocations = payload.get("allocations", {})
        self.idempotency = payload.get("idempotency", {})
        self.volunteers = payload.get("volunteers", {})
        self.notifications = payload.get("notifications", {})
        self.agent_events = payload.get("agentEvents", {})
        self.registration_requests = payload.get("registrationRequests", {})

    def _save(self) -> None:
        if not self.persist:
            return
        payload = {
            "users": self.users,
            "ngos": self.ngos,
            "donations": self.donations,
            "allocations": self.allocations,
            "idempotency": self.idempotency,
            "volunteers": self.volunteers,
            "notifications": self.notifications,
            "agentEvents": self.agent_events,
            "registrationRequests": self.registration_requests,
        }
        tmp_path = f"{self.path}.tmp"
        with open(tmp_path, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2)
        os.replace(tmp_path, self.path)

    def _clone(self, item: dict[str, Any] | None) -> dict[str, Any] | None:
        return deepcopy(item) if item is not None else None

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.users.get(user_id))

    def list_users(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.users.values()]

    def put_user(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.users[item["userId"]] = deepcopy(item)
            self._save()

    def get_ngo(self, ngo_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.ngos.get(ngo_id))

    def list_ngos(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.ngos.values()]

    def put_ngo(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.ngos[item["ngoId"]] = deepcopy(item)
            self._save()

    def get_donation(self, donation_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.donations.get(donation_id))

    def list_donations(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.donations.values()]

    def put_donation(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.donations[item["donationId"]] = deepcopy(item)
            self._save()

    def get_allocation(self, allocation_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.allocations.get(allocation_id))

    def list_allocations(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.allocations.values()]

    def put_allocation(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.allocations[item["allocationId"]] = deepcopy(item)
            self._save()

    def get_idempotency(self, key: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.idempotency.get(key))

    def put_idempotency(self, key: str, item: dict[str, Any]) -> None:
        with self._lock:
            self.idempotency[key] = deepcopy(item)
            self._save()

    def get_volunteer(self, volunteer_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.volunteers.get(volunteer_id))

    def list_volunteers(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.volunteers.values()]

    def put_volunteer(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.volunteers[item["volunteerId"]] = deepcopy(item)
            self._save()

    def get_notification(self, user_id: str, notification_id: str) -> dict[str, Any] | None:
        with self._lock:
            item = self.notifications.get(notification_id)
            if item is None or item.get("userId") != user_id:
                return None
            return deepcopy(item)

    def list_notifications(self, user_id: str | None = None) -> list[dict[str, Any]]:
        with self._lock:
            items = [deepcopy(item) for item in self.notifications.values()]
        if user_id is None:
            return items
        return [item for item in items if item.get("userId") == user_id]

    def put_notification(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.notifications[item["notificationId"]] = deepcopy(item)
            self._save()

    def list_agent_events(self, donation_id: str) -> list[dict[str, Any]]:
        with self._lock:
            items = [deepcopy(item) for item in self.agent_events.values() if item.get("donationId") == donation_id]
        items.sort(key=lambda item: item.get("timestamp") or "")
        return items

    def put_agent_event(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.agent_events[item["eventId"]] = deepcopy(item)
            self._save()

    def get_registration_request(self, request_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._clone(self.registration_requests.get(request_id))

    def list_registration_requests(self) -> list[dict[str, Any]]:
        with self._lock:
            return [deepcopy(item) for item in self.registration_requests.values()]

    def put_registration_request(self, item: dict[str, Any]) -> None:
        with self._lock:
            self.registration_requests[item["requestId"]] = deepcopy(item)
            self._save()

    def is_empty(self) -> bool:
        with self._lock:
            return not self.users and not self.ngos

    def volunteers_empty(self) -> bool:
        with self._lock:
            return not self.volunteers


class DynamoStore:
    def __init__(self) -> None:
        import boto3

        resource = boto3.resource("dynamodb", region_name=config.AWS_REGION)
        self.users = resource.Table(config.USERS_TABLE)
        self.ngos = resource.Table(config.NGOS_TABLE)
        self.donations = resource.Table(config.DONATIONS_TABLE)
        self.allocations = resource.Table(config.ALLOCATIONS_TABLE)
        self.idempotency = resource.Table(config.IDEMPOTENCY_TABLE)
        self.volunteers = resource.Table(config.VOLUNTEERS_TABLE)
        self.notifications = resource.Table(config.NOTIFICATIONS_TABLE)
        self.agent_events = resource.Table(config.AGENT_EVENTS_TABLE)
        self.registration_requests = resource.Table(config.REGISTRATION_REQUESTS_TABLE)

    def _get(self, table: Any, key: dict[str, str]) -> dict[str, Any] | None:
        item = table.get_item(Key=key).get("Item")
        return from_dynamo(dict(item)) if item else None

    def _scan(self, table: Any) -> list[dict[str, Any]]:
        cache = _request_cache.get()
        name = table.name
        if cache is not None and name in cache:
            return deepcopy(cache[name])
        items: list[dict[str, Any]] = []
        response = table.scan()
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
        result = [from_dynamo(dict(item)) for item in items]
        if cache is not None:
            cache[name] = deepcopy(result)
        return result

    def _invalidate(self, table: Any) -> None:
        cache = _request_cache.get()
        if cache is not None:
            cache.pop(table.name, None)

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        return self._get(self.users, {"userId": user_id})

    def list_users(self) -> list[dict[str, Any]]:
        return self._scan(self.users)

    def put_user(self, item: dict[str, Any]) -> None:
        self.users.put_item(Item=to_dynamo(item))
        self._invalidate(self.users)

    def get_ngo(self, ngo_id: str) -> dict[str, Any] | None:
        return self._get(self.ngos, {"ngoId": ngo_id})

    def list_ngos(self) -> list[dict[str, Any]]:
        return self._scan(self.ngos)

    def put_ngo(self, item: dict[str, Any]) -> None:
        self.ngos.put_item(Item=to_dynamo(item))
        self._invalidate(self.ngos)

    def get_donation(self, donation_id: str) -> dict[str, Any] | None:
        return self._get(self.donations, {"donationId": donation_id})

    def list_donations(self) -> list[dict[str, Any]]:
        return self._scan(self.donations)

    def put_donation(self, item: dict[str, Any]) -> None:
        self.donations.put_item(Item=to_dynamo(item))
        self._invalidate(self.donations)

    def get_allocation(self, allocation_id: str) -> dict[str, Any] | None:
        return self._get(self.allocations, {"allocationId": allocation_id})

    def list_allocations(self) -> list[dict[str, Any]]:
        return self._scan(self.allocations)

    def put_allocation(self, item: dict[str, Any]) -> None:
        self.allocations.put_item(Item=to_dynamo(item))
        self._invalidate(self.allocations)

    def get_idempotency(self, key: str) -> dict[str, Any] | None:
        return self._get(self.idempotency, {"idempotencyKey": key})

    def put_idempotency(self, key: str, item: dict[str, Any]) -> None:
        payload = dict(item)
        payload["idempotencyKey"] = key
        self.idempotency.put_item(Item=to_dynamo(payload))
        self._invalidate(self.idempotency)

    def get_volunteer(self, volunteer_id: str) -> dict[str, Any] | None:
        return self._get(self.volunteers, {"volunteerId": volunteer_id})

    def list_volunteers(self) -> list[dict[str, Any]]:
        return self._scan(self.volunteers)

    def put_volunteer(self, item: dict[str, Any]) -> None:
        self.volunteers.put_item(Item=to_dynamo(item))
        self._invalidate(self.volunteers)

    def get_notification(self, user_id: str, notification_id: str) -> dict[str, Any] | None:
        item = self._get(self.notifications, {"userId": user_id, "notificationId": notification_id})
        return item

    def list_notifications(self, user_id: str | None = None) -> list[dict[str, Any]]:
        items = self._scan(self.notifications)
        if user_id is None:
            return items
        return [item for item in items if item.get("userId") == user_id]

    def put_notification(self, item: dict[str, Any]) -> None:
        self.notifications.put_item(Item=to_dynamo(item))
        self._invalidate(self.notifications)

    def list_agent_events(self, donation_id: str) -> list[dict[str, Any]]:
        items = [item for item in self._scan(self.agent_events) if item.get("donationId") == donation_id]
        items.sort(key=lambda item: item.get("timestamp") or "")
        return items

    def put_agent_event(self, item: dict[str, Any]) -> None:
        self.agent_events.put_item(Item=to_dynamo(item))
        self._invalidate(self.agent_events)

    def get_registration_request(self, request_id: str) -> dict[str, Any] | None:
        return self._get(self.registration_requests, {"requestId": request_id})

    def list_registration_requests(self) -> list[dict[str, Any]]:
        return self._scan(self.registration_requests)

    def put_registration_request(self, item: dict[str, Any]) -> None:
        self.registration_requests.put_item(Item=to_dynamo(item))
        self._invalidate(self.registration_requests)

    def is_empty(self) -> bool:
        return not self.list_users() and not self.list_ngos()

    def volunteers_empty(self) -> bool:
        return not self.list_volunteers()


_STORE: Store | None = None


def get_store() -> Store:
    global _STORE
    if _STORE is None:
        if config.STORAGE == "dynamodb":
            _STORE = DynamoStore()
        else:
            _STORE = LocalStore()
        seed_if_needed(_STORE)
    return _STORE


def set_store(store: Store) -> None:
    global _STORE
    _STORE = store


def reconcile_reservations(store: Store) -> None:
    """Keep reserved plates aligned with open allocations after older deliveries."""
    allocations = store.list_allocations()
    open_statuses = {"matched", "accepted", "picked_up"}
    for ngo in store.list_ngos():
        expected = sum(
            int(item["allocatedPlates"])
            for item in allocations
            if item["ngoId"] == ngo["ngoId"] and item["status"] in open_statuses
        )
        if int(ngo.get("reservedPlates") or 0) != expected:
            ngo["reservedPlates"] = expected
            store.put_ngo(ngo)
    volunteer_open = {"accepted", "picked_up"}
    for volunteer in store.list_volunteers():
        expected = sum(
            int(item["allocatedPlates"])
            for item in allocations
            if item.get("volunteerId") == volunteer["volunteerId"] and item["status"] in volunteer_open
        )
        if int(volunteer.get("reservedPlates") or 0) != expected:
            volunteer["reservedPlates"] = expected
            store.put_volunteer(volunteer)


def seed_if_needed(store: Store) -> None:
    if store.is_empty():
        for user in seed_data.users():
            store.put_user(user)
        for ngo in seed_data.ngos():
            store.put_ngo(ngo)
        donations, allocations = seed_data.historical()
        for donation in donations:
            store.put_donation(donation)
        for allocation in allocations:
            store.put_allocation(allocation)
    for user in seed_data.users():
        if store.get_user(user["userId"]) is None:
            store.put_user(user)
    if store.volunteers_empty():
        for volunteer in seed_data.volunteers():
            store.put_volunteer(volunteer)
    raise_seed_demand(store)
    reconcile_reservations(store)


def raise_seed_demand(store: Store) -> None:
    """Raise demo NGO demand and capacity once, keeping later delivery reductions."""
    targets = {item["ngoId"]: item for item in seed_data.ngos()}
    for ngo_id, previous in seed_data.PREVIOUS_SEED_LIMITS.items():
        ngo = store.get_ngo(ngo_id)
        target = targets.get(ngo_id)
        if ngo is None or target is None or ngo.get("demandBoostApplied"):
            continue
        demand_increase = int(target["demandPlates"]) - int(previous["demandPlates"])
        capacity_increase = int(target["capacityPlates"]) - int(previous["capacityPlates"])
        if int(ngo.get("demandPlates") or 0) < int(target["demandPlates"]):
            ngo["demandPlates"] = max(0, int(ngo.get("demandPlates") or 0) + demand_increase)
        if int(ngo.get("capacityPlates") or 0) < int(target["capacityPlates"]):
            ngo["capacityPlates"] = max(0, int(ngo.get("capacityPlates") or 0) + capacity_increase)
        ngo["demandBoostApplied"] = True
        ngo["version"] = int(ngo.get("version") or 1) + 1
        store.put_ngo(ngo)
