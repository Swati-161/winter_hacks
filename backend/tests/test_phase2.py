"""Phase 2 volunteer, delivery, notification, and audit tests."""

from __future__ import annotations

import json
import os
import sys
import unittest
from datetime import timedelta

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

from app import handle_event  # noqa: E402
from store import LocalStore, seed_if_needed, set_store  # noqa: E402
from timeutil import isoformat, utcnow  # noqa: E402

DONOR = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "donor",
    "X-FeastForward-User-Id": "demo-donor-1",
}


def call(method: str, path: str, headers: dict | None = None, body: dict | None = None, query: str = ""):
    event = {
        "httpMethod": method,
        "path": path,
        "rawPath": path,
        "rawQueryString": query,
        "headers": headers or {},
        "body": json.dumps(body) if body is not None else None,
        "isBase64Encoded": False,
    }
    result = handle_event(event)
    payload = json.loads(result["body"]) if result.get("body") else None
    return result["statusCode"], payload


class Phase2Tests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)

    def test_volunteer_delivery_loop(self) -> None:
        cooked_at = isoformat(utcnow() - timedelta(minutes=15))
        status, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Phase Two Wedding",
                "eventType": "wedding",
                "foodItems": [{"name": "khichdi", "isVeg": True}],
                "plates": 20,
                "category": "cooked",
                "cookedAt": cooked_at,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 202)
        donation_id = created["donationId"]
        _, donation = call("GET", f"/donations/{donation_id}", DONOR)
        allocation = donation["allocations"][0]
        _, personas = call("GET", "/demo/personas")
        ngo_persona = next(item for item in personas["items"] if item.get("ngoId") == allocation["ngoId"])
        ngo_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "ngo",
            "X-FeastForward-User-Id": ngo_persona["userId"],
            "X-FeastForward-Ngo-Id": allocation["ngoId"],
        }
        _, ngo_before = call("GET", f"/ngos/{allocation['ngoId']}", ngo_headers)
        self.assertEqual(ngo_before["reservedPlates"], allocation["allocatedPlates"])
        status, accepted = call("POST", f"/allocations/{allocation['allocationId']}/accept", ngo_headers, {})
        self.assertEqual(status, 200)
        self.assertEqual(accepted["status"], "accepted")
        self.assertIsNotNone(accepted["volunteerId"])

        volunteer_persona = next(item for item in personas["items"] if item.get("volunteerId") == accepted["volunteerId"])
        volunteer_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "volunteer",
            "X-FeastForward-User-Id": volunteer_persona["userId"],
        }
        status, profile = call("GET", "/volunteers/me", volunteer_headers)
        self.assertEqual(status, 200)
        self.assertEqual(profile["volunteerId"], accepted["volunteerId"])

        status, tasks = call("GET", "/volunteers/me/tasks", volunteer_headers)
        self.assertEqual(status, 200)
        self.assertTrue(any(item["allocationId"] == allocation["allocationId"] for item in tasks["items"]))

        status, task = call("POST", f"/allocations/{allocation['allocationId']}/volunteer-accept", volunteer_headers, {})
        self.assertEqual(status, 200)
        self.assertEqual(task["status"], "accepted")

        status, picked = call("POST", f"/allocations/{allocation['allocationId']}/pickup", volunteer_headers, {})
        self.assertEqual(status, 200)
        self.assertEqual(picked["status"], "picked_up")

        status, delivered = call(
            "POST",
            f"/allocations/{allocation['allocationId']}/deliver",
            ngo_headers,
            {"deliveredPlates": allocation["allocatedPlates"] - 2, "peopleFed": allocation["allocatedPlates"] - 3},
        )
        self.assertEqual(status, 200)
        self.assertEqual(delivered["status"], "delivered")
        self.assertEqual(delivered["donationDeliveredPlates"], allocation["allocatedPlates"] - 2)

        # The whole reservation is freed, but demand drops only by what arrived.
        _, ngo_after = call("GET", f"/ngos/{allocation['ngoId']}", ngo_headers)
        self.assertEqual(ngo_after["reservedPlates"], 0)
        self.assertEqual(ngo_after["demandPlates"], ngo_before["demandPlates"] - (allocation["allocatedPlates"] - 2))
        _, profile = call("GET", "/volunteers/me", volunteer_headers)
        self.assertEqual(profile["reservedPlates"], 0)

        status, notes = call("GET", "/notifications", volunteer_headers)
        self.assertEqual(status, 200)
        self.assertGreaterEqual(notes["unreadCount"], 1)
        notification_id = notes["items"][0]["notificationId"]
        status, read = call("PATCH", f"/notifications/{notification_id}", volunteer_headers, {"read": True})
        self.assertEqual(status, 200)
        self.assertIsNotNone(read["readAt"])

        status, events = call("GET", f"/donations/{donation_id}/agent-events", DONOR)
        self.assertEqual(status, 200)
        actions = {item["action"] for item in events["items"]}
        self.assertIn("assign", actions)
        self.assertIn("deliver", actions)

    def test_naive_timestamp_is_rejected(self) -> None:
        status, payload = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Naive Time",
                "eventType": "wedding",
                "foodItems": [{"name": "rice", "isVeg": True}],
                "plates": 10,
                "category": "cooked",
                "cookedAt": "2026-12-20T15:30:00",
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 400)
        self.assertEqual(payload["code"], "VALIDATION_ERROR")

    def test_future_cooked_at_is_rejected(self) -> None:
        cooked_at = isoformat(utcnow() + timedelta(hours=1))
        status, payload = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Future Cook",
                "eventType": "wedding",
                "foodItems": [{"name": "rice", "isVeg": True}],
                "plates": 10,
                "category": "cooked",
                "cookedAt": cooked_at,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 400)
        self.assertEqual(payload["code"], "VALIDATION_ERROR")

    def test_packaged_ambient_matches(self) -> None:
        expiry = isoformat(utcnow() + timedelta(hours=8))
        status, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Packaged Surplus",
                "eventType": "corporate",
                "foodItems": [{"name": "sealed snacks", "isVeg": True}],
                "plates": 20,
                "category": "packaged",
                "expiryDate": expiry,
                "storageCondition": "packaged_ambient",
                "handlingHistory": {"packageIntact": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 202)
        _, donation = call("GET", f"/donations/{created['donationId']}", DONOR)
        self.assertIn(donation["status"], {"matched", "partially_matched"})
        self.assertGreaterEqual(len(donation["allocations"]), 1)

    def test_picked_up_food_survives_deadline(self) -> None:
        cooked_at = isoformat(utcnow() - timedelta(minutes=15))
        _, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "In Transit",
                "eventType": "wedding",
                "foodItems": [{"name": "dal", "isVeg": True}],
                "plates": 12,
                "category": "cooked",
                "cookedAt": cooked_at,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        donation_id = created["donationId"]
        _, donation = call("GET", f"/donations/{donation_id}", DONOR)
        allocation = donation["allocations"][0]
        _, personas = call("GET", "/demo/personas")
        ngo_persona = next(item for item in personas["items"] if item.get("ngoId") == allocation["ngoId"])
        ngo_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "ngo",
            "X-FeastForward-User-Id": ngo_persona["userId"],
            "X-FeastForward-Ngo-Id": allocation["ngoId"],
        }
        _, accepted = call("POST", f"/allocations/{allocation['allocationId']}/accept", ngo_headers, {})
        volunteer_persona = next(item for item in personas["items"] if item.get("volunteerId") == accepted["volunteerId"])
        volunteer_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "volunteer",
            "X-FeastForward-User-Id": volunteer_persona["userId"],
        }
        call("POST", f"/allocations/{allocation['allocationId']}/volunteer-accept", volunteer_headers, {})
        call("POST", f"/allocations/{allocation['allocationId']}/pickup", volunteer_headers, {})

        from store import get_store

        store = get_store()
        past = isoformat(utcnow() - timedelta(minutes=1))
        live = store.get_donation(donation_id)
        live["safeUntil"] = past
        store.put_donation(live)
        live_allocation = store.get_allocation(allocation["allocationId"])
        live_allocation["safeUntil"] = past
        store.put_allocation(live_allocation)

        _, after = call("GET", f"/donations/{donation_id}", DONOR)
        self.assertEqual(after["allocations"][0]["status"], "picked_up")
        self.assertEqual(after["status"], "in_transit")

        status, delivered = call(
            "POST",
            f"/allocations/{allocation['allocationId']}/deliver",
            ngo_headers,
            {"deliveredPlates": allocation["allocatedPlates"], "peopleFed": allocation["allocatedPlates"]},
        )
        self.assertEqual(status, 200)
        self.assertEqual(delivered["status"], "delivered")

    def test_ngo_can_pick_up_when_no_volunteer(self) -> None:
        from store import get_store

        store = get_store()
        for volunteer in store.list_volunteers():
            volunteer["available"] = False
            store.put_volunteer(volunteer)

        cooked_at = isoformat(utcnow() - timedelta(minutes=15))
        _, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "No Volunteer",
                "eventType": "restaurant",
                "foodItems": [{"name": "roti", "isVeg": True}],
                "plates": 8,
                "category": "cooked",
                "cookedAt": cooked_at,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        _, donation = call("GET", f"/donations/{created['donationId']}", DONOR)
        allocation = donation["allocations"][0]
        _, personas = call("GET", "/demo/personas")
        ngo_persona = next(item for item in personas["items"] if item.get("ngoId") == allocation["ngoId"])
        ngo_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "ngo",
            "X-FeastForward-User-Id": ngo_persona["userId"],
            "X-FeastForward-Ngo-Id": allocation["ngoId"],
        }
        _, accepted = call("POST", f"/allocations/{allocation['allocationId']}/accept", ngo_headers, {})
        self.assertIsNone(accepted["volunteerId"])
        status, picked = call("POST", f"/allocations/{allocation['allocationId']}/pickup", ngo_headers, {})
        self.assertEqual(status, 200)
        self.assertEqual(picked["status"], "picked_up")
        status, delivered = call(
            "POST",
            f"/allocations/{allocation['allocationId']}/deliver",
            ngo_headers,
            {"deliveredPlates": allocation["allocatedPlates"], "peopleFed": 6},
        )
        self.assertEqual(status, 200)
        self.assertEqual(delivered["status"], "delivered")

    def test_stale_reservations_are_reconciled(self) -> None:
        from store import get_store, reconcile_reservations

        store = get_store()
        ngo = store.get_ngo("ngo_02")
        ngo["reservedPlates"] = 18
        store.put_ngo(ngo)
        volunteer = store.get_volunteer("vol_01")
        volunteer["reservedPlates"] = 12
        store.put_volunteer(volunteer)
        reconcile_reservations(store)
        self.assertEqual(store.get_ngo("ngo_02")["reservedPlates"], 0)
        self.assertEqual(store.get_volunteer("vol_01")["reservedPlates"], 0)


if __name__ == "__main__":
    unittest.main()
