# FeastForward: Claude Code project guide

Hackathon project (WeMakeDevs × AWS Winter Hacks). Two developers working in parallel, with a hard deadline of Sunday 2026-12-20. **A working demo beats more features.** Always keep `main` deployable.

## Source of truth
- `docs/API_CONTRACTS.md`: every HTTP shape, frozen. Never rename fields, invent query params or change response shapes. If a change is unavoidable: update the contract first, add a note at the top of `PROGRESS.md`, then change the code.
- `docs/SPEC.md`: product background. Where it disagrees with the contract or with this file, **this file and the contract win**.
- `PROGRESS.md`: live status (deployed API URL, seeded IDs, what's done and what's next). Update it at the end of every task.

## Repo layout
```
backend/
  template.yaml              # AWS SAM: HTTP API, Lambdas, DynamoDB tables
  samconfig.toml
  src/feastforward/
    handlers/                # thin Lambda handlers: parse request → call domain → format response
    domain/                  # pure Python, no AWS calls: matching.py, status.py, safety.py, estimate.py, capacity.py
    repo/                    # DynamoDB access only (boto3), conditional writes live here
    ai/                      # Bedrock calls (parse, agent), always with a fallback
    auth.py                  # demo-header auth now, Cognito JWT later
    config.py                # reads ALL tunables from env vars; validates on startup
    errors.py                # error shape from contract §5
  tests/                     # pytest for domain/ only
  seed/seed.py
frontend/                    # React + Vite + Tailwind (+ shadcn/ui), TypeScript
  src/api/                   # typed client + mocks (contract §17, §18)
docs/
PROGRESS.md
```

## Commands
- Backend tests: `cd backend && pytest -q`
- Backend build/deploy: `cd backend && sam build && sam deploy` (first time: `sam deploy --guided`)
- Seed: `cd backend && python seed/seed.py --region ap-south-1`
- Frontend: `cd frontend && npm install && npm run dev`
- Check Bedrock models in the region: `aws bedrock list-foundation-models --region ap-south-1 --query "modelSummaries[].modelId"`

## Hard rules
1. **Keep handlers thin.** Business logic goes in `domain/` (pure functions, unit-tested), AWS I/O in `repo/` and `ai/`.
2. **No hard-coded tunables.** Everything in contract §9.2 `/config` and the spec's config table comes from `config.py` (env vars with defaults).
3. **Every Bedrock call has a deterministic fallback** and a timeout. The demo must never break because of AI.
4. **Wording:** `safeUntil` is an *operational redistribution deadline*. Never write "safe to eat" or imply the software certifies food safety, in UI text, API messages or the README.
5. **All status changes and capacity changes use DynamoDB conditional writes / `TransactWriteItems`.** On a condition failure, re-read and return the current state (409 when the contract says so).
6. Label seed data as synthetic and kg/CO₂e as estimates in the UI.
7. Don't run `sam delete`, delete tables or change IAM outside `template.yaml` without asking me.
8. Commit after each working step with a clear message. Don't leave `main` broken.

## Decisions that override the contract or spec (apply these)
- **P1 is synchronous.** `POST /donations` runs matching inside the same Lambda before returning. `/reject` replans synchronously. Keep the documented response shapes (202 for create, `replanQueued: true` for reject). No EventBridge, SQS or Step Functions in P1.
- **Idempotency-Key**: accept the header, ignore it in P1 (conditional writes protect against double-apply).
- **`deliver` is P1.** `pickup` is P1 for the **owning NGO when `volunteerId` is null**. When a volunteer is assigned (P3), only that volunteer can pick up.
- **Matching (P1):** greedy split allocation. Filter feasible NGOs (active, not tried, dietary OK, within radius, ETA + `PICKUP_LEAD_MINUTES` + `UNLOAD_MINUTES` + `SAFETY_BUFFER_MINUTES` before `safeUntil`, available capacity > 0 and unmet demand > 0). Sort by score (spec formula), then fill each NGO up to `min(availableCapacity, unmetDemand)` until the plates run out. For a single donation this is equivalent to min-cost max-flow, so **do not add OR-Tools**.
- **Capacity bookkeeping:** allocation created → `ngo.reservedPlates += allocatedPlates`. Rejected / timed out / expired → `reservedPlates -= allocatedPlates`. Delivered → `reservedPlates -= allocatedPlates` and `demandPlates -= deliveredPlates` (floor 0). `availableCapacityPlates = capacityPlates - reservedPlates`; `unmetDemandPlates = demandPlates - reservedPlates` (floor 0).
- **Lazy expiry** affects only allocations in `matched` status and plates not yet allocated. `accepted` allocations past the deadline can't be picked up. `picked_up` allocations can still be delivered.
- **Donation status** is derived, checked in this order (first match wins): `needs_review` → `expired` (deadline passed AND nothing delivered AND nothing picked up) → `delivered` (deliveredPlates == plates, or all allocations resolved with delivered > 0 and the rest expired) → `partially_delivered` (delivered > 0) → `in_transit` (any picked_up) → `accepted` (any accepted) → `partially_matched` (0 < allocated < plates) → `matched` (allocated == plates) → `unmatched` (matching done, allocated == 0) → `matching` / `pending`.
- **Storage/category combos:** cooked → `hot_held | room_temp | refrigerated | frozen`; packaged → `packaged_ambient | packaged_refrigerated`. Any mismatch → `needs_review`.
- **Phase order (overrides the contract's P2/P3 labels):**
  - **P1:** contract P1 endpoints + `pickup` (NGO) + `deliver`. Persona switcher, donor form, NGO inbox, donation detail, Impact.
  - **P2 (AI):** Bedrock agent wrapping greedy matching (`matchSource: "agent"`, the agent writes `matchReason` and the agentLog entries, and a guardrail checks its proposal against the greedy plan's feasible set). `/ai/parse-donation` (text only). `/donations/{id}/agent-events`.
  - **P3 (only if time):** Location Service ETAs + MapLibre map, volunteers, notifications, uploads, routes, command centre, Cognito.

## Bedrock
- Model ID from the `BEDROCK_MODEL_ID` env var. In ap-south-1 some models need a cross-region inference profile ID (e.g. prefix `apac.`); use whatever `list-foundation-models` / the console shows as enabled.
- Use the Converse API with tool use. Tools are internal Python functions, never public endpoints.
- Timeout ~8 s. On any error, invalid JSON or a guardrail violation, fall back and set `matchSource: "greedy_fallback"`.

## Demo settings
- `DEMO_MODE=true`, `RESPONSE_TIMEOUT_MINUTES=2` for recording.
- Seed: 8 NGOs around Delhi/Noida (mixed veg/non-veg, need levels, capacities), personas per contract §9.3 and §16, and a few historical deliveries.
