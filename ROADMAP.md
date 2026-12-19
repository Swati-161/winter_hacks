# FeastForward: Status & Roadmap

_Snapshot: Sun 20 Dec 2026, 01:20 IST. Submission closes at midnight IST (confirm on the event page). Feature freeze at **6 PM**._

## 1. Where we are

| Area | Status |
|---|---|
| Backend P1 (donations, greedy split matching, accept/reject, stats, demo personas) | ✅ Works locally (`http://127.0.0.1:3000`) |
| Backend P2 (volunteers, pickup/deliver, notifications, agent events) | ✅ Works locally. ⚠️ **Not committed yet** |
| Known backend bugs (see §3) | ❌ Not fixed |
| AWS deploy (SAM, DynamoDB, Lambda) | ❌ Not started. No `template.yaml`; AWS/SAM CLI not set up |
| Bedrock AI (agent matching, AI quick post) | ❌ Not started |
| Frontend | ❌ Not started |
| Docs in repo | ✅ `CLAUDE.md`, `docs/API_CONTRACTS.md` |

## 2. Run locally

```bash
# Terminal 1: API
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DEMO_MODE=true python local_server.py        # http://127.0.0.1:3000
# Reset demo data: rm backend/.local-data.json, then restart

# Terminal 2: frontend (after F1 scaffolds it)
cd frontend && npm install && npm run dev    # http://localhost:5173
```
Good first donor pin: Sector 18 Noida (28.5708, 77.3260).

## 3. Known backend bugs (fix in B1)

1. **DynamoStore crashes on deploy**: writes Python floats (boto3 rejects) and reads `Decimal` (breaks `json.dumps` and float×Decimal math). Convert on write/read inside `store.py`.
2. **Timestamps without a timezone are treated as UTC**, so IST browser input is 5.5 h off. Bad timestamps return 500 instead of 400. Reject naive or invalid timestamps and a `cookedAt` in the future.
3. **Expiry kills in-transit food**: `picked_up` allocations are expired at the deadline, and partially delivered donations become `expired`. Expire only `matched`/`accepted`; keep `partially_delivered`.
4. **Packaged ambient food never matches**: seed NGOs lack `packaged_ambient` storage. Treat it as compatible with every NGO; map `packaged_refrigerated` → `refrigerated`.
5. **Slow on DynamoDB**: lazy checks scan all donations and re-scan allocations per donation on every GET. Load once per request and check only open donations.

Also check: can an NGO pick up itself when **no volunteer** is available? Otherwise a donation can get stuck.

## 4. Work order

**Backend:** commit P2 → B1 → B3 → (sleep) → install AWS CLI + SAM CLI, `aws configure` → B4 deploy → B5 Bedrock agent → B6 AI parse
**Frontend:** F1 → F2 → F3 → F3b → F4 → F5 (after B4)
**Cut first if short on time:** notification bell, NGO profile editor, AI parse (B6). **Never cut:** donor → NGO → volunteer → delivered → Impact flow, Bedrock agent, AWS deploy.
**Last 4 hours (6–10 PM):** README + architecture diagram, writeup, demo video (< 3 min), submit before 11 PM.

## 5. Claude Code prompts

Run `claude` from the repo root. Paste one prompt at a time, `/clear` between them, and commit after each.

### Frontend

**F1: Scaffold and personas**
```
Read CLAUDE.md and docs/API_CONTRACTS.md. Use plan mode first. Create a React + Vite + TypeScript + Tailwind app in frontend/ (shadcn/ui ok). Add src/api/: typed client per contract §17 that sends demo persona headers, reads VITE_API_BASE_URL (default http://127.0.0.1:3000), and falls back to the §18 mocks if VITE_USE_MOCKS=true. Load /config at startup. Build the header persona switcher from /demo/personas (persist in localStorage "ff.demoPersona", wrapped in try/catch) with routes for Donor, NGO, Volunteer, Impact. Mobile-first, warm festive palette. Commit.
```

**F2: Donor screens**
```
Read CLAUDE.md. Build the donor flow: (1) donation form with food items (veg/non-veg toggle), plates, category, storageCondition filtered by category, cookedAt or expiryDate (datetime-local, always sent as new Date(v).toISOString()), handling fields, untouchedConfirmed checkbox, address + "Use my location" + seed-city default; (2) estimator panel computing locally from /config with "Use this number"; (3) after POST /donations, go to donation detail and poll GET /donations/{id} every pollSeconds: per-NGO allocation cards, status stepper, "operational deadline" countdown from safeUntil and serverTime (alert style under warningMinutes), match reason and expandable agent log; (4) My Donations list. Show the API error message on failure. Never say "safe to eat". Commit.
```

**F3: NGO screens**
```
Read CLAUDE.md. Build the NGO inbox: GET /allocations polled every pollSeconds, grouped into Offers (matched), Accepted, Picked up, Done. Offer card: donor name, food items with veg/non-veg badges, plates, ETA, countdown, match reason, Accept and Reject (reject opens a reason box, 3–280 chars). Accepted: show the assigned volunteer and a Google Maps directions link. "Mark delivered" (asks deliveredPlates and peopleFed) is enabled only after pickup when a volunteer is assigned. Disable actions when serverTime >= safeUntil. NGO profile panel to edit demand/capacity via PATCH /ngos/{id} with version. Commit.
```

**F3b: Volunteer view + notifications**
```
Read CLAUDE.md and PROGRESS.md (Phase 2 section). Add a Volunteer view: availability toggle and vehicle capacity (GET/PATCH /volunteers/me), task list from GET /volunteers/me/tasks polled every pollSeconds, each task showing pickup → dropoff, plates, ETA, operational-deadline countdown, handling notes, a Google Maps directions link, and buttons "Accept task" (volunteer-accept) then "Confirm pickup" (pickup). Add a notification bell in the header (GET /notifications, unread count, mark read). Commit.
```

**F4: Impact and polish**
```
Read CLAUDE.md. Build the Impact page from /stats: stat cards (plates rescued, people fed, food mass and CO2e labelled "estimate", avg match minutes), recent deliveries list, "synthetic demo data" badge when syntheticData is true. Add loading skeletons, empty states, error toasts, and an "AI matched" / "Rule-based match" badge from matchSource. Check the mobile layout. Commit.
```

**F5: Deploy the frontend (after B4)**
```
Read CLAUDE.md and PROGRESS.md. Point VITE_API_BASE_URL at the deployed API, run a production build, and help me deploy frontend/ to AWS Amplify Hosting (manual deploy or connect the GitHub repo). Then give me the Amplify domain so the backend's CORS_ORIGINS can be updated.
```

### Backend

**B1: Fix bugs**
```
Read CLAUDE.md and docs/API_CONTRACTS.md. Use plan mode first. Fix these backend bugs, each with a unittest:
1. store.py DynamoStore: convert float→Decimal on every write and Decimal→int/float on every read (nested dicts/lists too).
2. timeutil.py + services: reject naive or unparseable ISO timestamps with 400 VALIDATION_ERROR (never 500); reject cookedAt in the future (allow 2 min clock skew).
3. services/lifecycle.py: at the deadline, expire only "matched" and "accepted" allocations; "picked_up" stays deliverable. If deliveredPlates > 0 the donation becomes partially_delivered, not expired.
4. services/matching.py: packaged_ambient is compatible with every NGO; packaged_refrigerated requires "refrigerated" in storageCapabilities.
5. Lazy checks: load allocations once per request and only check donations that are not delivered/expired/needs_review.
Also check the Phase 2 code (volunteers, notifications, agent events) for the same issues. If no volunteer can be assigned, the owning NGO must be able to pick up itself. Run the tests, then commit.
```

**B3: SAM template**
```
Read CLAUDE.md. Add backend/template.yaml (AWS SAM): one HTTP API with a catch-all route to a single Python 3.12 Lambda (handler.lambda_handler, CodeUri: backend/), 30s timeout, 512 MB. Create a DynamoDB table (on-demand) for EVERY table DynamoStore uses, including the Phase 2 ones (volunteers, notifications, agent events), with keys matching store.py exactly. Env vars: STORAGE=dynamodb, DEMO_MODE=true, all table names, CORS_ORIGINS parameter. No API Gateway CORS config; the app handles it. IAM: DynamoDB CRUD on those tables only. sam build must work without Docker (no --use-container). Output the API URL. Add a README "Deploy" section. Don't deploy. Commit.
```

**B4: Deploy** _(after `aws configure` + SAM CLI install)_
```
Read CLAUDE.md. Run sam build and walk me through sam deploy --guided (stack feastforward, region ap-south-1); ask me before deploying. Then smoke-test the live URL: /health, /config, /demo/personas, create a donation as demo-donor-1, accept as the matched NGO, volunteer accept + pickup, deliver, /stats. Fix anything that only breaks on DynamoDB. Put the API URL in PROGRESS.md and commit.
```

**B5: Bedrock agent**
```
Read CLAUDE.md, especially the Bedrock section. Add backend/ai/agent.py: after greedy matching computes the feasible candidates and the plan, call Bedrock Converse (model from BEDROCK_MODEL_ID, ~8s timeout) with tools get_candidates() and assign_ngo(ngoId, plates, reason). The agent may only choose from the feasible candidates and must not exceed their caps; validate every proposal against the greedy feasibility (guardrail). On success set matchSource "agent" and use its reasons in matchReason/agentLog; on any error, timeout, or invalid proposal fall back to the greedy plan with matchSource "greedy_fallback". Same for replanning after reject/timeout. Add bedrock:InvokeModel permission to template.yaml (foundation-model/* and inference-profile/*). Unit-test the guardrail and fallback with a mocked client. Commit, deploy, and show me a live example.
```

**B6: AI quick post**
```
Read CLAUDE.md. Implement POST /ai/parse-donation (text only) per contract §11.1 using Bedrock Converse with a strict JSON schema in the prompt. Return fieldConfidence and unconfirmedFields; never invent lat/lng or safety fields. On any failure return the 200 fallback shape. Set aiParseEnabled true in /config when BEDROCK_MODEL_ID is set. Test with a mocked client, deploy, commit. Then in the frontend donor form add a "Quick post with AI" box that fills the form and highlights unconfirmedFields.
```

## 6. Setup checklist

- [ ] Commit and push Phase 2 backend
- [ ] Node 20+ installed (frontend)
- [ ] AWS CLI + SAM CLI installed, `aws configure` (region `ap-south-1`). Docker is not needed.
- [ ] Bedrock: Anthropic use-case form submitted (or use Amazon Nova); CLI `converse` test works; model/inference-profile ID recorded in PROGRESS.md
- [ ] Both teammates finished student verification + check-in on AWS Builder Center
- [ ] Repo public (or accessible to judges) before submitting

## 7. Demo script (video < 3 min)

1. Problem (15 s): a 500-guest wedding, 80 plates left at 11 PM.
2. Donor posts the surplus (AI quick post if B6 is done) → the agent splits it across 2 NGOs with reasons.
3. NGO A rejects ("no vehicle") → only its share is replanned to NGO C; NGO B's accepted share stays.
4. Volunteer accepts and picks up → NGO B confirms delivery (people fed).
5. The Impact page updates.
6. Architecture (20 s): Amplify → API Gateway → Lambda → DynamoDB + Bedrock. Vision: Cognito, Location Service maps, OR-Tools batch optimisation, SNS alerts.

Set `RESPONSE_TIMEOUT_MINUTES=2` while recording.
