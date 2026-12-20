"""Presigned image uploads for donors, stored in S3 on AWS or on disk locally."""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import time
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import quote

import config
from errors import ApiError, validation
from timeutil import utcnow

ALLOWED_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def uploads_available() -> bool:
    return bool(config.UPLOAD_BUCKET) or config.STORAGE != "dynamodb"


def _safe_name(file_name: str, extension: str) -> str:
    base = os.path.basename(file_name.replace("\\", "/"))
    stem = Path(base).stem
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", stem).strip(".-") or "image"
    return f"{stem[:80]}{extension}"


def _local_signature(key: str, expires: int, content_type: str, byte_size: int) -> str:
    message = f"{key}|{expires}|{content_type}|{byte_size}".encode("utf-8")
    return hmac.new(config.UPLOAD_SIGNING_SECRET.encode("utf-8"), message, hashlib.sha256).hexdigest()


def _local_path(key: str) -> Path:
    root = Path(config.LOCAL_UPLOAD_DIR).resolve()
    target = (root / key).resolve()
    if root not in target.parents:
        raise ApiError(400, "VALIDATION_ERROR", "Invalid upload key.")
    return target


def create_presigned_upload(user: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    if user["role"] not in {"donor", "admin"}:
        raise ApiError(403, "FORBIDDEN", "Only donors can upload images.")
    if not uploads_available():
        raise ApiError(404, "NOT_FOUND", "Image uploads are not configured.")

    file_name = body.get("fileName")
    content_type = body.get("contentType")
    byte_size = body.get("byteSize")
    if not isinstance(file_name, str) or not file_name.strip():
        raise validation("fileName is required", "fileName", "required")
    if content_type not in ALLOWED_TYPES:
        raise validation("contentType must be image/jpeg, image/png, or image/webp", "contentType", "unsupported type")
    if isinstance(byte_size, bool) or not isinstance(byte_size, int) or byte_size < 1:
        raise validation("byteSize must be a positive integer", "byteSize", "must be >= 1")
    if byte_size > config.UPLOAD_MAX_BYTES:
        raise validation(
            f"byteSize must be at most {config.UPLOAD_MAX_BYTES} bytes",
            "byteSize",
            "file too large",
        )

    user_id = re.sub(r"[^A-Za-z0-9._-]+", "-", str(user["userId"]))
    key = f"donors/{user_id}/{utcnow().year}/{uuid.uuid4().hex[:12]}-{_safe_name(file_name, ALLOWED_TYPES[content_type])}"
    expires_in = config.UPLOAD_URL_EXPIRES_SECONDS

    if config.UPLOAD_BUCKET:
        import boto3
        from botocore.config import Config

        client = boto3.client(
            "s3",
            region_name=config.AWS_REGION,
            endpoint_url=f"https://s3.{config.AWS_REGION}.amazonaws.com",
            config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
        )
        upload_url = client.generate_presigned_url(
            "put_object",
            Params={
                "Bucket": config.UPLOAD_BUCKET,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": byte_size,
            },
            ExpiresIn=expires_in,
            HttpMethod="PUT",
        )
    else:
        expires = int(time.time()) + expires_in
        signature = _local_signature(key, expires, content_type, byte_size)
        upload_url = (
            f"{config.LOCAL_API_BASE_URL}/uploads/file/{quote(key)}"
            f"?expires={expires}&size={byte_size}&type={quote(content_type)}&signature={signature}"
        )

    return {
        "uploadUrl": upload_url,
        "imageKey": key,
        "expiresInSeconds": expires_in,
        "headers": {"Content-Type": content_type},
    }


def store_local_upload(key: str, query: dict[str, str], headers: dict[str, str], content: bytes) -> dict[str, Any]:
    if config.UPLOAD_BUCKET or config.STORAGE == "dynamodb":
        raise ApiError(404, "NOT_FOUND", "Route not found.")
    try:
        expires = int(query.get("expires") or "")
        byte_size = int(query.get("size") or "")
    except ValueError as exc:
        raise ApiError(403, "FORBIDDEN", "Upload URL is invalid.") from exc
    content_type = query.get("type") or ""
    signature = query.get("signature") or ""
    expected = _local_signature(key, expires, content_type, byte_size)
    if not hmac.compare_digest(signature, expected):
        raise ApiError(403, "FORBIDDEN", "Upload URL is invalid.")
    if expires < int(time.time()):
        raise ApiError(403, "FORBIDDEN", "Upload URL has expired.")
    request_type = ""
    for name, value in headers.items():
        if name.lower() == "content-type":
            request_type = value.split(";")[0].strip()
    if request_type != content_type:
        raise validation("Content-Type must match the presigned upload", "Content-Type", "mismatch")
    if len(content) != byte_size:
        raise validation("Uploaded size must match byteSize", "byteSize", "mismatch")
    if len(content) > config.UPLOAD_MAX_BYTES:
        raise validation("Uploaded file is too large", "byteSize", "file too large")
    target = _local_path(key)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    return {"imageKey": key, "byteSize": len(content)}
