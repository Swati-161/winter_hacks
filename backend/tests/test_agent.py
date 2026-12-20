"""Bedrock agent guardrail, fallback, scan reuse, and seed demand tests."""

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
from ai.agent import choose_plan, validate_proposal  # noqa: E402
from app import handle_event  # noqa: E402
from store import (  # noqa: E402
    DynamoStore,
    LocalStore,
    begin_request_cache,
    end_request_cache,
    raise_seed_demand,
    seed_if_needed,
    set_store,
)
from timeutil import isoformat, utcnow  # noqa: E402

DONOR = {
    "X-FeastForward-Demo": "true",
    "X-FeastForward-Role": "donor",
    "X-FeastForward-User-Id": "demo-donor-1",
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


def candidate(ngo_id: str, cap: int) -> dict:
    return {
        "ngo": {"ngoId": ngo_id, "name": ngo_id, "needLevel": 3},
        "distanceKm": 2.0,
        "etaMinutes": 6,
        "takeCap": cap,
    }


class FakeBedrock:
    def __init__(self, assignments: list[dict] | None = None, error: Exception | None = None) -> None:
        self.assignments = assignments or []
        self.error = error
        self.calls = 0

    def converse(self, **kwargs):
        self.calls += 1
        if self.error:
            raise self.error
        messages = kwargs["messages"]
        last = messages[-1]
        has_tool_result = any("toolResult" in block for block in last.get("content", []))
        if not has_tool_result:
            content = [
                {
                    "toolUse": {
                        "toolUseId": "candidates",
                        "name": "get_candidates",
                        "input": {},
                    }
                }
            ]
            for index, assignment in enumerate(self.assignments):
                content.append(
                    {
                        "toolUse": {
                            "toolUseId": f"assign-{index}",
                            "name": "assign_ngo",
                            "input": assignment,
                        }
                    }
                )
            return {
                "stopReason": "tool_use",
                "output": {"message": {"role": "assistant", "content": content}},
            }
        return {
            "stopReason": "end_turn",
            "output": {"message": {"role": "assistant", "content": [{"text": "Done."}]}},
        }


class AgentTests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous_model = config.BEDROCK_MODEL_ID
        config.BEDROCK_MODEL_ID = "apac.amazon.nova-lite-v1:0"

    def tearDown(self) -> None:
        config.BEDROCK_MODEL_ID = self.previous_model

    def test_valid_agent_proposal_is_used(self) -> None:
        candidates = [candidate("ngo_01", 40), candidate("ngo_02", 30)]
        greedy = [
            {"candidate": candidates[0], "ngoId": "ngo_01", "plates": 40, "reason": "greedy"},
            {"candidate": candidates[1], "ngoId": "ngo_02", "plates": 10, "reason": "greedy"},
        ]
        client = FakeBedrock(
            [
                {"ngoId": "ngo_02", "plates": 30, "reason": "Higher need and a short trip."},
                {"ngoId": "ngo_01", "plates": 20, "reason": "Takes the remaining plates."},
            ]
        )
        plan, source = choose_plan({"donationId": "dnr_1", "donorName": "Demo"}, candidates, greedy, 50, client=client)
        self.assertEqual(source, "agent")
        self.assertEqual([(step["ngoId"], step["plates"]) for step in plan], [("ngo_02", 30), ("ngo_01", 20)])
        self.assertEqual(plan[0]["reason"], "Higher need and a short trip.")

    def test_guardrail_rejects_infeasible_or_oversized_proposal(self) -> None:
        candidates = [candidate("ngo_01", 40)]
        greedy = [{"candidate": candidates[0], "ngoId": "ngo_01", "plates": 40, "reason": "greedy"}]
        self.assertIsNone(
            validate_proposal(
                [{"ngoId": "ngo_99", "plates": 10, "reason": "Unknown NGO"}],
                candidates,
                greedy,
                40,
            )
        )
        self.assertIsNone(
            validate_proposal(
                [{"ngoId": "ngo_01", "plates": 41, "reason": "Above the cap"}],
                candidates,
                greedy,
                40,
            )
        )
        plan, source = choose_plan(
            {"donationId": "dnr_1"},
            candidates,
            greedy,
            40,
            client=FakeBedrock([{"ngoId": "ngo_99", "plates": 40, "reason": "Outside the feasible set"}]),
        )
        self.assertEqual(source, "greedy_fallback")
        self.assertEqual(plan, greedy)

    def test_bedrock_error_falls_back(self) -> None:
        candidates = [candidate("ngo_01", 20)]
        greedy = [{"candidate": candidates[0], "ngoId": "ngo_01", "plates": 20, "reason": "greedy"}]
        plan, source = choose_plan(
            {"donationId": "dnr_1"},
            candidates,
            greedy,
            20,
            client=FakeBedrock(error=TimeoutError("timed out")),
        )
        self.assertEqual(source, "greedy_fallback")
        self.assertEqual(plan, greedy)

    def test_donation_uses_agent_match_source(self) -> None:
        from unittest.mock import patch

        client = FakeBedrock([{"ngoId": "ngo_03", "plates": 20, "reason": "Closest NGO with enough unmet demand."}])
        cooked_at = isoformat(utcnow() - timedelta(minutes=15))
        with patch("ai.agent._client", return_value=client):
            status, created = call(
                "POST",
                "/donations",
                DONOR,
                {
                    "donorName": "Agent Wedding",
                    "eventType": "wedding",
                    "foodItems": [{"name": "rice", "isVeg": True}],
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
        _, donation = call("GET", f"/donations/{created['donationId']}", DONOR)
        self.assertEqual(donation["matchSource"], "agent")
        self.assertTrue(any(item["ngoId"] == "ngo_03" for item in donation["allocations"]))

    def test_seed_demand_is_raised_once(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        for ngo in store.list_ngos():
            self.assertGreaterEqual(ngo["demandPlates"], 150)
            self.assertLessEqual(ngo["demandPlates"], 300)
            self.assertGreaterEqual(ngo["capacityPlates"], ngo["demandPlates"])
        ngo = store.get_ngo("ngo_02")
        ngo["demandPlates"] -= 20
        store.put_ngo(ngo)
        raise_seed_demand(store)
        self.assertEqual(store.get_ngo("ngo_02")["demandPlates"], 230)

    def test_existing_low_demand_is_raised(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        ngo = store.get_ngo("ngo_06")
        ngo["demandPlates"] = 30
        ngo["capacityPlates"] = 50
        ngo.pop("demandBoostApplied", None)
        store.put_ngo(ngo)
        raise_seed_demand(store)
        updated = store.get_ngo("ngo_06")
        self.assertEqual(updated["demandPlates"], 150)
        self.assertEqual(updated["capacityPlates"], 150)

    def test_dynamo_scan_is_reused_within_request(self) -> None:
        class FakeTable:
            name = "donations"

            def __init__(self) -> None:
                self.scans = 0
                self.items = [{"donationId": "dnr_1"}]

            def scan(self, **kwargs):
                self.scans += 1
                return {"Items": list(self.items)}

            def put_item(self, Item):
                self.items.append(Item)

        store = DynamoStore.__new__(DynamoStore)
        store.donations = FakeTable()
        begin_request_cache()
        try:
            store.list_donations()
            store.list_donations()
            self.assertEqual(store.donations.scans, 1)
            store.put_donation({"donationId": "dnr_2"})
            self.assertEqual(len(store.list_donations()), 2)
            self.assertEqual(store.donations.scans, 2)
        finally:
            end_request_cache()


class DeliveredStatusTests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)
        self.store = store

    def test_partial_delivery_with_expired_remainder_is_delivered(self) -> None:
        from services.matching import refresh_donation_aggregates

        self.store.put_donation(
            {
                "donationId": "dnr_split",
                "plates": 30,
                "status": "partially_delivered",
                "safetyReviewStatus": "approved",
                "deliveredPlates": 10,
            }
        )
        self.store.put_allocation(
            {
                "allocationId": "alc_done",
                "donationId": "dnr_split",
                "ngoId": "ngo_01",
                "allocatedPlates": 10,
                "deliveredPlates": 10,
                "peopleFed": 10,
                "status": "delivered",
            }
        )
        self.store.put_allocation(
            {
                "allocationId": "alc_expired",
                "donationId": "dnr_split",
                "ngoId": "ngo_02",
                "allocatedPlates": 20,
                "deliveredPlates": 0,
                "peopleFed": 0,
                "status": "expired",
            }
        )
        updated = refresh_donation_aggregates("dnr_split")
        self.assertEqual(updated["status"], "delivered")


if __name__ == "__main__":
    unittest.main()
