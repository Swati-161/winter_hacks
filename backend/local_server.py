"""Local HTTP server so the frontend can integrate before AWS deploy."""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

os.environ.setdefault("DEMO_MODE", "true")
os.environ.setdefault("STORAGE", "local")
os.environ.setdefault("DEBUG_ERRORS", "true")

from app import handle_event  # noqa: E402


HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "3000"))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        print("[%s] %s" % (self.log_date_time_string(), format % args))

    def _handle(self) -> None:
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        is_base64 = False
        try:
            raw_body = raw.decode("utf-8") if raw else None
        except UnicodeDecodeError:
            import base64

            raw_body = base64.b64encode(raw).decode("ascii")
            is_base64 = True
        if self.command == "PUT" and raw:
            import base64

            raw_body = base64.b64encode(raw).decode("ascii")
            is_base64 = True
        event = {
            "httpMethod": self.command,
            "path": parsed.path,
            "rawPath": parsed.path,
            "rawQueryString": parsed.query,
            "headers": {key: value for key, value in self.headers.items()},
            "body": raw_body,
            "isBase64Encoded": is_base64,
            "queryStringParameters": None,
        }
        result = handle_event(event)
        payload = result.get("body") or ""
        encoded = payload.encode("utf-8")
        self.send_response(int(result["statusCode"]))
        for key, value in (result.get("headers") or {}).items():
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        if encoded:
            self.wfile.write(encoded)

    def do_GET(self) -> None:
        self._handle()

    def do_POST(self) -> None:
        self._handle()

    def do_PATCH(self) -> None:
        self._handle()

    def do_OPTIONS(self) -> None:
        self._handle()

    def do_PUT(self) -> None:
        self._handle()


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"FeastForward local API on http://{HOST}:{PORT}")
    print("Demo mode is on. Seed personas are created on first request.")
    server.serve_forever()


if __name__ == "__main__":
    main()
