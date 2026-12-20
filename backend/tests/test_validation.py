"""Invalid request values return validation errors, and saved data stays valid."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from datetime import timedelta

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"
os.environ["LOCATION_ROUTES_ENABLED"] = "false"

from app import handle_event  # noqa: E402
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402
from timeutil import isoformat, utcnow  # noqa: E402

DONOR = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "donor",
    "X-FeastForward-User-Id": "demo-donor-1",
}
NGO = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "ngo",
    "X-FeastForward-User-Id": "demo-ngo-1",
    "X-FeastForward-Ngo-Id": "ngo_01",
}
VOLUNTEER = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "volunteer",
    "X-FeastForward-User-Id": "demo-volunteer-1",
}


def call(method, path, headers, body=None, query=""):
    event = {
        "httpMethod": method,
        "path": path,
        "rawPath": path,
        "rawQueryString": query,
        "headers": headers,
        "body": json.dumps(body) if body is not None else None,
    }
    result = handle_event(event)
    return result["statusCode"], json.loads(result["body"]) if result.get("body") else None


def donation(**changes):
    body = {
        "donorName": "Validation Check",
        "eventType": "wedding",
        "foodItems": [{"name": "dal", "isVeg": True}],
        "plates": 10,
        "category": "cooked",
        "cookedAt": isoformat(utcnow() - timedelta(minutes=20)),
        "storageCondition": "hot_held",
        "handlingHistory": {"keptCovered": True},
        "untouchedConfirmed": True,
        "imageKeys": [],
        "lat": 28.5708,
        "lng": 77.3260,
        "addressText": "Sector 18, Noida",
    }
    body.update(changes)
    return body


class ValidationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        store = LocalStore(path=os.path.join(self.tmp.name, "data.json"), persist=False)
        seed_if_needed(store)
        set_store(store)

    def tearDown(self):
        self.tmp.cleanup()

    def test_invalid_pagination_returns_400(self):
        for path, query in [
            ("/donations", "limit=abc"),
            ("/donations", "cursor=abc"),
            ("/donations", "limit=-1"),
            ("/donations", "limit=0"),
            ("/donations", "cursor=-5"),
            ("/allocations", "limit=abc"),
            ("/notifications", "cursor=abc"),
        ]:
            with self.subTest(path=path, query=query):
                status, payload = call("GET", path, DONOR, query=query)
                self.assertEqual(status, 400)
                self.assertEqual(payload["code"], "VALIDATION_ERROR")
        status, payload = call("GET", "/donations", DONOR, query="limit=2")
        self.assertEqual(status, 200)
        self.assertLessEqual(len(payload["items"]), 2)

    def test_invalid_donation_fields_return_400(self):
        cases = [
            {"donorName": 123},
            {"cookedAt": 123},
            {"handlingHistory": "covered"},
            {"handlingHistory": {"keptCovered": "yes"}},
            {"foodItems": [{"name": "chicken", "isVeg": "false"}]},
            {"plates": True},
            {"lat": 999},
            {"lng": -999},
            {"imageKeys": "abc"},
            {"addressText": 5},
        ]
        for changes in cases:
            with self.subTest(changes=changes):
                status, payload = call("POST", "/donations", DONOR, donation(**changes))
                self.assertEqual(status, 400, payload)
                self.assertEqual(payload["code"], "VALIDATION_ERROR")

    def test_non_veg_string_is_not_treated_as_veg(self):
        status, _ = call("POST", "/donations", DONOR, donation(foodItems=[{"name": "chicken", "isVeg": False}]))
        self.assertEqual(status, 202)
        stored = [item for item in get_store().list_donations() if item["donorName"] == "Validation Check"][-1]
        self.assertTrue(stored["containsNonVeg"])

    def test_invalid_profile_updates_return_400(self):
        _, ngo = call("GET", "/ngos/ngo_01", NGO)
        for changes in [
            {"version": "abc", "demandPlates": 10},
            {"version": ngo["version"], "capacityPlates": "abc"},
            {"version": ngo["version"], "demandPlates": -10},
            {"version": ngo["version"], "acceptsNonVeg": "no"},
            {"version": ngo["version"], "storageCapabilities": "hot_held"},
            {"version": ngo["version"], "needLevel": 9},
        ]:
            with self.subTest(changes=changes):
                status, payload = call("PATCH", "/ngos/ngo_01", NGO, changes)
                self.assertEqual(status, 400, payload)
        _, unchanged = call("GET", "/ngos/ngo_01", NGO)
        self.assertEqual(unchanged["demandPlates"], ngo["demandPlates"])

        _, volunteer = call("GET", "/volunteers/me", VOLUNTEER)
        for changes in [
            {"version": "abc", "available": True},
            {"version": volunteer["version"], "vehicleCapacityPlates": "abc"},
            {"version": volunteer["version"], "lat": "abc"},
            {"version": volunteer["version"], "lng": 500},
            {"version": volunteer["version"], "available": "false"},
            {"version": volunteer["version"], "availabilityStart": "bad"},
        ]:
            with self.subTest(changes=changes):
                status, payload = call("PATCH", "/volunteers/me", VOLUNTEER, changes)
                self.assertEqual(status, 400, payload)
        _, unchanged = call("GET", "/volunteers/me", VOLUNTEER)
        self.assertEqual(unchanged["lat"], volunteer["lat"])

    def test_invalid_estimate_inputs_return_400(self):
        for body in [
            {"eventType": "wedding", "guestsAttended": 100, "guestsCateredFor": "abc"},
            {"eventType": "wedding", "guestsAttended": 100, "totalPlatesPrepared": "abc"},
            {"eventType": "wedding", "guestsAttended": True},
        ]:
            with self.subTest(body=body):
                status, payload = call("POST", "/estimate", DONOR, body)
                self.assertEqual(status, 400, payload)

    def test_same_idempotency_key_from_two_users_is_independent(self):
        headers = {**DONOR, "Idempotency-Key": "shared-key"}
        body = donation(donorName="First donor")
        status, first = call("POST", "/donations", headers, body)
        self.assertEqual(status, 202)
        status, replay = call("POST", "/donations", headers, body)
        self.assertEqual(status, 202)
        self.assertEqual(replay["donationId"], first["donationId"])

        other = {**headers, "X-FeastForward-User-Id": "demo-donor-2"}
        status, second = call("POST", "/donations", other, body)
        self.assertEqual(status, 202, second)
        self.assertNotEqual(second["donationId"], first["donationId"])
        self.assertEqual(get_store().get_donation(second["donationId"])["donorId"], "demo-donor-2")


if __name__ == "__main__":
    unittest.main()
