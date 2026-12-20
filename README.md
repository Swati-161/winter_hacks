# FeastForward 🍲

**Rescuing surplus festive food before it goes to waste.**
FeastForward connects wedding venues, banquets, caterers and festive events with nearby NGOs and volunteers. It splits surplus food across NGOs that can collect it in time, re-offers anything that's turned down, and tracks every share until the NGO confirms how many people were fed.

Built for **AWS Winter Hacks** (WeMakeDevs × AWS Builder Center), December 2026.

| | |
|---|---|
| **Live app** | https://main.d8tl2bvi8vodt.amplifyapp.com |
| **API** | https://q61ar6l1j9.execute-api.ap-south-1.amazonaws.com |
| **Demo video** | `<VIDEO_LINK>` |
| **Region** | `ap-south-1` (Mumbai) |

> Open the live app and press **Try the live demo**. No sign-in needed. Use the switcher in the header to act as a donor, an NGO or a volunteer.

---

## The problem

Wedding and festival season in India produces large amounts of good surplus food, often late at night and with only a few hours before it can no longer be redistributed. Shelters and NGOs that need the food usually hear about it too late, or a single NGO is offered more than it can store. Coordinating this by phone at 11 PM rarely works.

## Who it's for

- **Donors:** wedding venues, banquet halls, caterers, festival organisers and restaurants with surplus food.
- **NGOs:** shelters, community kitchens and food banks that need meals.
- **Volunteers:** people with a vehicle and a free evening who can carry food across town.
- **Operations staff:** who watch deliveries and deadlines across the city.

## What FeastForward does

1. **A donor posts surplus food.** They list the dishes (veg/non-veg), number of plates, when it was cooked and how it has been stored, and confirm it is untouched surplus. A built-in estimator suggests plate counts from guest numbers.
2. **Smart matching across NGOs.** NGOs are filtered by dietary rules, storage capability, free capacity, unmet demand and whether pickup can finish **before the redistribution deadline**, using road travel times. The plates are split across the best NGOs, with a short reason for each choice.
3. **NGOs accept or reject their share.** If an NGO rejects, or doesn't answer in time, **only that share** is released and re-offered to the next suitable NGO. Accepted shares stay as they are.
4. **A volunteer picks it up.** A volunteer with enough vehicle space is assigned, accepts the task and confirms pickup. Donor and NGO see a street map with the pickup point, dropoff point, route and travel time.
5. **The NGO confirms delivery** and how many people were fed.
6. **Impact is tracked:** plates rescued, people fed, plus estimated food mass and CO₂e avoided, shown on the landing page.
7. **Operations view:** an admin command centre shows donations, NGOs, volunteers and deadline alerts on a map. Staff review NGO and volunteer registration requests.

Every step is written to an audit log on the donation, so anyone involved can see what happened and why.

## Architecture

```
            ┌──────────────────────────┐
 Browser ──▶│  AWS Amplify Hosting      │  React + Vite + TypeScript + Tailwind
            └────────────┬─────────────┘
                         │ HTTPS (JSON)
            ┌────────────▼─────────────┐
            │  Amazon API Gateway       │  HTTP API + CORS
            └────────────┬─────────────┘
                         │
            ┌────────────▼─────────────┐      ┌───────────────────────────┐
            │  AWS Lambda (Python)      │─────▶│ Amazon Bedrock (Converse)  │ matching agent + AI quick post
            │  one router, services/    │      └───────────────────────────┘
            │  layer, deterministic     │      ┌───────────────────────────┐
            │  fallbacks everywhere     │─────▶│ Amazon Location Service    │ road travel times + routes
            └───┬───────────┬──────────┘      └───────────────────────────┘
                │           │
   ┌────────────▼───┐   ┌───▼───────────────┐   ┌──────────────────────────┐
   │ Amazon DynamoDB │   │ Amazon S3          │   │ Amazon Cognito            │
   │ 9 tables        │   │ food image uploads │   │ user pool + role groups   │
   └────────────────┘   └───────────────────┘   └──────────────────────────┘

Infrastructure as code: AWS SAM (backend/template.yaml)
```

### AWS services used

| Service | What it does here |
|---|---|
| **AWS Amplify Hosting** | Hosts the React single-page app |
| **Amazon API Gateway (HTTP API)** | Public HTTPS API with CORS |
| **AWS Lambda** | All backend logic (Python), one function behind a router |
| **Amazon DynamoDB** | Users, NGOs, donations, allocations, volunteers, notifications, agent events, registration requests, idempotency keys |
| **Amazon Bedrock** | Converse API with tool use: the matching agent and AI parsing of free-text donation posts |
| **Amazon Location Service** | Road travel-time matrices for NGO matching and volunteer selection, and road route geometry |
| **Amazon S3** | Private bucket for food-photo uploads (presigned URLs) |
| **Amazon Cognito** | User pool with donor / NGO / volunteer / admin groups, with tokens verified on the server |
| **AWS SAM / CloudFormation** | All of the above deployed from one template |

## How matching works

**1. Hard rules, in code.** An NGO is a candidate only if it is active, hasn't already rejected this donation, accepts non-veg food (if needed), can store the food the way it has been kept, has free capacity and unmet demand, and can finish pickup + travel + unloading + a safety buffer **before the redistribution deadline**. Travel times come from Amazon Location Service road estimates, with a straight-line fallback.

**2. Greedy split.** Candidates are ranked by a weighted score of distance, need and capacity fit. Plates are filled into the top NGOs, up to `min(free capacity, unmet demand)` each. For a single donation this gives the same result as min-cost max-flow, without a solver.

**3. Bedrock agent on top.** A Bedrock model gets two tools, `get_candidates()` and `assign_ngo(ngoId, plates, reason)`, and proposes a plan with a reason for each NGO. **Guardrails:** the proposal is accepted only if every NGO is a valid candidate, nothing exceeds an NGO's limit, nothing is assigned twice, and it allocates at least as many plates as the greedy plan. If Bedrock is unavailable, times out (8 s) or breaks a rule, the greedy plan is used and labelled **Rule-based match**. A delivery is never blocked by the AI.

**4. Re-planning.** A rejection or response timeout releases only that NGO's share and runs the same matching for the released plates.

> **Bedrock status:** `<CHOOSE ONE AND DELETE THE OTHER>`
> - *Live with `<model id>`: matches made by the agent show an "AI matched" badge.*
> - *Implemented and unit-tested with a mocked client. Our new AWS account's Bedrock quota is still pending approval from AWS, so the deployed demo uses the rule-based fallback.*

## Food-safety design

FeastForward **does not certify food as safe to eat**, and the UI never says it does.

- The deadline is called the **redistribution deadline**: an operational cutoff calculated from when the food was cooked (or its label expiry) and how it has been stored, using configurable policy values.
- Missing handling details, frozen cooked food or damaged packaging send a donation to **manual review** instead of matching.
- Donors must confirm the food is **untouched surplus**. Plate waste can't be donated.
- Nothing can be newly matched or accepted after the deadline. Food already picked up can still be delivered.
- Food mass and CO₂e figures are labelled **estimates**, and demo data is labelled **synthetic**.

## Try the demo

The deployed app runs in **demo mode**: press **Try the live demo** on the landing page and switch roles from the header.

| Persona | Role |
|---|---|
| Sharma Wedding Desk, Lakeview Banquet Desk | Donor |
| Asha Community Kitchen, Noida Night Shelter, Yamuna Relief, … (8 NGOs) | NGO |
| Volunteer Riya, Aman, Kabir, Meera | Volunteer |
| Rescue Command (via *View as admin*) | Admin |

**Suggested flow**
1. **Donor** → *Donate surplus food* → *Demo location: Sector 18, Noida* → 80 plates, cooked about 20 minutes ago, hot held, untouched ✓ → *Post donation*. The food is offered to nearby NGOs, with reasons and a countdown.
2. **NGO** (the one offered the food) → **Reject** with a reason. Only that share is re-offered to the next NGO.
3. **Next NGO** → **Accept**. A volunteer is assigned, and the map shows the pickup, dropoff and route.
4. **Volunteer** → *Accept task* → *Confirm pickup*.
5. **NGO** → *Mark delivered* (plates delivered, people fed).
6. **Exit** to the landing page: plates rescued goes up, and the delivery appears under *Recent rescues*.

Real accounts (Cognito sign-in and registration) are available from *Sign in* / *Register*. Donors can register directly. NGO and volunteer registrations are reviewed by an admin.

## Repository layout

```
backend/
  app.py            HTTP router shared by the local server and Lambda
  handler.py        Lambda entrypoint
  local_server.py   local API on :3000 (no AWS needed)
  store.py          LocalStore (JSON file) + DynamoStore
  services/         matching, lifecycle, safety, allocations, volunteers, travel, routes, registration, stats, …
  ai/               Bedrock matching agent + donation parser (with fallbacks)
  template.yaml     AWS SAM
  seed_aws.py       seed demo data into DynamoDB
  tests/            unittest suite (67 tests)
frontend/           React + Vite + TypeScript + Tailwind
docs/API_CONTRACTS.md   HTTP contract shared by frontend and backend
```

## Run locally

**Backend** (no AWS account needed; uses a local JSON store):
```bash
cd backend
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
DEMO_MODE=true python local_server.py        # http://127.0.0.1:3000
python -m unittest discover -s tests          # run the tests
```

**Frontend:**
```bash
cd frontend
npm install
cp .env.example .env.local                    # points at the local API by default
npm run dev                                   # http://localhost:5173
```
To use the deployed API instead, set `VITE_API_BASE_URL=https://q61ar6l1j9.execute-api.ap-south-1.amazonaws.com` in `frontend/.env.local`.

## Deploy

```bash
cd backend
sam build
sam deploy --stack-name feastforward --region ap-south-1 --capabilities CAPABILITY_IAM --resolve-s3 \
  --parameter-overrides BedrockModelId=<optional model or inference-profile id>
python3.11 seed_aws.py

cd ../frontend
VITE_API_BASE_URL=<ApiUrl stack output> npm run build
# Upload dist/ to AWS Amplify Hosting with an SPA rewrite to /index.html,
# and add the Amplify domain to the CORS origins in template.yaml.
```

## What's next

- Location sharing limited to active tasks (from task accepted to delivered), with a visible indicator and a stop control
- Food-photo parsing with a multimodal Bedrock model (the S3 upload flow is already built)
- Batch optimisation across many simultaneous donations (min-cost flow)
- SMS / WhatsApp alerts to NGOs and volunteers via Amazon SNS
- Hindi and regional-language quick post
- Food-safety policy values reviewed with food-safety authorities and partner NGOs

## Credits

- Map tiles © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Food photos: `<CREDIT: "Unsplash">`
- Fonts: Inter and Schibsted Grotesk (via Fontsource)

## Team

- `Nishant Bidhu`: frontend
- `Swati Nim`: backend