"""Synthetic demo records for local development and first deploy."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from timeutil import isoformat, utcnow


def _ngo(
    ngo_id: str,
    name: str,
    lat: float,
    lng: float,
    address: str,
    capacity: int,
    demand: int,
    need: int,
    non_veg: bool,
    phone: str,
    reserved: int = 0,
) -> dict[str, Any]:
    return {
        "ngoId": ngo_id,
        "name": name,
        "lat": lat,
        "lng": lng,
        "addressText": address,
        "capacityPlates": capacity,
        "demandPlates": demand,
        "reservedPlates": reserved,
        "needLevel": need,
        "acceptsNonVeg": non_veg,
        "storageCapabilities": ["hot_held", "refrigerated", "room_temp"],
        "dietaryRestrictions": [],
        "active": True,
        "phone": phone,
        "updatedAt": isoformat(utcnow()),
        "version": 1,
    }


def users() -> list[dict[str, Any]]:
    return [
        {
            "userId": "demo-donor-1",
            "role": "donor",
            "displayName": "Sharma Wedding Desk",
            "email": None,
            "ngoId": None,
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-donor-2",
            "role": "donor",
            "displayName": "Lakeview Banquet Desk",
            "email": None,
            "ngoId": None,
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-1",
            "role": "ngo",
            "displayName": "Asha Community Kitchen",
            "email": None,
            "ngoId": "ngo_01",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-2",
            "role": "ngo",
            "displayName": "Yamuna Relief",
            "email": None,
            "ngoId": "ngo_02",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-3",
            "role": "ngo",
            "displayName": "Noida Night Shelter",
            "email": None,
            "ngoId": "ngo_03",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-4",
            "role": "ngo",
            "displayName": "Saket Hope Foundation",
            "email": None,
            "ngoId": "ngo_04",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-5",
            "role": "ngo",
            "displayName": "Karol Bagh Seva",
            "email": None,
            "ngoId": "ngo_05",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-6",
            "role": "ngo",
            "displayName": "Mayur Vihar Meals",
            "email": None,
            "ngoId": "ngo_06",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-7",
            "role": "ngo",
            "displayName": "Ghaziabad Community Table",
            "email": None,
            "ngoId": "ngo_07",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-ngo-8",
            "role": "ngo",
            "displayName": "Dwarka Food Bank",
            "email": None,
            "ngoId": "ngo_08",
            "volunteerId": None,
            "active": True,
        },
        {
            "userId": "demo-volunteer-1",
            "role": "volunteer",
            "displayName": "Volunteer Riya",
            "email": None,
            "ngoId": None,
            "volunteerId": "vol_01",
            "active": True,
        },
        {
            "userId": "demo-volunteer-2",
            "role": "volunteer",
            "displayName": "Volunteer Aman",
            "email": None,
            "ngoId": None,
            "volunteerId": "vol_02",
            "active": True,
        },
        {
            "userId": "demo-volunteer-3",
            "role": "volunteer",
            "displayName": "Volunteer Kabir",
            "email": None,
            "ngoId": None,
            "volunteerId": "vol_03",
            "active": True,
        },
        {
            "userId": "demo-volunteer-4",
            "role": "volunteer",
            "displayName": "Volunteer Meera",
            "email": None,
            "ngoId": None,
            "volunteerId": "vol_04",
            "active": True,
        },
        {
            "userId": "demo-admin-1",
            "role": "admin",
            "displayName": "Rescue Command",
            "email": None,
            "ngoId": None,
            "volunteerId": None,
            "active": True,
        },
    ]


def ngos() -> list[dict[str, Any]]:
    return [
        _ngo("ngo_01", "Asha Community Kitchen", 28.6139, 77.2090, "Connaught Place, New Delhi", 300, 300, 3, True, "9999900001"),
        _ngo("ngo_02", "Yamuna Relief", 28.6280, 77.2410, "ITO, New Delhi", 250, 250, 3, False, "9999900002"),
        _ngo("ngo_03", "Noida Night Shelter", 28.5708, 77.3260, "Sector 18, Noida", 220, 220, 2, True, "9999900003"),
        _ngo("ngo_04", "Saket Hope Foundation", 28.5245, 77.2066, "Saket, New Delhi", 200, 200, 2, True, "9999900004"),
        _ngo("ngo_05", "Karol Bagh Seva", 28.6517, 77.1906, "Karol Bagh, New Delhi", 240, 240, 3, False, "9999900005"),
        _ngo("ngo_06", "Mayur Vihar Meals", 28.6090, 77.2950, "Mayur Vihar, New Delhi", 150, 150, 1, True, "9999900006"),
        _ngo("ngo_07", "Ghaziabad Community Table", 28.6692, 77.4538, "Indirapuram, Ghaziabad", 180, 180, 2, True, "9999900007"),
        _ngo("ngo_08", "Dwarka Food Bank", 28.5921, 77.0460, "Dwarka, New Delhi", 260, 260, 1, False, "9999900008"),
    ]


# Values used by the first seed. Existing records are raised by the difference once.
PREVIOUS_SEED_LIMITS = {
    "ngo_01": {"capacityPlates": 120, "demandPlates": 90},
    "ngo_02": {"capacityPlates": 80, "demandPlates": 70},
    "ngo_03": {"capacityPlates": 60, "demandPlates": 55},
    "ngo_04": {"capacityPlates": 100, "demandPlates": 40},
    "ngo_05": {"capacityPlates": 70, "demandPlates": 65},
    "ngo_06": {"capacityPlates": 50, "demandPlates": 30},
    "ngo_07": {"capacityPlates": 90, "demandPlates": 50},
    "ngo_08": {"capacityPlates": 110, "demandPlates": 45},
}


def volunteers() -> list[dict[str, Any]]:
    now = utcnow()
    start = isoformat(now.replace(hour=0, minute=0, second=0, microsecond=0))
    end = isoformat(now.replace(hour=23, minute=59, second=0, microsecond=0))
    records = [
        ("vol_01", "Riya", 28.6200, 77.2100, 80),
        ("vol_02", "Aman", 28.5800, 77.3200, 60),
        ("vol_03", "Kabir", 28.6100, 77.2300, 100),
        ("vol_04", "Meera", 28.5350, 77.2500, 50),
    ]
    items = []
    for volunteer_id, name, lat, lng, capacity in records:
        items.append(
            {
                "volunteerId": volunteer_id,
                "name": name,
                "lat": lat,
                "lng": lng,
                "available": True,
                "vehicleCapacityPlates": capacity,
                "reservedPlates": 0,
                "availabilityStart": start,
                "availabilityEnd": end,
                "active": True,
                "version": 1,
            }
        )
    return items


def historical() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    now = utcnow()
    donations: list[dict[str, Any]] = []
    allocations: list[dict[str, Any]] = []
    samples = [
        ("dnr_hist_1", "alc_hist_1", "demo-donor-2", "Lakeview Banquet", "ngo_01", 40, 38, 6),
        ("dnr_hist_2", "alc_hist_2", "demo-donor-1", "Mehra Reception", "ngo_03", 30, 28, 5),
        ("dnr_hist_3", "alc_hist_3", "demo-donor-2", "Tech Park Lunch", "ngo_04", 50, 47, 4),
        ("dnr_hist_4", "alc_hist_4", "demo-donor-1", "City Festival", "ngo_02", 25, 25, 3),
        ("dnr_hist_5", "alc_hist_5", "demo-donor-2", "Green Plate Cafe", "ngo_06", 20, 18, 2),
        ("dnr_hist_6", "alc_hist_6", "demo-donor-1", "Kapoor Anniversary", "ngo_05", 45, 42, 1),
    ]
    for donation_id, allocation_id, donor_id, donor_name, ngo_id, plates, people, hours_ago in samples:
        created = now - timedelta(hours=hours_ago + 1)
        matched = created + timedelta(minutes=3)
        accepted = matched + timedelta(minutes=4)
        delivered = now - timedelta(hours=hours_ago)
        donations.append(
            {
                "donationId": donation_id,
                "donorId": donor_id,
                "donorName": donor_name,
                "eventType": "wedding" if "Banquet" in donor_name or "Reception" in donor_name or "Anniversary" in donor_name else "corporate",
                "foodItems": [{"name": "veg pulao", "isVeg": True}],
                "plates": plates,
                "allocatedPlates": plates,
                "deliveredPlates": plates,
                "category": "cooked",
                "cookedAt": isoformat(created - timedelta(hours=1)),
                "expiryDate": None,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True, "temperatureC": 62, "reheated": False, "notes": ""},
                "untouchedConfirmed": True,
                "imageKeys": [],
                "safetyReviewStatus": "approved",
                "safeUntil": isoformat(created + timedelta(hours=3)),
                "createdAt": isoformat(created),
                "matchedAt": isoformat(matched),
                "acceptedAt": isoformat(accepted),
                "pickedUpAt": isoformat(accepted + timedelta(minutes=20)),
                "deliveredAt": isoformat(delivered),
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
                "status": "delivered",
                "matchReason": "Seeded historical rescue.",
                "matchSource": "greedy_fallback",
                "triedNgoIds": [],
                "rejections": [],
                "peopleFed": people,
                "containsNonVeg": False,
                "agentLog": [
                    {
                        "at": isoformat(matched),
                        "action": "assign",
                        "ngoId": ngo_id,
                        "reason": "Seeded historical match.",
                    }
                ],
                "version": 1,
            }
        )
        allocations.append(
            {
                "allocationId": allocation_id,
                "donationId": donation_id,
                "ngoId": ngo_id,
                "volunteerId": None,
                "allocatedPlates": plates,
                "deliveredPlates": plates,
                "peopleFed": people,
                "status": "delivered",
                "matchReason": "Seeded historical rescue.",
                "routeEtaMinutes": 18,
                "safeUntil": isoformat(created + timedelta(hours=3)),
                "matchedAt": isoformat(matched),
                "responseDeadline": isoformat(matched + timedelta(minutes=15)),
                "acceptedAt": isoformat(accepted),
                "pickedUpAt": isoformat(accepted + timedelta(minutes=20)),
                "deliveredAt": isoformat(delivered),
                "rejectionReason": None,
                "createdAt": isoformat(matched),
                "version": 1,
            }
        )
    return donations, allocations
