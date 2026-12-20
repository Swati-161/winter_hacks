"""Road travel estimates used by matching."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from datetime import timedelta
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

import config  # noqa: E402
from app import handle_event  # noqa: E402
from services.travel import road_estimates  # noqa: E402
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402
from timeutil import isoformat, utcnow  # noqa: E402

DONOR = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "donor",
    "X-FeastForward-User-Id": "demo-donor-1",
}


def call(method: str, path: str, headers: dict, body: dict | None = None):
    response = handle_event(
        {
            "httpMethod": method,
            "path": path,
            "headers": headers,
            "body": json.dumps(body) if body is not None else None,
        }
    )
    return response["statusCode"], json.loads(response["body"])


class FakeMatrix:
    def __init__(self, entries=None, error: Exception | None = None) -> None:
        self.entries = entries
        self.error = error
        self.requests: list[dict] = []

    def calculate_route_matrix(self, **kwargs):
        self.requests.append(kwargs)
        if self.error:
            raise self.error
        return {"RouteMatrix": [self.entries], "ErrorCount": 0}


def donation_body(cooked_hours_ago: float = 0.1) -> dict:
    return {
        "donorName": "Travel Check",
        "eventType": "wedding",
        "foodItems": [{"name": "dal", "isVeg": True}],
        "plates": 20,
        "category": "cooked",
        "cookedAt": isoformat(utcnow() - timedelta(hours=cooked_hours_ago)),
        "storageCondition": "hot_held",
        "handlingHistory": {"keptCovered": True, "temperatureC": 64, "reheated": False, "notes": ""},
        "untouchedConfirmed": True,
        "imageKeys": [],
        "lat": 28.5708,
        "lng": 77.3260,
        "addressText": "Sector 18, Noida",
    }


class TravelEstimateTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        store = LocalStore(path=os.path.join(self.tmp.name, "data.json"), persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous = config.LOCATION_ROUTES_ENABLED
        config.LOCATION_ROUTES_ENABLED = True

    def tearDown(self) -> None:
        config.LOCATION_ROUTES_ENABLED = self.previous
        self.tmp.cleanup()

    def test_matrix_returns_road_distance_and_duration(self) -> None:
        client = FakeMatrix([{"Distance": 15901, "Duration": 1343}, {"Error": "NoRoute"}])
        estimates = road_estimates(
            (28.5708, 77.3260),
            {"ngo_01": (28.6139, 77.209), "ngo_02": (28.628, 77.241)},
            client=client,
        )
        self.assertEqual(estimates["ngo_01"]["source"], "location_service")
        self.assertAlmostEqual(estimates["ngo_01"]["distanceKm"], 15.901)
        self.assertAlmostEqual(estimates["ngo_01"]["etaMinutes"], 1343 / 60)
        self.assertEqual(estimates["ngo_02"]["source"], "haversine_fallback")
        self.assertEqual(client.requests[0]["Origins"], [{"Position": [77.3260, 28.5708]}])
        self.assertEqual(client.requests[0]["Destinations"][0], {"Position": [77.209, 28.6139]})

    def test_matrix_failure_uses_straight_line(self) -> None:
        client = FakeMatrix(error=RuntimeError("unavailable"))
        estimates = road_estimates((28.5708, 77.3260), {"ngo_01": (28.6139, 77.209)}, client=client)
        self.assertEqual(estimates["ngo_01"]["source"], "haversine_fallback")
        self.assertGreater(estimates["ngo_01"]["etaMinutes"], 0)

    def test_matching_stores_road_eta_on_allocation(self) -> None:
        def matrix(**kwargs):
            entries = [{"Distance": 5000, "Duration": 600} for _ in kwargs["Destinations"]]
            return {"RouteMatrix": [entries]}

        client = FakeMatrix()
        client.calculate_route_matrix = matrix
        with patch("services.travel._location_client", return_value=client):
            status, created = call("POST", "/donations", DONOR, donation_body())
        self.assertEqual(status, 202)
        allocations = [
            item for item in get_store().list_allocations() if item["donationId"] == created["donationId"]
        ]
        self.assertTrue(allocations)
        for allocation in allocations:
            self.assertEqual(allocation["routeEtaMinutes"], 10)
            self.assertIn("5.0 km", allocation["matchReason"])
            self.assertIn("ETA 10 min", allocation["matchReason"])

        _, events = call("GET", f"/donations/{created['donationId']}/agent-events", DONOR)
        messages = " ".join(item.get("reason", "") for item in events.get("items", []))
        self.assertIn("Amazon Location Service", messages)

    def test_matching_falls_back_when_location_service_fails(self) -> None:
        client = FakeMatrix(error=RuntimeError("unavailable"))
        with patch("services.travel._location_client", return_value=client):
            status, created = call("POST", "/donations", DONOR, donation_body())
        self.assertEqual(status, 202)
        _, detail = call("GET", f"/donations/{created['donationId']}", DONOR)
        self.assertTrue(detail["allocations"])
        _, events = call("GET", f"/donations/{created['donationId']}/agent-events", DONOR)
        messages = " ".join(item.get("reason", "") for item in events.get("items", []))
        self.assertIn("Straight-line travel estimates", messages)


if __name__ == "__main__":
    unittest.main()
