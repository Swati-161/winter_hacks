"""Volunteer selection using road distance to the pickup."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

import config  # noqa: E402
from services.travel import road_estimates_to_destination  # noqa: E402
from services.volunteers import assign_volunteer  # noqa: E402
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402


class FakeMatrix:
    def __init__(self, distances: dict[str, float] | None = None, error: Exception | None = None) -> None:
        self.distances = distances or {}
        self.error = error
        self.requests: list[dict] = []
        self.order: list[str] = []

    def calculate_route_matrix(self, **kwargs):
        self.requests.append(kwargs)
        if self.error:
            raise self.error
        rows = []
        for origin in kwargs["Origins"]:
            key = self.order[len(rows)]
            rows.append([{"Distance": self.distances[key], "Duration": self.distances[key] / 10}])
        return {"RouteMatrix": rows}


class VolunteerTravelTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        store = LocalStore(path=os.path.join(self.tmp.name, "data.json"), persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous = config.LOCATION_ROUTES_ENABLED
        config.LOCATION_ROUTES_ENABLED = True
        primary = get_store().get_volunteer("vol_01")
        primary["available"] = False
        get_store().put_volunteer(primary)

    def tearDown(self) -> None:
        config.LOCATION_ROUTES_ENABLED = self.previous
        self.tmp.cleanup()

    def allocation(self) -> tuple[dict, dict]:
        donation = {"donationId": "dnr_vol", "lat": 28.5708, "lng": 77.3260, "donorName": "Check"}
        allocation = {"allocationId": "alc_vol", "donationId": "dnr_vol", "ngoId": "ngo_01", "allocatedPlates": 10, "status": "accepted", "volunteerId": None}
        get_store().put_allocation(allocation)
        return allocation, donation

    def eligible_order(self) -> list[str]:
        order = []
        for volunteer in get_store().list_volunteers():
            if volunteer.get("active", True) and volunteer.get("available", True):
                order.append(volunteer["volunteerId"])
        return order

    def test_matrix_measures_travel_from_each_origin_to_destination(self) -> None:
        client = FakeMatrix()
        client.order = ["vol_02", "vol_03"]
        client.distances = {"vol_02": 9000, "vol_03": 3000}
        estimates = road_estimates_to_destination(
            {"vol_02": (28.60, 77.20), "vol_03": (28.55, 77.30)},
            (28.5708, 77.3260),
            client=client,
        )
        self.assertEqual(estimates["vol_02"]["distanceKm"], 9)
        self.assertEqual(estimates["vol_03"]["distanceKm"], 3)
        self.assertEqual(estimates["vol_03"]["source"], "location_service")
        self.assertEqual(client.requests[0]["Destinations"], [{"Position": [77.3260, 28.5708]}])
        self.assertEqual(client.requests[0]["Origins"][0], {"Position": [77.20, 28.60]})

    def test_selection_uses_road_distance(self) -> None:
        order = self.eligible_order()
        self.assertGreaterEqual(len(order), 2)
        distances = {volunteer_id: 20000 for volunteer_id in order}
        chosen = order[-1]
        distances[chosen] = 1000
        client = FakeMatrix(distances)
        client.order = order
        allocation, donation = self.allocation()
        with patch("services.travel._location_client", return_value=client):
            assign_volunteer(allocation, donation)
        self.assertEqual(allocation["volunteerId"], chosen)
        self.assertEqual(len(client.requests), 1)

    def test_selection_falls_back_to_straight_line(self) -> None:
        from geo import haversine_km

        client = FakeMatrix(error=RuntimeError("unavailable"))
        allocation, donation = self.allocation()
        expected = min(
            (volunteer for volunteer in get_store().list_volunteers() if volunteer["volunteerId"] in self.eligible_order()),
            key=lambda volunteer: haversine_km(donation["lat"], donation["lng"], volunteer["lat"], volunteer["lng"]),
        )
        with patch("services.travel._location_client", return_value=client):
            assign_volunteer(allocation, donation)
        self.assertEqual(allocation["volunteerId"], expected["volunteerId"])

    def test_primary_demo_volunteer_is_still_preferred(self) -> None:
        primary = get_store().get_volunteer("vol_01")
        primary["available"] = True
        get_store().put_volunteer(primary)
        order = self.eligible_order()
        distances = {volunteer_id: 1000 for volunteer_id in order}
        distances["vol_01"] = 50000
        client = FakeMatrix(distances)
        client.order = order
        allocation, donation = self.allocation()
        with patch("services.travel._location_client", return_value=client):
            assign_volunteer(allocation, donation)
        self.assertEqual(allocation["volunteerId"], "vol_01")


if __name__ == "__main__":
    unittest.main()
