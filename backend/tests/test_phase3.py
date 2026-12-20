"""Command centre and route fallback endpoints."""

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
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402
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


def call(method: str, path: str, headers: dict | None = None, body: dict | None = None):
    event = {
        "httpMethod": method,
        "path": path,
        "rawPath": path,
        "rawQueryString": "",
        "headers": headers or {},
        "body": json.dumps(body) if body is not None else None,
        "isBase64Encoded": False,
    }
    result = handle_event(event)
    payload = json.loads(result["body"]) if result.get("body") else None
    return result["statusCode"], payload


def create_donation(plates: int = 20) -> dict:
    cooked_at = isoformat(utcnow() - timedelta(minutes=15))
    status, created = call(
        "POST",
        "/donations",
        DONOR,
        {
            "donorName": "Route Check",
            "eventType": "wedding",
            "foodItems": [{"name": "rice", "isVeg": True}],
            "plates": plates,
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
    assert status == 202, created
    _, donation = call("GET", f"/donations/{created['donationId']}", DONOR)
    return donation


class Phase3Tests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)

    def test_command_centre_is_admin_only_and_matches_contract_shape(self) -> None:
        donation = create_donation()
        status, denied = call("GET", "/command-centre", DONOR)
        self.assertEqual(status, 403)
        self.assertEqual(denied["code"], "FORBIDDEN")

        status, payload = call("GET", "/command-centre", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(
            set(payload),
            {"serverTime", "donations", "ngos", "volunteers", "allocations", "alerts"},
        )
        listed = next(item for item in payload["donations"] if item["donationId"] == donation["donationId"])
        self.assertEqual(
            set(listed),
            {"donationId", "lat", "lng", "status", "plates", "safeUntil"},
        )
        self.assertEqual(len(payload["ngos"]), 8)
        self.assertEqual(
            set(payload["ngos"][0]),
            {"ngoId", "ngoName", "lat", "lng", "needLevel", "availableCapacityPlates"},
        )
        self.assertTrue(payload["ngos"][0]["ngoName"])
        self.assertEqual(len(payload["volunteers"]), 4)
        self.assertEqual(set(payload["volunteers"][0]), {"volunteerId", "volunteerName", "lat", "lng", "available"})
        self.assertTrue(payload["volunteers"][0]["volunteerName"])
        allocation = next(item for item in payload["allocations"] if item["donationId"] == donation["donationId"])
        self.assertEqual(
            set(allocation),
            {"allocationId", "donationId", "ngoId", "volunteerId", "allocatedPlates", "status"},
        )

    def test_command_centre_reports_deadline_alert(self) -> None:
        donation = create_donation()
        stored = get_store().get_donation(donation["donationId"])
        stored["safeUntil"] = isoformat(utcnow() + timedelta(minutes=20))
        get_store().put_donation(stored)

        _, payload = call("GET", "/command-centre", ADMIN)
        alert = next(item for item in payload["alerts"] if item["donationId"] == donation["donationId"])
        self.assertEqual(alert["kind"], "deadline")
        self.assertIn("minutes remaining", alert["message"])

    def test_route_uses_straight_line_fallback(self) -> None:
        import config

        previous = config.LOCATION_ROUTES_ENABLED
        config.LOCATION_ROUTES_ENABLED = False
        self.addCleanup(setattr, config, "LOCATION_ROUTES_ENABLED", previous)
        donation = create_donation()
        allocation = donation["allocations"][0]
        status, route = call("GET", f"/routes/{allocation['allocationId']}", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(route["source"], "haversine_fallback")
        self.assertEqual(route["geometry"]["type"], "LineString")
        self.assertEqual([stop["kind"] for stop in route["stops"]], ["pickup", "dropoff"])
        self.assertEqual(route["stops"][0]["allocationId"], allocation["allocationId"])
        self.assertEqual(route["stops"][0]["lat"], 28.5708)
        self.assertEqual(route["stops"][0]["lng"], 77.3260)
        ngo = get_store().get_ngo(allocation["ngoId"])
        self.assertEqual(route["stops"][1]["lat"], ngo["lat"])
        self.assertEqual(
            route["geometry"]["coordinates"],
            [[77.3260, 28.5708], [ngo["lng"], ngo["lat"]]],
        )
        self.assertIsInstance(route["etaMinutes"], int)

        ngo_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "ngo",
            "X-FeastForward-User-Id": f"demo-ngo-{allocation['ngoId'].split('_')[1].lstrip('0')}",
            "X-FeastForward-Ngo-Id": allocation["ngoId"],
        }
        status, ngo_route = call("GET", f"/routes/{allocation['allocationId']}", ngo_headers)
        self.assertEqual(status, 200)
        self.assertEqual(ngo_route["routeId"], route["routeId"])

        status, donor_route = call("GET", f"/routes/{allocation['allocationId']}", DONOR)
        self.assertEqual(status, 200)
        self.assertEqual(donor_route["routeId"], route["routeId"])
        self.assertIn("volunteerLocation", donor_route)

        other_donor = {**DONOR, "X-FeastForward-User-Id": "demo-donor-2"}
        status, hidden = call("GET", f"/routes/{allocation['allocationId']}", other_donor)
        self.assertEqual(status, 404)
        self.assertEqual(hidden["code"], "NOT_FOUND")

        status, missing = call("GET", "/routes/alc_missing", ADMIN)
        self.assertEqual(status, 404)
        self.assertEqual(missing["code"], "NOT_FOUND")

    def test_route_can_be_loaded_by_task_id(self) -> None:
        donation = create_donation()
        allocation = get_store().get_allocation(donation["allocations"][0]["allocationId"])
        task_id = allocation["allocationId"].replace("alc", "tsk", 1)
        allocation["taskId"] = task_id
        allocation["volunteerId"] = "vol_01"
        get_store().put_allocation(allocation)

        volunteer_headers = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "volunteer",
            "X-FeastForward-User-Id": "demo-volunteer-1",
        }
        status, route = call("GET", f"/routes/{task_id}", volunteer_headers)
        self.assertEqual(status, 200)
        self.assertEqual(route["routeId"], task_id)
        self.assertEqual(route["volunteerId"], "vol_01")

        other_volunteer = {
            "X-FeastForward-Demo": "true",
            "X-FeastForward-Role": "volunteer",
            "X-FeastForward-User-Id": "demo-volunteer-2",
        }
        status, _ = call("GET", f"/routes/{task_id}", other_volunteer)
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()
