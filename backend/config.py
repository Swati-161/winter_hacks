"""Central configuration. All operational values come from environment variables."""

from __future__ import annotations

import json
import os
from typing import Any


def _str(name: str, default: str) -> str:
    value = os.environ.get(name)
    return default if value is None or value == "" else value


def _int(name: str, default: int) -> int:
    return int(_str(name, str(default)))


def _float(name: str, default: float) -> float:
    return float(_str(name, str(default)))


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _json(name: str, default: Any) -> Any:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return json.loads(raw)


AWS_REGION = _str("AWS_REGION", "ap-south-1")
LOCATION_ROUTES_ENABLED = _bool("LOCATION_ROUTES_ENABLED", True)
LOCATION_TIMEOUT_SECONDS = _float("LOCATION_TIMEOUT_SECONDS", 4)
BEDROCK_MODEL_ID = _str("BEDROCK_MODEL_ID", "")
BEDROCK_TIMEOUT_SECONDS = _float("BEDROCK_TIMEOUT_SECONDS", 8)
DEMO_MODE = _bool("DEMO_MODE", True)
STORAGE = _str("STORAGE", "local")
LOCAL_DATA_PATH = _str("LOCAL_DATA_PATH", os.path.join(os.path.dirname(__file__), ".local-data.json"))

USERS_TABLE = _str("USERS_TABLE", "feastforward-users")
NGOS_TABLE = _str("NGOS_TABLE", "feastforward-ngos")
DONATIONS_TABLE = _str("DONATIONS_TABLE", "feastforward-donations")
ALLOCATIONS_TABLE = _str("ALLOCATIONS_TABLE", "feastforward-allocations")
IDEMPOTENCY_TABLE = _str("IDEMPOTENCY_TABLE", "feastforward-idempotency")
VOLUNTEERS_TABLE = _str("VOLUNTEERS_TABLE", "feastforward-volunteers")
NOTIFICATIONS_TABLE = _str("NOTIFICATIONS_TABLE", "feastforward-notifications")
AGENT_EVENTS_TABLE = _str("AGENT_EVENTS_TABLE", "feastforward-agent-events")
REGISTRATION_REQUESTS_TABLE = _str("REGISTRATION_REQUESTS_TABLE", "feastforward-registration-requests")

COGNITO_USER_POOL_ID = _str("COGNITO_USER_POOL_ID", "")
COGNITO_CLIENT_ID = _str("COGNITO_CLIENT_ID", "")

UPLOAD_BUCKET = _str("UPLOAD_BUCKET", "")
UPLOAD_MAX_BYTES = _int("UPLOAD_MAX_BYTES", 5 * 1024 * 1024)
UPLOAD_URL_EXPIRES_SECONDS = _int("UPLOAD_URL_EXPIRES_SECONDS", 300)
UPLOAD_SIGNING_SECRET = _str("UPLOAD_SIGNING_SECRET", "feastforward-local-upload")
LOCAL_UPLOAD_DIR = _str("LOCAL_UPLOAD_DIR", os.path.join(os.path.dirname(__file__), ".local-uploads"))
LOCAL_API_BASE_URL = _str("LOCAL_API_BASE_URL", "http://127.0.0.1:3000").rstrip("/")

SEED_CITY_NAME = _str("SEED_CITY", "Delhi")
SEED_CITY_LAT = _float("SEED_CITY_LAT", 28.6139)
SEED_CITY_LNG = _float("SEED_CITY_LNG", 77.2090)

WARNING_MINUTES = _int("WARNING_MINUTES", 30)
SAFETY_BUFFER_MINUTES = _int("SAFETY_BUFFER_MINUTES", 30)
MAX_RADIUS_KM = _float("MAX_RADIUS_KM", 15)
AVG_SPEED_KMPH = _float("AVG_SPEED_KMPH", 20)
MIN_CAPACITY_FILL = _float("MIN_CAPACITY_FILL", 0.5)
W_DIST = _float("W_DIST", 0.4)
W_NEED = _float("W_NEED", 0.35)
W_FIT = _float("W_FIT", 0.25)
RESPONSE_TIMEOUT_MINUTES = _int("RESPONSE_TIMEOUT_MINUTES", 2 if DEMO_MODE else 15)
POLL_SECONDS = _int("POLL_SECONDS", 10)
PICKUP_LEAD_MINUTES = _int("PICKUP_LEAD_MINUTES", 10)
UNLOAD_MINUTES = _int("UNLOAD_MINUTES", 10)

PLATES_PER_GUEST = _float("PLATES_PER_GUEST", 1.2)
LEFTOVER_RATE = _json(
    "LEFTOVER_RATE",
    {
        "wedding": 0.15,
        "corporate": 0.10,
        "festival": 0.12,
        "restaurant": 0.08,
        "other": 0.10,
    },
)
NO_SHOW_WASTE_RATE = _float("NO_SHOW_WASTE_RATE", 0.8)
KG_PER_PLATE = _float("KG_PER_PLATE", 0.4)
CO2E_PER_KG_FOOD = _float("CO2E_PER_KG_FOOD", 2.5)

COOKED_WINDOW_HOURS = _json(
    "COOKED_WINDOW_HOURS",
    {
        "hot_held": 4,
        "room_temp": 2,
        "refrigerated": 24,
    },
)

CORS_ORIGINS = [
    origin.strip()
    for origin in _str(
        "CORS_ORIGINS",
        "http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,https://main.d8tl2bvi8vodt.amplifyapp.com",
    ).split(",")
    if origin.strip()
]

EVENT_TYPES = ["wedding", "corporate", "festival", "restaurant", "other"]
STORAGE_CONDITIONS = [
    "hot_held",
    "room_temp",
    "refrigerated",
    "frozen",
    "packaged_ambient",
    "packaged_refrigerated",
]
FOOD_CATEGORIES = ["cooked", "packaged"]
ROLES = ["donor", "ngo", "volunteer", "admin"]
ACTIVE_ALLOCATION_STATUSES = {"matched", "accepted", "picked_up", "delivered"}
OPEN_ALLOCATION_STATUSES = {"matched", "accepted", "picked_up"}
AGENT_LOG_LIMIT = 20


def public_config() -> dict[str, Any]:
    return {
        "warningMinutes": WARNING_MINUTES,
        "safetyBufferMinutes": SAFETY_BUFFER_MINUTES,
        "maxRadiusKm": MAX_RADIUS_KM,
        "pollSeconds": POLL_SECONDS,
        "responseTimeoutMinutes": RESPONSE_TIMEOUT_MINUTES,
        "platesPerGuest": PLATES_PER_GUEST,
        "leftoverRate": LEFTOVER_RATE,
        "noShowWasteRate": NO_SHOW_WASTE_RATE,
        "kgPerPlate": KG_PER_PLATE,
        "co2ePerKgFood": CO2E_PER_KG_FOOD,
        "seedCity": {
            "name": SEED_CITY_NAME,
            "lat": SEED_CITY_LAT,
            "lng": SEED_CITY_LNG,
        },
        "eventTypes": EVENT_TYPES,
        "storageConditions": STORAGE_CONDITIONS,
        "demoMode": DEMO_MODE,
        "mapsEnabled": LOCATION_ROUTES_ENABLED,
        "aiParseEnabled": bool(BEDROCK_MODEL_ID),
        "uploadsEnabled": bool(UPLOAD_BUCKET) or STORAGE != "dynamodb",
    }
