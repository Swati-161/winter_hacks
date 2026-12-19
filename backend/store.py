"""Persistence interface plus local JSON and DynamoDB implementations."""

from __future__ import annotations

import json
import os
import threading
from copy import deepcopy
from typing import Any, Protocol

import config
import seed_data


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
    def is_empty(self) -> bool: ...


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

    def _save(self) -> None:
        if not self.persist:
            return
        payload = {
            "users": self.users,
            "ngos": self.ngos,
            "donations": self.donations,
            "allocations": self.allocations,
            "idempotency": self.idempotency,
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

    def is_empty(self) -> bool:
        with self._lock:
            return not self.users and not self.ngos


class DynamoStore:
    def __init__(self) -> None:
        import boto3

        resource = boto3.resource("dynamodb", region_name=config.AWS_REGION)
        self.users = resource.Table(config.USERS_TABLE)
        self.ngos = resource.Table(config.NGOS_TABLE)
        self.donations = resource.Table(config.DONATIONS_TABLE)
        self.allocations = resource.Table(config.ALLOCATIONS_TABLE)
        self.idempotency = resource.Table(config.IDEMPOTENCY_TABLE)

    def _get(self, table: Any, key: dict[str, str]) -> dict[str, Any] | None:
        item = table.get_item(Key=key).get("Item")
        return dict(item) if item else None

    def _scan(self, table: Any) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        response = table.scan()
        items.extend(response.get("Items", []))
        while "LastEvaluatedKey" in response:
            response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
            items.extend(response.get("Items", []))
        return [dict(item) for item in items]

    def get_user(self, user_id: str) -> dict[str, Any] | None:
        return self._get(self.users, {"userId": user_id})

    def list_users(self) -> list[dict[str, Any]]:
        return self._scan(self.users)

    def put_user(self, item: dict[str, Any]) -> None:
        self.users.put_item(Item=item)

    def get_ngo(self, ngo_id: str) -> dict[str, Any] | None:
        return self._get(self.ngos, {"ngoId": ngo_id})

    def list_ngos(self) -> list[dict[str, Any]]:
        return self._scan(self.ngos)

    def put_ngo(self, item: dict[str, Any]) -> None:
        self.ngos.put_item(Item=item)

    def get_donation(self, donation_id: str) -> dict[str, Any] | None:
        return self._get(self.donations, {"donationId": donation_id})

    def list_donations(self) -> list[dict[str, Any]]:
        return self._scan(self.donations)

    def put_donation(self, item: dict[str, Any]) -> None:
        self.donations.put_item(Item=item)

    def get_allocation(self, allocation_id: str) -> dict[str, Any] | None:
        return self._get(self.allocations, {"allocationId": allocation_id})

    def list_allocations(self) -> list[dict[str, Any]]:
        return self._scan(self.allocations)

    def put_allocation(self, item: dict[str, Any]) -> None:
        self.allocations.put_item(Item=item)

    def get_idempotency(self, key: str) -> dict[str, Any] | None:
        return self._get(self.idempotency, {"idempotencyKey": key})

    def put_idempotency(self, key: str, item: dict[str, Any]) -> None:
        payload = dict(item)
        payload["idempotencyKey"] = key
        self.idempotency.put_item(Item=payload)

    def is_empty(self) -> bool:
        return not self.list_users() and not self.list_ngos()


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


def seed_if_needed(store: Store) -> None:
    if not store.is_empty():
        return
    for user in seed_data.users():
        store.put_user(user)
    for ngo in seed_data.ngos():
        store.put_ngo(ngo)
    donations, allocations = seed_data.historical()
    for donation in donations:
        store.put_donation(donation)
    for allocation in allocations:
        store.put_allocation(allocation)
