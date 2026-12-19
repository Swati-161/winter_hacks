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


if __name__ == "__main__":
    unittest.main()
