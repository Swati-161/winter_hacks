# FeastForward: Claude Code project guide

Hackathon project (WeMakeDevs × AWS Winter Hacks). Two developers working in parallel, with a hard deadline of Sunday 2026-12-20. **A working demo beats more features.** Always keep `main` deployable.

## Source of truth
- `docs/API_CONTRACTS.md`: every HTTP shape, frozen. Never rename fields, invent query params or change response shapes. If a change is unavoidable: update the contract first, add a note at the top of `PROGRESS.md`, then change the code.
- Product spec: the Google Doc blueprint linked in `README.md`. Where it disagrees with the contract or with this file, **this file and the contract win**.
- `PROGRESS.md`: live status (deployed API URL, seeded IDs, what's done and what's next). Update it at the end of every task.

## Repo layout (keep this structure; do not reorganise into new packages)
```
backend/
  app.py                     # HTTP router shared by local server and Lambda
  handler.py                 # Lambda entrypoint: handler.lambda_handler
  local_server.py            # local API on http://127.0.0.1:3000 (no AWS needed)
  store.py                   # Store interface: LocalStore (JSON file) + DynamoStore (boto3)
  auth.py  config.py  errors.py  geo.py  ids.py  timeutil.py  seed_data.py
  services/                  # business logic: matching, lifecycle, safety, estimate, allocations, donations, ngos, stats, serialize
  ai/                        # (P2) Bedrock calls, always with a fallback
  tests/                     # unittest
  template.yaml              # (to add) AWS SAM: HTTP API, Lambda, DynamoDB tables
frontend/                    # React + Vite + Tailwind (+ shadcn/ui), TypeScript
  src/api/                   # typed client + mocks (contract §17, §18)
docs/API_CONTRACTS.md
PROGRESS.md
```

## Commands
- Local API: `cd backend && source .venv/bin/activate && DEMO_MODE=true python local_server.py`
- Backend tests: `cd backend && python -m unittest discover -s tests -v`
- Reset local data: delete `backend/.local-data.json` (re-seeds on next request)
- Backend build/deploy: `cd backend && sam build && sam deploy` (first time: `sam deploy --guided`)
- Frontend: `cd frontend && npm install && npm run dev`
- Check Bedrock models in the region: `aws bedrock list-foundation-models --region ap-south-1 --query "modelSummaries[].modelId"`

## Hard rules
1. **Keep the router thin.** Business logic goes in `services/`, persistence only in `store.py`, Bedrock only in `ai/`. Any new store method must be implemented in BOTH `LocalStore` and `DynamoStore`.
2. **No hard-coded tunables.** Everything in contract §9.2 `/config` and the spec's config table comes from `config.py` (env vars with defaults).
3. **Every Bedrock call has a deterministic fallback** and a timeout. The demo must never break because of AI.
4. **Wording:** `safeUntil` is an *operational redistribution deadline*. Never write "safe to eat" or imply the software certifies food safety, in UI text, API messages or the README.
5. **Concurrency:** always check the current status before a transition and return 409 when the contract says so. Full DynamoDB conditional writes / transactions are a later hardening step: don't add them unless asked.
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
- **Timestamps:** API inputs must be ISO 8601 with a timezone (`Z` or an offset). Reject naive or unparseable timestamps with 400 `VALIDATION_ERROR`, never a 500. The frontend always sends `new Date(value).toISOString()`.
- **DynamoDB types:** convert float→`Decimal` on write and `Decimal`→int/float on read inside `DynamoStore`, so services only ever see plain Python numbers.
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