"""Amazon Location Service road routes and the straight-line fallback."""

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
from services import routes  # noqa: E402
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402
from timeutil import isoformat, utcnow  # noqa: E402

ADMIN = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "admin",
    "X-FeastForward-User-Id": "demo-admin-1",
}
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


def leg(points: list[list[float]], seconds: float) -> dict:
    return {
        "Geometry": {"LineString": points},
        "VehicleLegDetails": {"Summary": {"Overview": {"Duration": seconds}}},
    }


class FakeRoutes:
    def __init__(self, response=None, error: Exception | None = None) -> None:
        self.response = response
        self.error = error
        self.requests: list[dict] = []

    def calculate_routes(self, **kwargs):
        self.requests.append(kwargs)
        if self.error:
            raise self.error
        return self.response


class RoadRouteTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        store = LocalStore(path=os.path.join(self.tmp.name, "data.json"), persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous = config.LOCATION_ROUTES_ENABLED
        config.LOCATION_ROUTES_ENABLED = True

        status, donation = call(
            "POST",
            "/donations",
            DONOR,
            {
                "donorName": "Route Check",
                "eventType": "wedding",
                "foodItems": [{"name": "dal", "isVeg": True}],
                "plates": 20,
                "category": "cooked",
                "cookedAt": isoformat(utcnow() - timedelta(minutes=20)),
                "storageCondition": "hot_held",
                "handlingHistory": {"keptCovered": True, "temperatureC": 64, "reheated": False, "notes": ""},
                "untouchedConfirmed": True,
                "imageKeys": [],
                "lat": 28.5708,
                "lng": 77.3260,
                "addressText": "Sector 18, Noida",
            },
        )
        self.assertEqual(status, 202)
        _, detail = call("GET", f"/donations/{donation['donationId']}", DONOR)
        self.allocation = detail["allocations"][0]

    def tearDown(self) -> None:
        config.LOCATION_ROUTES_ENABLED = self.previous
        self.tmp.cleanup()

    def test_route_uses_location_service_road_geometry(self) -> None:
        road = [[77.3260, 28.5708], [77.31, 28.58], [77.29, 28.60], [77.209, 28.6139]]
        client = FakeRoutes({"Routes": [{"Legs": [leg(road, 1343)]}]})
        stored = get_store().get_allocation(self.allocation["allocationId"])
        stored["volunteerId"] = None
        get_store().put_allocation(stored)

        with patch("services.routes._location_client", return_value=client):
            status, route = call("GET", f"/routes/{self.allocation['allocationId']}", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(route["source"], "location_service")
        self.assertEqual(route["geometry"]["coordinates"], road)
        self.assertEqual(route["etaMinutes"], 22)
        self.assertEqual(client.requests[0]["Origin"], [77.3260, 28.5708])
        self.assertNotIn("Waypoints", client.requests[0])
        ngo = get_store().get_ngo(self.allocation["ngoId"])
        self.assertEqual(client.requests[0]["Destination"], [ngo["lng"], ngo["lat"]])

    def test_assigned_volunteer_travel_to_pickup_is_included(self) -> None:
        stored = get_store().get_allocation(self.allocation["allocationId"])
        stored["volunteerId"] = "vol_01"
        get_store().put_allocation(stored)
        volunteer = get_store().get_volunteer("vol_01")
        to_pickup = [[volunteer["lng"], volunteer["lat"]], [77.3260, 28.5708]]
        delivery = [[77.3260, 28.5708], [77.30, 28.59], [77.209, 28.6139]]
        client = FakeRoutes({"Routes": [{"Legs": [leg(to_pickup, 300), leg(delivery, 900)]}]})

        with patch("services.routes._location_client", return_value=client):
            status, route = call("GET", f"/routes/{self.allocation['allocationId']}", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(route["source"], "location_service")
        self.assertEqual(route["geometry"]["coordinates"], delivery)
        self.assertEqual(route["etaMinutes"], 20)
        self.assertEqual(client.requests[0]["Origin"], [volunteer["lng"], volunteer["lat"]])
        self.assertEqual(client.requests[0]["Waypoints"], [{"Position": [77.3260, 28.5708]}])

    def test_location_service_error_returns_straight_line(self) -> None:
        client = FakeRoutes(error=RuntimeError("unavailable"))
        with patch("services.routes._location_client", return_value=client):
            status, route = call("GET", f"/routes/{self.allocation['allocationId']}", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(route["source"], "haversine_fallback")
        self.assertEqual(len(route["geometry"]["coordinates"]), 2)

    def test_empty_location_response_returns_straight_line(self) -> None:
        client = FakeRoutes({"Routes": []})
        with patch("services.routes._location_client", return_value=client):
            status, route = call("GET", f"/routes/{self.allocation['allocationId']}", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(route["source"], "haversine_fallback")

    def test_config_reports_maps_enabled(self) -> None:
        _, payload = call("GET", "/config", {})
        self.assertTrue(payload["mapsEnabled"])
        config.LOCATION_ROUTES_ENABLED = False
        _, payload = call("GET", "/config", {})
        self.assertFalse(payload["mapsEnabled"])

    def test_road_route_rejects_missing_geometry(self) -> None:
        client = FakeRoutes({"Routes": [{"Legs": [leg([], 10)]}]})
        with self.assertRaises(ValueError):
            routes.road_route((77.3, 28.5), (77.2, 28.6), None, client=client)


if __name__ == "__main__":
    unittest.main()
