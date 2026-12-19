"""Distance and travel-time helpers. Haversine is the labelled offline fallback."""

from __future__ import annotations

import math

import config


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    radius = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * radius * math.asin(math.sqrt(a))


def travel_minutes(distance_km: float) -> float:
    speed = max(config.AVG_SPEED_KMPH, 1.0)
    return (distance_km / speed) * 60.0
