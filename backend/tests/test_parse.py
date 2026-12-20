"""AI quick-post parsing and Bedrock timeout fallback."""

from __future__ import annotations

import json
import os
import sys
import time
import unittest
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

import config  # noqa: E402
from ai.agent import choose_plan  # noqa: E402
from app import handle_event  # noqa: E402
from store import LocalStore, seed_if_needed, set_store  # noqa: E402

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


class FakeParser:
    def __init__(self, text: str | None = None, error: Exception | None = None, delay: float = 0) -> None:
        self.text = text
        self.error = error
        self.delay = delay
        self.calls = 0

    def converse(self, **kwargs):
        self.calls += 1
        if self.delay:
            time.sleep(self.delay)
        if self.error:
            raise self.error
        return {"output": {"message": {"role": "assistant", "content": [{"text": self.text or ""}]}}}


SUCCESS = {
    "extracted": {
        "donorName": "Sharma wedding",
        "eventType": "wedding",
        "foodItems": [
            {"name": "dal makhani", "isVeg": True},
            {"name": "jeera rice", "isVeg": True},
        ],
        "plates": 80,
        "category": "cooked",
        "cookedAt": "2026-12-20T15:30:00.000Z",
        "expiryDate": None,
        "storageCondition": "refrigerated",
        "handlingHistory": {"keptCovered": True},
        "addressText": "Sector 18 Noida",
        "lat": 28.5708,
        "lng": 77.3260,
    },
    "fieldConfidence": {
        "plates": "high",
        "cookedAt": "low",
        "storageCondition": "high",
        "lat": "high",
    },
}


class ParseDonationTests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous_model = config.BEDROCK_MODEL_ID
        self.previous_timeout = config.BEDROCK_TIMEOUT_SECONDS
        config.BEDROCK_MODEL_ID = "apac.amazon.nova-lite-v1:0"

    def tearDown(self) -> None:
        config.BEDROCK_MODEL_ID = self.previous_model
        config.BEDROCK_TIMEOUT_SECONDS = self.previous_timeout

    def test_parsed_text_drops_invented_location_and_safety_fields(self) -> None:
        client = FakeParser("```json\n" + json.dumps(SUCCESS) + "\n```")
        with patch("ai.parse.bedrock_client", return_value=client):
            status, payload = call(
                "POST",
                "/ai/parse-donation",
                DONOR,
                {
                    "text": "About 80 plates left from the Sharma wedding in Sector 18 Noida. dal makhani and jeera rice, cooked at 3:30 PM.",
                    "imageKey": None,
                },
            )
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "bedrock")
        self.assertEqual(payload["extracted"]["plates"], 80)
        self.assertEqual(payload["extracted"]["donorName"], "Sharma wedding")
        self.assertIsNone(payload["extracted"]["lat"])
        self.assertIsNone(payload["extracted"]["lng"])
        self.assertIsNone(payload["extracted"]["storageCondition"])
        self.assertIsNone(payload["extracted"]["handlingHistory"])
        self.assertEqual(payload["fieldConfidence"]["lat"], "missing")
        for field in ("cookedAt", "storageCondition", "lat", "lng", "handlingHistory"):
            self.assertIn(field, payload["unconfirmedFields"])
        self.assertEqual(payload["warnings"], ["Images and text cannot certify food safety."])
        self.assertIsNone(payload["fallbackMessage"])

    def test_stated_storage_is_kept(self) -> None:
        client = FakeParser(json.dumps(SUCCESS))
        with patch("ai.parse.bedrock_client", return_value=client):
            status, payload = call(
                "POST",
                "/ai/parse-donation",
                DONOR,
                {"text": "80 plates of cooked rice kept refrigerated."},
            )
        self.assertEqual(status, 200)
        self.assertEqual(payload["extracted"]["storageCondition"], "refrigerated")

    def test_bedrock_failure_returns_fallback_with_status_200(self) -> None:
        client = FakeParser(error=RuntimeError("AccessDeniedException"))
        with patch("ai.parse.bedrock_client", return_value=client):
            status, payload = call("POST", "/ai/parse-donation", DONOR, {"text": "80 plates left"})
        self.assertEqual(status, 200)
        self.assertEqual(
            payload,
            {
                "source": "fallback",
                "extracted": {},
                "fieldConfidence": {},
                "unconfirmedFields": [],
                "warnings": [],
                "fallbackMessage": "Couldn't read that automatically. Please fill in the details.",
            },
        )

    def test_invalid_json_and_missing_model_return_fallback(self) -> None:
        with patch("ai.parse.bedrock_client", return_value=FakeParser("not json")):
            status, payload = call("POST", "/ai/parse-donation", DONOR, {"text": "80 plates left"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "fallback")

        config.BEDROCK_MODEL_ID = ""
        status, payload = call("POST", "/ai/parse-donation", DONOR, {"text": "80 plates left"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "fallback")

    def test_image_only_returns_fallback_and_empty_body_is_rejected(self) -> None:
        status, payload = call("POST", "/ai/parse-donation", DONOR, {"imageKey": "donors/demo/tray.jpg"})
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "fallback")

        status, payload = call("POST", "/ai/parse-donation", DONOR, {"text": "  ", "imageKey": None})
        self.assertEqual(status, 400)
        self.assertEqual(payload["error"]["code"] if "error" in payload else payload["code"], "VALIDATION_ERROR")

    def test_config_enables_parse_when_model_is_set(self) -> None:
        _, payload = call("GET", "/config")
        self.assertTrue(payload["aiParseEnabled"])
        config.BEDROCK_MODEL_ID = ""
        _, payload = call("GET", "/config")
        self.assertFalse(payload["aiParseEnabled"])

    def test_slow_parse_returns_fallback(self) -> None:
        config.BEDROCK_TIMEOUT_SECONDS = 0.2
        client = FakeParser(json.dumps(SUCCESS), delay=1.0)
        started = time.monotonic()
        with patch("ai.parse.bedrock_client", return_value=client):
            status, payload = call("POST", "/ai/parse-donation", DONOR, {"text": "80 plates left"})
        self.assertLess(time.monotonic() - started, 0.9)
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "fallback")

    def test_slow_agent_falls_back_to_greedy(self) -> None:
        config.BEDROCK_TIMEOUT_SECONDS = 0.2
        candidates = [
            {
                "ngo": {"ngoId": "ngo_01", "name": "ngo_01", "needLevel": 3},
                "distanceKm": 2.0,
                "etaMinutes": 6,
                "takeCap": 20,
            }
        ]
        greedy = [{"candidate": candidates[0], "ngoId": "ngo_01", "plates": 20, "reason": "greedy"}]

        class SlowAgent:
            def converse(self, **kwargs):
                time.sleep(1.0)
                return {"stopReason": "end_turn", "output": {"message": {"content": []}}}

        started = time.monotonic()
        plan, source = choose_plan({"donationId": "dnr_1"}, candidates, greedy, 20, client=SlowAgent())
        self.assertLess(time.monotonic() - started, 0.9)
        self.assertEqual(source, "greedy_fallback")
        self.assertEqual(plan, greedy)


if __name__ == "__main__":
    unittest.main()
