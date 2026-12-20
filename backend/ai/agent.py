"""Bedrock matching agent that can only choose from the greedy feasible set."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

import config

SYSTEM_PROMPT = (
    "You allocate surplus food plates to feasible NGOs. "
    "Call get_candidates to read the feasible NGOs and their plate caps. "
    "Then call assign_ngo once for each NGO you choose. "
    "Use only ngoId values returned by get_candidates, and never assign more plates than that NGO's cap. "
    "The total assigned plates must not exceed the plates still to allocate. "
    "Give a short reason for each assignment. Mention distance, travel time, or NGO need. "
    "Do not claim that the software certifies food safety."
)

TOOLS = [
    {
        "toolSpec": {
            "name": "get_candidates",
            "description": "Return the feasible NGOs and the maximum plates each can receive.",
            "inputSchema": {"json": {"type": "object", "properties": {}}},
        }
    },
    {
        "toolSpec": {
            "name": "assign_ngo",
            "description": "Assign plates from this donation to one feasible NGO.",
            "inputSchema": {
                "json": {
                    "type": "object",
                    "properties": {
                        "ngoId": {"type": "string"},
                        "plates": {"type": "integer"},
                        "reason": {"type": "string"},
                    },
                    "required": ["ngoId", "plates", "reason"],
                }
            },
        }
    },
]


def _candidate_payload(candidates: list[dict[str, Any]]) -> list[dict[str, Any]]:
    payload = []
    for candidate in candidates:
        ngo = candidate["ngo"]
        payload.append(
            {
                "ngoId": ngo["ngoId"],
                "name": ngo.get("name"),
                "maxPlates": int(candidate["takeCap"]),
                "distanceKm": round(float(candidate["distanceKm"]), 1),
                "etaMinutes": candidate["etaMinutes"],
                "needLevel": ngo.get("needLevel"),
            }
        )
    return payload


def validate_proposal(
    proposal: list[dict[str, Any]],
    candidates: list[dict[str, Any]],
    greedy_plan: list[dict[str, Any]],
    remaining: int,
) -> list[dict[str, Any]] | None:
    """Return the proposal only when it stays inside the feasible set and covers the greedy quantity."""
    by_id = {candidate["ngo"]["ngoId"]: candidate for candidate in candidates}
    seen: set[str] = set()
    accepted: list[dict[str, Any]] = []
    total = 0
    for item in proposal:
        if not isinstance(item, dict):
            return None
        ngo_id = item.get("ngoId")
        plates = item.get("plates")
        reason = item.get("reason")
        if ngo_id not in by_id or ngo_id in seen:
            return None
        if isinstance(plates, bool):
            return None
        if isinstance(plates, float) and plates.is_integer():
            plates = int(plates)
        if not isinstance(plates, int) or plates < 1:
            return None
        candidate = by_id[ngo_id]
        if plates > int(candidate["takeCap"]):
            return None
        if not isinstance(reason, str) or not reason.strip():
            return None
        seen.add(ngo_id)
        total += plates
        accepted.append(
            {
                "candidate": candidate,
                "ngoId": ngo_id,
                "plates": plates,
                "reason": reason.strip()[:280],
            }
        )
    if not accepted or total > remaining:
        return None
    greedy_total = sum(int(step["plates"]) for step in greedy_plan)
    if total < greedy_total:
        return None
    return accepted


def bedrock_client(timeout: float | None = None):
    import boto3
    from botocore.config import Config

    timeout = float(config.BEDROCK_TIMEOUT_SECONDS if timeout is None else timeout)
    timeout = max(0.5, timeout)
    return boto3.client(
        "bedrock-runtime",
        region_name=config.AWS_REGION,
        config=Config(
            connect_timeout=min(3, timeout),
            read_timeout=timeout,
            retries={"max_attempts": 1, "mode": "standard"},
        ),
    )


def call_with_timeout(fn, timeout: float):
    """Return fn() or raise TimeoutError once the whole Bedrock operation exceeds timeout."""
    box: dict[str, Any] = {}

    def runner() -> None:
        try:
            box["value"] = fn()
        except BaseException as exc:  # noqa: BLE001 - surfaced to the caller for fallback
            box["error"] = exc

    worker = threading.Thread(target=runner, daemon=True)
    worker.start()
    worker.join(max(0.1, timeout))
    if worker.is_alive():
        raise TimeoutError("Bedrock call exceeded the time limit.")
    if "error" in box:
        raise box["error"]
    return box.get("value")


def _client():
    return bedrock_client()


def _ask_bedrock(
    donation: dict[str, Any],
    candidates: list[dict[str, Any]],
    remaining: int,
    client: Any,
) -> list[dict[str, Any]]:
    candidate_payload = _candidate_payload(candidates)
    messages: list[dict[str, Any]] = [
        {
            "role": "user",
            "content": [
                {
                    "text": (
                        f"Donation {donation.get('donationId')} from {donation.get('donorName')} has "
                        f"{remaining} plates still to allocate. Food: "
                        f"{', '.join(item.get('name', '') for item in donation.get('foodItems') or [])}. "
                        "Allocate these plates across the feasible NGOs."
                    )
                }
            ],
        }
    ]
    proposal: list[dict[str, Any]] = []
    deadline = time.monotonic() + float(config.BEDROCK_TIMEOUT_SECONDS)
    for _ in range(6):
        if time.monotonic() >= deadline:
            break
        response = client.converse(
            modelId=config.BEDROCK_MODEL_ID,
            system=[{"text": SYSTEM_PROMPT}],
            messages=messages,
            toolConfig={"tools": TOOLS},
            inferenceConfig={"maxTokens": 800, "temperature": 0},
        )
        message = response["output"]["message"]
        messages.append(message)
        tool_uses = [block["toolUse"] for block in message.get("content", []) if "toolUse" in block]
        if not tool_uses:
            break
        results = []
        for tool_use in tool_uses:
            name = tool_use.get("name")
            tool_input = tool_use.get("input") or {}
            if name == "get_candidates":
                result = {"candidates": candidate_payload, "platesToAllocate": remaining}
                status = "success"
            elif name == "assign_ngo":
                proposal.append(
                    {
                        "ngoId": tool_input.get("ngoId"),
                        "plates": tool_input.get("plates"),
                        "reason": tool_input.get("reason"),
                    }
                )
                result = {"recorded": True}
                status = "success"
            else:
                result = {"error": "Unknown tool"}
                status = "error"
            results.append(
                {
                    "toolResult": {
                        "toolUseId": tool_use["toolUseId"],
                        "content": [{"json": result}],
                        "status": status,
                    }
                }
            )
        messages.append({"role": "user", "content": results})
        if response.get("stopReason") == "end_turn" and proposal:
            break
    if not proposal:
        for block in messages[-1].get("content", []) if messages else []:
            text = block.get("text") if isinstance(block, dict) else None
            if not text:
                continue
            try:
                parsed = json.loads(text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip())
            except json.JSONDecodeError:
                continue
            if isinstance(parsed, dict) and isinstance(parsed.get("assignments"), list):
                proposal = parsed["assignments"]
    return proposal


def choose_plan(
    donation: dict[str, Any],
    candidates: list[dict[str, Any]],
    greedy_plan: list[dict[str, Any]],
    remaining: int,
    client: Any | None = None,
) -> tuple[list[dict[str, Any]], str]:
    if not greedy_plan or not config.BEDROCK_MODEL_ID:
        return greedy_plan, "greedy_fallback"
    try:
        proposal = call_with_timeout(
            lambda: _ask_bedrock(donation, candidates, remaining, client or _client()),
            float(config.BEDROCK_TIMEOUT_SECONDS),
        )
        validated = validate_proposal(proposal, candidates, greedy_plan, remaining)
    except Exception:
        return greedy_plan, "greedy_fallback"
    if validated is None:
        return greedy_plan, "greedy_fallback"
    return validated, "agent"
