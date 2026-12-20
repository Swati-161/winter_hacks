"""Registration workflow: donor self-registration and approved NGO and volunteer requests."""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

import config  # noqa: E402
from app import handle_event  # noqa: E402
from store import LocalStore, get_store, seed_if_needed, set_store  # noqa: E402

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

NGO_REQUEST = {
    "requestedRole": "ngo",
    "organisationName": "New Hope Kitchen",
    "contactPerson": "Asha Rao",
    "phone": "9999900123",
    "addressText": "Sector 62, Noida",
    "lat": 28.62,
    "lng": 77.36,
    "acceptsNonVeg": False,
    "storageCapabilities": ["refrigerated", "room_temp"],
}
VOLUNTEER_REQUEST = {
    "requestedRole": "volunteer",
    "name": "New Volunteer",
    "phone": "9999900456",
    "addressText": "Lajpat Nagar, New Delhi",
    "lat": 28.57,
    "lng": 77.24,
}


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class FakeCognito:
    def __init__(self) -> None:
        self.groups: dict[str, list[str]] = {}
        self.attributes: dict[str, dict[str, str]] = {}

    def admin_list_groups_for_user(self, **kwargs):
        return {"Groups": [{"GroupName": name} for name in self.groups.get(kwargs["Username"], [])]}

    def admin_add_user_to_group(self, **kwargs):
        self.groups.setdefault(kwargs["Username"], []).append(kwargs["GroupName"])

    def admin_update_user_attributes(self, **kwargs):
        values = self.attributes.setdefault(kwargs["Username"], {})
        for item in kwargs["UserAttributes"]:
            values[item["Name"]] = item["Value"]


class RegistrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        cls.key_path = Path(cls.tmp.name) / "key.pem"
        subprocess.check_call(
            ["openssl", "genrsa", "-out", str(cls.key_path), "2048"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        modulus_hex = subprocess.check_output(
            ["openssl", "rsa", "-in", str(cls.key_path), "-noout", "-modulus"], text=True
        ).strip().split("=", 1)[1]
        cls.jwk = {
            "kid": "test-key",
            "kty": "RSA",
            "alg": "RS256",
            "n": b64url(int(modulus_hex, 16).to_bytes((len(modulus_hex) + 1) // 2, "big")),
            "e": b64url((65537).to_bytes(3, "big")),
        }

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def setUp(self) -> None:
        self.previous_pool = config.COGNITO_USER_POOL_ID
        self.previous_client = config.COGNITO_CLIENT_ID
        config.COGNITO_USER_POOL_ID = "ap-south-1_testpool"
        config.COGNITO_CLIENT_ID = "test-client"
        store = LocalStore(path=os.path.join(self.tmp.name, f"{self.id()}.json"), persist=False)
        seed_if_needed(store)
        set_store(store)
        self.cognito = FakeCognito()
        self.patches = [
            patch("cognito_auth._jwks", return_value=[self.jwk]),
            patch("services.registration._cognito", return_value=self.cognito),
        ]
        for item in self.patches:
            item.start()

    def tearDown(self) -> None:
        for item in self.patches:
            item.stop()
        config.COGNITO_USER_POOL_ID = self.previous_pool
        config.COGNITO_CLIENT_ID = self.previous_client

    def token(self, sub: str, verified: bool = True) -> str:
        claims = {
            "sub": sub,
            "cognito:username": sub,
            "iss": f"https://cognito-idp.{config.AWS_REGION}.amazonaws.com/{config.COGNITO_USER_POOL_ID}",
            "aud": config.COGNITO_CLIENT_ID,
            "token_use": "id",
            "exp": int(time.time()) + 600,
            "email": f"{sub}@example.com",
            "email_verified": verified,
        }
        header = b64url(json.dumps({"alg": "RS256", "kid": "test-key"}).encode())
        payload = b64url(json.dumps(claims).encode())
        signature = subprocess.check_output(
            ["openssl", "dgst", "-sha256", "-sign", str(self.key_path)],
            input=f"{header}.{payload}".encode(),
        )
        return f"{header}.{payload}.{b64url(signature)}"

    def call(self, method: str, path: str, headers: dict | None = None, body: dict | None = None, sub: str | None = None):
        request_headers = dict(headers or {})
        if sub:
            request_headers["Authorization"] = f"Bearer {self.token(sub)}"
        event = {
            "httpMethod": method,
            "path": path,
            "headers": request_headers,
            "body": json.dumps(body) if body is not None else None,
        }
        response = handle_event(event)
        return response["statusCode"], json.loads(response["body"]) if response["body"] else None

    def test_donor_registers_directly_and_is_added_to_donor_group(self) -> None:
        status, payload = self.call("POST", "/registrations/donor", body={"name": "New Donor"}, sub="donor-sub")
        self.assertEqual(status, 200)
        self.assertEqual(payload["role"], "donor")
        self.assertEqual(payload["status"], "approved")
        self.assertTrue(payload["refreshTokenRequired"])
        self.assertEqual(self.cognito.groups["donor-sub"], ["donor"])

        status, again = self.call("POST", "/registrations/donor", body={"name": "New Donor"}, sub="donor-sub")
        self.assertEqual(status, 200)
        self.assertEqual(self.cognito.groups["donor-sub"], ["donor"])

        status, personas = self.call("GET", "/demo/personas")
        self.assertNotIn("donor-sub", [item["userId"] for item in personas["items"]])

    def test_registration_requires_confirmed_cognito_token(self) -> None:
        status, _ = self.call("POST", "/registrations/donor", body={})
        self.assertEqual(status, 401)
        headers = {"Authorization": f"Bearer {self.token('unverified', verified=False)}"}
        status, payload = self.call("POST", "/registrations/donor", headers=headers, body={})
        self.assertEqual(status, 403)
        self.assertEqual(payload["code"], "FORBIDDEN")

    def test_ngo_request_waits_for_admin_and_approval_creates_ngo(self) -> None:
        status, request = self.call("POST", "/registrations/requests", body=NGO_REQUEST, sub="ngo-sub")
        self.assertEqual(status, 201)
        self.assertEqual(request["status"], "pending")
        self.assertEqual(request["requestedRole"], "ngo")
        self.assertNotIn("ngo-sub", self.cognito.groups)

        status, mine = self.call("GET", "/registrations/me", sub="ngo-sub")
        self.assertEqual(status, 200)
        self.assertIsNone(mine["role"])
        self.assertEqual(mine["request"]["status"], "pending")

        status, _ = self.call("POST", "/registrations/donor", body={}, sub="ngo-sub")
        self.assertEqual(status, 409)
        status, _ = self.call("POST", "/registrations/requests", body=NGO_REQUEST, sub="ngo-sub")
        self.assertEqual(status, 409)

        status, _ = self.call("GET", "/registrations/requests", DONOR)
        self.assertEqual(status, 403)
        response = handle_event(
            {
                "httpMethod": "GET",
                "path": "/registrations/requests",
                "rawQueryString": "status=pending",
                "headers": ADMIN,
            }
        )
        status, listed = response["statusCode"], json.loads(response["body"])
        self.assertEqual(status, 200)
        self.assertEqual([item["requestId"] for item in listed["items"]], [request["requestId"]])

        status, _ = self.call("POST", f"/registrations/requests/{request['requestId']}/approve", DONOR)
        self.assertEqual(status, 403)

        status, approved = self.call("POST", f"/registrations/requests/{request['requestId']}/approve", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(approved["status"], "approved")
        self.assertEqual(self.cognito.groups["ngo-sub"], ["ngo"])
        self.assertEqual(self.cognito.attributes["ngo-sub"]["custom:ngoId"], approved["ngoId"])
        ngo = get_store().get_ngo(approved["ngoId"])
        self.assertEqual(ngo["name"], "New Hope Kitchen")
        self.assertEqual(ngo["capacityPlates"], 0)
        self.assertEqual(ngo["demandPlates"], 0)
        self.assertFalse(ngo["acceptsNonVeg"])

        status, _ = self.call("POST", f"/registrations/requests/{request['requestId']}/approve", ADMIN)
        self.assertEqual(status, 409)

    def test_volunteer_request_approval_starts_unavailable(self) -> None:
        status, request = self.call("POST", "/registrations/requests", body=VOLUNTEER_REQUEST, sub="vol-sub")
        self.assertEqual(status, 201)
        status, approved = self.call("POST", f"/registrations/requests/{request['requestId']}/approve", ADMIN)
        self.assertEqual(status, 200)
        self.assertEqual(self.cognito.groups["vol-sub"], ["volunteer"])
        self.assertEqual(self.cognito.attributes["vol-sub"]["custom:volunteerId"], approved["volunteerId"])
        volunteer = get_store().get_volunteer(approved["volunteerId"])
        self.assertFalse(volunteer["available"])
        self.assertEqual(volunteer["vehicleCapacityPlates"], 0)
        self.assertEqual(volunteer["name"], "New Volunteer")

    def test_rejected_request_can_be_submitted_again(self) -> None:
        _, request = self.call("POST", "/registrations/requests", body=VOLUNTEER_REQUEST, sub="vol-sub")
        status, rejected = self.call(
            "POST",
            f"/registrations/requests/{request['requestId']}/reject",
            ADMIN,
            {"reason": "Phone number could not be confirmed."},
        )
        self.assertEqual(status, 200)
        self.assertEqual(rejected["status"], "rejected")
        self.assertEqual(rejected["rejectionReason"], "Phone number could not be confirmed.")
        self.assertNotIn("vol-sub", self.cognito.groups)

        status, mine = self.call("GET", "/registrations/me", sub="vol-sub")
        self.assertEqual(mine["request"]["status"], "rejected")
        status, second = self.call("POST", "/registrations/requests", body=VOLUNTEER_REQUEST, sub="vol-sub")
        self.assertEqual(status, 201)
        self.assertNotEqual(second["requestId"], request["requestId"])

    def test_registration_rejects_admin_role_and_changing_profile_fields(self) -> None:
        status, payload = self.call("POST", "/registrations/requests", body={"requestedRole": "admin"}, sub="admin-sub")
        self.assertEqual(status, 403)

        status, payload = self.call(
            "POST", "/registrations/requests", body={**NGO_REQUEST, "capacityPlates": 100}, sub="ngo-sub"
        )
        self.assertEqual(status, 400)
        self.assertIn("after approval", payload["message"])

        status, payload = self.call(
            "POST", "/registrations/requests", body={**VOLUNTEER_REQUEST, "available": True}, sub="vol-sub"
        )
        self.assertEqual(status, 400)
        self.assertIn("after approval", payload["message"])

        status, _ = self.call("POST", "/registrations/requests", body={**NGO_REQUEST, "lat": 120}, sub="ngo-sub")
        self.assertEqual(status, 400)

    def test_account_with_existing_role_cannot_request_another(self) -> None:
        self.cognito.groups["donor-sub"] = ["donor"]
        status, _ = self.call("POST", "/registrations/requests", body=NGO_REQUEST, sub="donor-sub")
        self.assertEqual(status, 409)


if __name__ == "__main__":
    unittest.main()
