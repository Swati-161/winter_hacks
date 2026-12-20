"""Image upload presigning and Cognito ID token verification."""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ["DEMO_MODE"] = "true"
os.environ["STORAGE"] = "local"

import config  # noqa: E402
import cognito_auth  # noqa: E402
from app import handle_event  # noqa: E402
from store import LocalStore, seed_if_needed, set_store  # noqa: E402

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


def call(method, path, headers=None, body=None, raw=None, query=""):
    if raw is None and body is not None:
        raw = json.dumps(body)
    event = {
        "httpMethod": method,
        "path": path,
        "rawPath": path,
        "rawQueryString": query,
        "headers": headers or {},
        "body": raw,
        "isBase64Encoded": False,
    }
    result = handle_event(event)
    payload = json.loads(result["body"]) if result.get("body") else None
    return result["statusCode"], payload


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class UploadTests(unittest.TestCase):
    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)
        self.tmp = tempfile.TemporaryDirectory()
        self.previous_dir = config.LOCAL_UPLOAD_DIR
        self.previous_bucket = config.UPLOAD_BUCKET
        config.LOCAL_UPLOAD_DIR = self.tmp.name
        config.UPLOAD_BUCKET = ""

    def tearDown(self) -> None:
        config.LOCAL_UPLOAD_DIR = self.previous_dir
        config.UPLOAD_BUCKET = self.previous_bucket
        self.tmp.cleanup()

    def test_presign_and_local_upload(self) -> None:
        content = b"\x89PNG\r\n\x1a\n" + b"image-bytes"
        status, payload = call(
            "POST",
            "/uploads/presign",
            DONOR,
            {"fileName": "../tray photo.png", "contentType": "image/png", "byteSize": len(content)},
        )
        self.assertEqual(status, 200)
        self.assertEqual(set(payload), {"uploadUrl", "imageKey", "expiresInSeconds", "headers"})
        self.assertTrue(payload["imageKey"].startswith("donors/demo-donor-1/"))
        self.assertTrue(payload["imageKey"].endswith(".png"))
        self.assertNotIn("..", payload["imageKey"])
        self.assertEqual(payload["expiresInSeconds"], 300)
        self.assertEqual(payload["headers"], {"Content-Type": "image/png"})

        parsed = urlparse(payload["uploadUrl"])
        status, stored = call(
            "PUT",
            parsed.path,
            {"Content-Type": "image/png"},
            raw=base64.b64encode(content).decode("ascii"),
            query=parsed.query,
        )
        # The event marks base64 bodies explicitly.
        event = {
            "httpMethod": "PUT",
            "path": parsed.path,
            "rawPath": parsed.path,
            "rawQueryString": parsed.query,
            "headers": {"Content-Type": "image/png"},
            "body": base64.b64encode(content).decode("ascii"),
            "isBase64Encoded": True,
        }
        result = handle_event(event)
        self.assertEqual(result["statusCode"], 200)
        saved = Path(self.tmp.name) / payload["imageKey"]
        self.assertEqual(saved.read_bytes(), content)

        _, cfg = call("GET", "/config")
        self.assertTrue(cfg["uploadsEnabled"])

    def test_upload_validation_and_role(self) -> None:
        status, payload = call(
            "POST",
            "/uploads/presign",
            DONOR,
            {"fileName": "tray.gif", "contentType": "image/gif", "byteSize": 10},
        )
        self.assertEqual(status, 400)
        self.assertEqual(payload["code"], "VALIDATION_ERROR")

        status, payload = call(
            "POST",
            "/uploads/presign",
            DONOR,
            {"fileName": "tray.jpg", "contentType": "image/jpeg", "byteSize": config.UPLOAD_MAX_BYTES + 1},
        )
        self.assertEqual(status, 400)

        status, payload = call(
            "POST",
            "/uploads/presign",
            NGO,
            {"fileName": "tray.jpg", "contentType": "image/jpeg", "byteSize": 10},
        )
        self.assertEqual(status, 403)

        status, payload = call(
            "PUT",
            "/uploads/file/donors/demo-donor-1/2026/file.png",
            {"Content-Type": "image/png"},
            raw="abc",
            query="expires=9999999999&size=3&type=image/png&signature=bad",
        )
        self.assertEqual(status, 403)

    def test_s3_presigned_url(self) -> None:
        config.UPLOAD_BUCKET = "feastforward-uploads-test"

        class FakeS3:
            def generate_presigned_url(self, operation, Params, ExpiresIn, HttpMethod):
                self.call = (operation, Params, ExpiresIn, HttpMethod)
                return f"https://{Params['Bucket']}.s3.ap-south-1.amazonaws.com/{Params['Key']}?signature=test"

        fake = FakeS3()
        with patch("boto3.client", return_value=fake):
            status, payload = call(
                "POST",
                "/uploads/presign",
                DONOR,
                {"fileName": "tray.jpg", "contentType": "image/jpeg", "byteSize": 1200},
            )
        self.assertEqual(status, 200)
        self.assertTrue(payload["uploadUrl"].startswith("https://feastforward-uploads-test.s3."))
        operation, params, expires, method = fake.call
        self.assertEqual(operation, "put_object")
        self.assertEqual(method, "PUT")
        self.assertEqual(expires, 300)
        self.assertEqual(params["ContentType"], "image/jpeg")
        self.assertEqual(params["ContentLength"], 1200)
        self.assertEqual(params["Key"], payload["imageKey"])


class CognitoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tmp = tempfile.TemporaryDirectory()
        key_path = Path(cls.tmp.name) / "key.pem"
        subprocess.run(
            ["openssl", "genrsa", "-out", str(key_path), "2048"],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        cls.key_path = key_path
        modulus_hex = subprocess.check_output(
            ["openssl", "rsa", "-in", str(key_path), "-noout", "-modulus"],
            stderr=subprocess.DEVNULL,
        ).decode().strip().split("=", 1)[1]
        modulus = int(modulus_hex, 16).to_bytes((int(modulus_hex, 16).bit_length() + 7) // 8, "big")
        cls.jwk = {
            "kid": "test-key",
            "kty": "RSA",
            "alg": "RS256",
            "n": b64url(modulus),
            "e": b64url((65537).to_bytes(3, "big")),
        }

    @classmethod
    def tearDownClass(cls) -> None:
        cls.tmp.cleanup()

    def setUp(self) -> None:
        store = LocalStore(persist=False)
        seed_if_needed(store)
        set_store(store)
        self.previous_pool = config.COGNITO_USER_POOL_ID
        self.previous_client = config.COGNITO_CLIENT_ID
        config.COGNITO_USER_POOL_ID = "ap-south-1_testpool"
        config.COGNITO_CLIENT_ID = "test-client"

    def tearDown(self) -> None:
        config.COGNITO_USER_POOL_ID = self.previous_pool
        config.COGNITO_CLIENT_ID = self.previous_client

    def token(self, claims: dict, kid: str = "test-key") -> str:
        header = b64url(json.dumps({"alg": "RS256", "kid": kid}).encode())
        payload = b64url(json.dumps(claims).encode())
        signing_input = f"{header}.{payload}".encode()
        signature = subprocess.check_output(
            ["openssl", "dgst", "-sha256", "-sign", str(self.key_path)],
            input=signing_input,
        )
        return f"{header}.{payload}.{b64url(signature)}"

    def claims(self, **overrides) -> dict:
        claims = {
            "sub": "cognito-user-123",
            "iss": f"https://cognito-idp.{config.AWS_REGION}.amazonaws.com/{config.COGNITO_USER_POOL_ID}",
            "aud": config.COGNITO_CLIENT_ID,
            "token_use": "id",
            "exp": int(time.time()) + 600,
            "cognito:groups": ["donor"],
            "name": "Cognito Donor",
            "email": "donor@example.com",
        }
        claims.update(overrides)
        return claims

    def me(self, token: str):
        with patch("cognito_auth._jwks", return_value=[self.jwk]):
            return call("GET", "/me", {"Authorization": f"Bearer {token}"})

    def test_valid_id_token_uses_subject_and_group(self) -> None:
        status, payload = self.me(self.token(self.claims()))
        self.assertEqual(status, 200)
        self.assertEqual(payload["userId"], "cognito-user-123")
        self.assertEqual(payload["role"], "donor")
        self.assertEqual(payload["displayName"], "Cognito Donor")

    def test_ngo_group_uses_custom_ngo_id(self) -> None:
        status, payload = self.me(
            self.token(self.claims(**{"cognito:groups": ["ngo"], "custom:ngoId": "ngo_03"}))
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload["role"], "ngo")
        self.assertEqual(payload["ngoId"], "ngo_03")

    def test_invalid_tokens_are_rejected(self) -> None:
        token = self.token(self.claims())
        header, payload, signature = token.split(".")
        tampered_claims = self.claims(sub="someone-else")
        tampered = f"{header}.{b64url(json.dumps(tampered_claims).encode())}.{signature}"
        status, body = self.me(tampered)
        self.assertEqual(status, 401)

        status, _ = self.me(self.token(self.claims(exp=int(time.time()) - 10)))
        self.assertEqual(status, 401)

        status, _ = self.me(self.token(self.claims(aud="other-client")))
        self.assertEqual(status, 401)

        status, _ = self.me(self.token(self.claims(token_use="access")))
        self.assertEqual(status, 401)

        status, body = self.me(self.token(self.claims(**{"cognito:groups": []})))
        self.assertEqual(status, 403)

    def test_bearer_without_cognito_configuration_is_rejected(self) -> None:
        config.COGNITO_USER_POOL_ID = ""
        config.COGNITO_CLIENT_ID = ""
        status, payload = call("GET", "/me", {"Authorization": "Bearer example-token"})
        self.assertEqual(status, 401)
        self.assertEqual(payload["message"], "Cognito auth is not enabled in this phase. Use demo headers.")

    def test_demo_headers_still_work(self) -> None:
        status, payload = call("GET", "/me", DONOR)
        self.assertEqual(status, 200)
        self.assertEqual(payload["userId"], "demo-donor-1")


if __name__ == "__main__":
    unittest.main()
