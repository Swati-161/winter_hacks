"""Phase 1 API loop tests using the in-memory local store."""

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

import config  # noqa: E402
from app import handle_event  # noqa: E402
from store import LocalStore, seed_if_needed, set_store  # noqa: E402
from timeutil import isoformat, utcnow  # noqa: E402


DONOR = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "donor",
    "X-FeastForward-User-Id": "demo-donor-1",
}
ADMIN = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "admin",
    "X-FeastForward-User-Id": "demo-admin-1",
}


def ngo_headers(user_id: str, ngo_id: str) -> dict[str, str]:
    return {
        "X-FeastForward-Demo": "true",
        "X-FeastForward-Role": "ngo",
        "X-FeastForward-User-Id": user_id,
        "X-FeastForward-Ngo-Id": ngo_id,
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


class Phase1Tests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)

    def test_health_and_config(self) -> None:
        status, payload = call("GET", "/health")
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        status, payload = call("GET", "/config")
        self.assertEqual(status, 200)
        self.assertEqual(payload["pollSeconds"], 10)
        self.assertTrue(payload["demoMode"])

    def test_estimate_formula(self) -> None:
        status, payload = call(
            "POST",
            "/estimate",
            DONOR,
            {
                "guestsInvited": 400,
                "guestsCateredFor": 400,
                "guestsAttended": 340,
                "eventType": "wedding",
                "totalPlatesPrepared": 480,
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["estimatedPlates"], 119)

    def test_donation_match_accept_flow(self) -> None:
        cooked_at = isoformat(utcnow() - timedelta(minutes=20))
        status, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Sharma Wedding",
                "eventType": "wedding",
                "foodItems": [
                    {"name": "dal makhani", "isVeg": True},
                    {"name": "jeera rice", "isVeg": True},
                ],
                "plates": 40,
                "category": "cooked",
                "cookedAt": cooked_at,
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True, "temperatureC": 64, "reheated": False, "notes": ""},
                "untouchedConfirmed": True,
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 202)
        donation_id = created["donationId"]
        self.assertEqual(created["status"], "pending")
        self.assertIsNotNone(created["safeUntil"])

        status, donation = call("GET", f"/donations/{donation_id}", DONOR)
        self.assertEqual(status, 200)
        self.assertIn(donation["status"], {"matched", "partially_matched"})
        self.assertGreaterEqual(len(donation["allocations"]), 1)

        allocation = donation["allocations"][0]
        ngo_id = allocation["ngoId"]
        _, personas_payload = call("GET", "/demo/personas")
        persona = next(item for item in personas_payload["items"] if item.get("ngoId") == ngo_id)
        headers = ngo_headers(persona["userId"], ngo_id)

        status, inbox = call("GET", "/allocations", headers, query="status=matched")
        self.assertEqual(status, 200)
        self.assertTrue(any(item["allocationId"] == allocation["allocationId"] for item in inbox["items"]))

        status, accepted = call("POST", f"/allocations/{allocation['allocationId']}/accept", headers, {})
        self.assertEqual(status, 200)
        self.assertEqual(accepted["status"], "accepted")

        status, stats = call("GET", "/stats", ADMIN)
        self.assertEqual(status, 200)
        self.assertGreaterEqual(stats["platesRescued"], 1)
        self.assertTrue(stats["estimatesAreApproximate"])

    def test_missing_safety_fields_need_review(self) -> None:
        status, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Incomplete Event",
                "eventType": "corporate",
                "foodItems": [{"name": "rice", "isVeg": True}],
                "plates": 10,
                "category": "cooked",
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True},
                "untouchedConfirmed": True,
                "lat": 28.57,
                "lng": 77.32,
                "addressText": "Noida",
            },
        )
        self.assertEqual(status, 202)
        self.assertEqual(created["status"], "needs_review")
        self.assertIn("cookedAt missing", created["reviewReasons"])

    def test_reject_replans_only_that_slice(self) -> None:
        cooked_at = isoformat(utcnow() - timedelta(minutes=10))
        _, created = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Large Wedding",
                "eventType": "wedding",
                "foodItems": [{"name": "paneer", "isVeg": True}],
                "plates": 90,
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
        self.assertGreaterEqual(len(donation["allocations"]), 1)
        first = donation["allocations"][0]
        _, personas_payload = call("GET", "/demo/personas")
        persona = next(item for item in personas_payload["items"] if item.get("ngoId") == first["ngoId"])
        status, rejected = call(
            "POST",
            f"/allocations/{first['allocationId']}/reject",
            ngo_headers(persona["userId"], first["ngoId"]),
            {"reason": "Storage already full tonight"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(rejected["allocation"]["status"], "rejected")
        self.assertTrue(rejected["replanQueued"])


if __name__ == "__main__":
    unittest.main()
