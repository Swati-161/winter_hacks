# FeastForward

Surplus food redistribution platform for AWS Winter Hacks.

The product spec is the [Google Doc blueprint](https://docs.google.com/document/d/1nmjuk-pfSVpEx9bsgbysCKnVU7dohVsAXkJLYldhyII/edit?usp=sharing). HTTP shapes live in the teammate handoff folder outside this repo: `/Users/swatinim/feastforward-handoff/API_CONTRACTS.md`.

## Current slice

Phase 2 backend: Phase 1 plus volunteers, pickup/delivery, in-app notifications, and donation agent-event logs. The local server is the working API for this slice.

Frontend is owned by the other teammate and should follow the API contracts.

## Run the local API

No AWS account is required for this slice.

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
DEMO_MODE=true python3.11 local_server.py
```

The API listens on `http://127.0.0.1:3000`.

Demo donor headers:

```http
X-FeastForward-Demo: true
X-FeastForward-Role: donor
X-FeastForward-User-Id: demo-donor-1
```

## Tests

```bash
cd backend
source .venv/bin/activate
python3 -m unittest discover -s tests -v
```

## AWS deploy (later)

The app currently runs on the local Python server. AWS CLI and SAM CLI are not installed on this machine yet. When those tools are set up, we will add the real deploy path then, not as a placeholder.
