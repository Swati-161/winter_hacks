# FeastForward API Contracts (Frontend Handoff)

**Status:** Frozen for parallel frontend work  
**Source spec:** [FeastForward blueprint](https://docs.google.com/document/d/1nmjuk-pfSVpEx9bsgbysCKnVU7dohVsAXkJLYldhyII/edit?usp=sharing)  
**Contract version:** `v0-frontend-handoff`  
**Last updated:** 2026-12-20

This document completes the incomplete REST matrix in the blueprint. The frontend can build against these shapes immediately, using mocks until the live API URL is posted in `PROGRESS.md`.

Backend implementation will follow these contracts. If a field is marked **P1**, the frontend can depend on it in the first demo. Fields marked **P2/P3** must be typed now, but the UI can hide those screens until the matching phase lands.

---

## 1. What the original doc left incomplete

The blueprint listed endpoints, but a frontend cannot be built from that list alone. Missing pieces now frozen here:

- Base URL, auth headers, CORS, demo vs Cognito
- Full request **and** response bodies
- Status codes and error shape
- Enums, IDs, timestamps, pagination
- Aggregate donation vs per-NGO allocation objects
- Role-scoped list behaviour
- Polling, countdown, and lazy-expiry fields
- Public config the UI needs (`WARNING_MINUTES`, leftover rates, seed city)
- Demo personas so the role switcher can work before Cognito
- Which endpoints are easy-first vs later

`safeUntil` is an **operational redistribution deadline**, not a food-safety certification. The UI must never say the software certified food as safe.

---

## 2. Environments and base URL

| Item | Value |
| --- | --- |
| Local frontend | `http://localhost:5173` |
| Local API (when `sam local` is up) | posted in `PROGRESS.md` |
| Deployed API | posted in `PROGRESS.md` after first backend deploy |
| Frontend env var | `VITE_API_BASE_URL` |
| AWS region | `ap-south-1` |
| Content type | `application/json` unless noted |

Until the live URL exists, the frontend should:

1. Keep `VITE_API_BASE_URL` configurable.
2. Use the mock fixtures in section 18.
3. Code to these exact paths and field names.

CORS will allow `http://localhost:5173`, `http://localhost:4173`, and the Amplify domain. Allowed request headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `X-FeastForward-Demo`, `X-FeastForward-Role`, `X-FeastForward-User-Id`, `X-FeastForward-Ngo-Id`.

---

## 3. Auth model

Two modes. The backend will start in **demo mode** so the frontend can ship role screens before Cognito.

### 3.1 Demo mode (P1, isolated)

Enabled only when the API is running with `DEMO_MODE=true`.

Send these headers on every authenticated call:

```http
X-FeastForward-Demo: true
X-FeastForward-Role: donor | ngo | volunteer | admin
X-FeastForward-User-Id: <seeded persona id>
X-FeastForward-Ngo-Id: <ngoId>   # required when role is ngo
```

Rules:

- `admin` is the Rescue Command Centre persona.
- The backend ignores any role the client puts in the JSON body.
- Demo headers are rejected when `DEMO_MODE=false`.

### 3.2 Cognito mode (P3)

```http
Authorization: Bearer <Cognito ID token>
```

- `donorId` / `userId` come from the verified Cognito `sub`.
- Role comes from server-side Cognito group membership, never from the client.
- Frontend stores tokens with Amplify Auth / Cognito hosted UI or SRP. Do not put AWS secrets in the Vite bundle.

### 3.3 Public endpoints

No auth:

- `GET /health`
- `GET /config`
- `GET /demo/personas` (demo mode only)

Everything else requires demo headers or a Cognito token.

---

## 4. Conventions

| Topic | Contract |
| --- | --- |
| IDs | UUID v4 strings, except Cognito `sub` values |
| Timestamps | ISO 8601 UTC, e.g. `2026-12-20T18:30:00.000Z` |
| Coordinates | decimal degrees, `lat` then `lng` |
| Plates | positive integers |
| Booleans | JSON `true` / `false` |
| Missing optional | omit the field or send `null` |
| Lists | `{ "items": [...], "nextCursor": string \| null }` |
| Mutations | send `Idempotency-Key: <uuid>` on POST create/accept/reject/pickup/deliver |
| Clock | every donation/allocation read includes `serverTime` for countdowns |
| Polling | frontend polls every `POLL_SECONDS` from `GET /config` (default 10) |

Success: HTTP `200`, `201`, or `202` with the documented JSON body.  
Failure: documented error object. Do not wrap success payloads in `{ ok, data }`.

---

## 5. Error shape

```json
{
  "code": "VALIDATION_ERROR",
  "message": "plates must be a positive integer",
  "details": [
    { "field": "plates", "issue": "must be >= 1" }
  ]
}
```

| HTTP | `code` | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Bad body, query, or enum |
| 401 | `UNAUTHORIZED` | Missing/invalid auth |
| 403 | `FORBIDDEN` | Authenticated but wrong role/ownership |
| 404 | `NOT_FOUND` | Unknown id, or hidden by role scope |
| 409 | `CONFLICT` | Stale version, already accepted, duplicate idempotency replay with different body |
| 422 | `DEADLINE_PASSED` | `now >= safeUntil` |
| 422 | `SAFETY_REVIEW_REQUIRED` | Donation cannot auto-match |
| 422 | `CAPACITY_EXCEEDED` | NGO or volunteer capacity |
| 429 | `RATE_LIMITED` | Too many requests |
| 500 | `INTERNAL` | Unexpected server error |
| 503 | `AI_UNAVAILABLE` | Only if a later AI route cannot even return the documented fallback. Parse fallback itself is HTTP 200. |

Frontend rule: show `message` to the user. Use `code` for branching.

---

## 6. Shared enums

```ts
type Role = "donor" | "ngo" | "volunteer" | "admin";

type EventType = "wedding" | "corporate" | "festival" | "restaurant" | "other";

type FoodCategory = "cooked" | "packaged";

type StorageCondition =
  | "hot_held"
  | "room_temp"
  | "refrigerated"
  | "frozen"
  | "packaged_ambient"
  | "packaged_refrigerated";

type SafetyReviewStatus = "approved" | "needs_review" | "rejected";

type DonationStatus =
  | "needs_review"
  | "pending"
  | "matching"
  | "unmatched"
  | "matched"
  | "partially_matched"
  | "accepted"
  | "in_transit"
  | "partially_delivered"
  | "delivered"
  | "expired";

type AllocationStatus =
  | "matched"
  | "accepted"
  | "rejected"
  | "timed_out"
  | "picked_up"
  | "delivered"
  | "expired";

type VolunteerTaskStatus =
  | "assigned"
  | "accepted"
  | "picked_up"
  | "delivered"
  | "cancelled";

type MatchSource = "optimizer" | "greedy_fallback" | "agent";

type NotificationType =
  | "allocation_offered"
  | "allocation_accepted"
  | "allocation_rejected"
  | "allocation_timed_out"
  | "reassigned"
  | "pickup_assigned"
  | "pickup_deadline"
  | "delivered"
  | "donation_expired";
```

Donation status is **derived** from allocations and quantities:

| Condition | `status` |
| --- | --- |
| Safety fields incomplete | `needs_review` |
| Created, matching not finished | `pending` or `matching` |
| Matching finished, zero plates allocated, still before deadline | `unmatched` |
| Some but not all plates allocated | `partially_matched` |
| All remaining plates offered, none accepted yet | `matched` |
| At least one allocation accepted, none picked up | `accepted` |
| At least one allocation picked up, not all delivered | `in_transit` |
| Some delivered, some still open | `partially_delivered` |
| All allocated plates delivered or remaining expired with delivered > 0 | `delivered` if deliveredPlates == plates, else `partially_delivered` |
| `now > safeUntil` and donation never fully delivered | `expired` |

---

## 7. Shared objects

### 7.1 FoodItem

```json
{ "name": "dal makhani", "isVeg": true }
```

### 7.2 HandlingHistory

```json
{
  "keptCovered": true,
  "temperatureC": 65,
  "reheated": false,
  "packageIntact": true,
  "notes": "Held in insulated carriers"
}
```

All fields optional except:

- cooked food: `keptCovered` required
- packaged food: `packageIntact` required

### 7.3 Donation (read model)

```json
{
  "donationId": "dnr_01",
  "donorId": "demo-donor-1",
  "donorName": "Sharma Wedding",
  "eventType": "wedding",
  "foodItems": [
    { "name": "dal makhani", "isVeg": true },
    { "name": "chicken curry", "isVeg": false }
  ],
  "plates": 80,
  "allocatedPlates": 80,
  "deliveredPlates": 0,
  "remainingPlates": 0,
  "category": "cooked",
  "cookedAt": "2026-12-20T15:30:00.000Z",
  "expiryDate": null,
  "storageCondition": "hot_held",
  "handlingHistory": {
    "keptCovered": true,
    "temperatureC": 64,
    "reheated": false,
    "notes": ""
  },
  "untouchedConfirmed": true,
  "imageKeys": [],
  "safetyReviewStatus": "approved",
  "safeUntil": "2026-12-20T19:30:00.000Z",
  "createdAt": "2026-12-20T16:02:11.000Z",
  "matchedAt": "2026-12-20T16:02:18.000Z",
  "acceptedAt": null,
  "pickedUpAt": null,
  "deliveredAt": null,
  "lat": 28.5708,
  "lng": 77.326,
  "addressText": "Sector 18, Noida",
  "status": "matched",
  "matchReason": "Split across 2 NGOs by capacity and travel time.",
  "matchSource": "greedy_fallback",
  "triedNgoIds": [],
  "rejections": [],
  "peopleFed": 0,
  "containsNonVeg": true,
  "warning": false,
  "allocations": [
    {
      "allocationId": "alc_01",
      "ngoId": "ngo_01",
      "ngoName": "Asha Community Kitchen",
      "volunteerId": null,
      "allocatedPlates": 50,
      "status": "matched",
      "responseDeadline": "2026-12-20T16:17:18.000Z",
      "routeEtaMinutes": 22
    }
  ],
  "agentLog": [
    {
      "at": "2026-12-20T16:02:18.000Z",
      "action": "assign",
      "ngoId": "ngo_01",
      "reason": "Highest score among NGOs that accept non-veg and can finish before the deadline."
    }
  ],
  "serverTime": "2026-12-20T16:05:00.000Z"
}
```

UI notes:

- `warning` is `true` when minutes remaining until `safeUntil` is `<= WARNING_MINUTES`.
- Countdown uses `safeUntil - serverTime`, then ticks locally.
- `agentLog` on the donation is a bounded summary. Full history is `GET /donations/{id}/agent-events`.
- Do not display NGO `phone` unless the caller is that NGO or admin.

### 7.4 Allocation (read model)

```json
{
  "allocationId": "alc_01",
  "donationId": "dnr_01",
  "ngoId": "ngo_01",
  "ngoName": "Asha Community Kitchen",
  "volunteerId": "vol_01",
  "allocatedPlates": 50,
  "deliveredPlates": 0,
  "peopleFed": 0,
  "status": "accepted",
  "matchReason": "50 plates, 4.1 km, ETA 22 min, NGO needLevel 3.",
  "routeEtaMinutes": 22,
  "safeUntil": "2026-12-20T19:30:00.000Z",
  "matchedAt": "2026-12-20T16:02:18.000Z",
  "responseDeadline": "2026-12-20T16:17:18.000Z",
  "acceptedAt": "2026-12-20T16:08:01.000Z",
  "pickedUpAt": null,
  "deliveredAt": null,
  "rejectionReason": null,
  "version": 2,
  "donation": {
    "donorName": "Sharma Wedding",
    "foodItems": [{ "name": "dal makhani", "isVeg": true }],
    "addressText": "Sector 18, Noida",
    "lat": 28.5708,
    "lng": 77.326,
    "category": "cooked",
    "containsNonVeg": true
  },
  "serverTime": "2026-12-20T16:10:00.000Z"
}
```

### 7.5 NGO (public / directory)

```json
{
  "ngoId": "ngo_01",
  "name": "Asha Community Kitchen",
  "lat": 28.6139,
  "lng": 77.209,
  "addressText": "Connaught Place, New Delhi",
  "capacityPlates": 120,
  "demandPlates": 90,
  "reservedPlates": 50,
  "availableCapacityPlates": 70,
  "unmetDemandPlates": 40,
  "needLevel": 3,
  "acceptsNonVeg": true,
  "storageCapabilities": ["hot_held", "refrigerated"],
  "dietaryRestrictions": [],
  "active": true
}
```

`phone` is omitted from public directory responses.

### 7.6 NGO (self)

Same as public, plus:

```json
{
  "phone": "9999900001",
  "updatedAt": "2026-12-20T12:00:00.000Z",
  "version": 4
}
```

---

## 8. Endpoint index

| Phase | Method | Path | Who |
| --- | --- | --- | --- |
| P1 | GET | `/health` | public |
| P1 | GET | `/config` | public |
| P1 | GET | `/demo/personas` | public in demo mode |
| P1 | GET | `/me` | any signed-in / demo persona |
| P1 | POST | `/estimate` | donor, admin |
| P1 | POST | `/donations` | donor |
| P1 | GET | `/donations` | role-scoped |
| P1 | GET | `/donations/{id}` | role-scoped |
| P1 | GET | `/ngos` | ngo, admin, donor |
| P1 | GET | `/ngos/{id}` | that NGO or admin |
| P1 | PATCH | `/ngos/{id}` | that NGO or admin |
| P1 | GET | `/allocations` | role-scoped |
| P1 | GET | `/allocations/{id}` | role-scoped |
| P1 | POST | `/allocations/{id}/accept` | owning NGO |
| P1 | POST | `/allocations/{id}/reject` | owning NGO |
| P1 | GET | `/stats` | any authenticated persona |
| P2 | POST | `/allocations/{id}/pickup` | assigned volunteer |
| P2 | POST | `/allocations/{id}/deliver` | owning NGO |
| P2 | POST | `/volunteers` | volunteer |
| P2 | PATCH | `/volunteers/me` | volunteer |
| P2 | GET | `/volunteers/me` | volunteer |
| P2 | GET | `/volunteers/me/tasks` | volunteer |
| P2 | POST | `/allocations/{id}/volunteer-accept` | assigned volunteer |
| P2 | GET | `/notifications` | any |
| P2 | PATCH | `/notifications/{id}` | owner |
| P2 | GET | `/donations/{id}/agent-events` | donor owner, involved NGO, admin |
| P3 | POST | `/ai/parse-donation` | donor |
| P3 | POST | `/uploads/presign` | donor |
| P3 | GET | `/routes/{id}` | volunteer, involved NGO, admin |
| P3 | GET | `/command-centre` | admin |
| Registration | POST | `/registrations/donor` | Cognito user with confirmed email and no role |
| Registration | POST | `/registrations/requests` | Cognito user with confirmed email and no role |
| Registration | GET | `/registrations/me` | Cognito user with confirmed email |
| Registration | GET | `/registrations/requests` | admin |
| Registration | POST | `/registrations/requests/{id}/approve` | admin |
| Registration | POST | `/registrations/requests/{id}/reject` | admin |

Internal agent tools are **not** public HTTP endpoints.

---

## 9. P1 endpoints (easy-first, frontend can build now)

### 9.1 `GET /health`

**Auth:** none  
**200**

```json
{
  "ok": true,
  "service": "feastforward",
  "demoMode": true,
  "serverTime": "2026-12-20T16:05:00.000Z"
}
```

### 9.2 `GET /config`

Frontend must load this once at startup. Do not hardcode leftover rates or poll interval.

**Auth:** none  
**200**

```json
{
  "warningMinutes": 30,
  "safetyBufferMinutes": 30,
  "maxRadiusKm": 15,
  "pollSeconds": 10,
  "responseTimeoutMinutes": 2,
  "platesPerGuest": 1.2,
  "leftoverRate": {
    "wedding": 0.15,
    "corporate": 0.1,
    "festival": 0.12,
    "restaurant": 0.08,
    "other": 0.1
  },
  "noShowWasteRate": 0.8,
  "kgPerPlate": 0.4,
  "co2ePerKgFood": 2.5,
  "seedCity": {
    "name": "Delhi",
    "lat": 28.6139,
    "lng": 77.209
  },
  "eventTypes": ["wedding", "corporate", "festival", "restaurant", "other"],
  "storageConditions": [
    "hot_held",
    "room_temp",
    "refrigerated",
    "frozen",
    "packaged_ambient",
    "packaged_refrigerated"
  ],
  "demoMode": true,
  "mapsEnabled": false,
  "aiParseEnabled": false,
  "uploadsEnabled": false
}
```

`responseTimeoutMinutes` is `2` in demo and `15` otherwise.  
`mapsEnabled` / `aiParseEnabled` / `uploadsEnabled` tell the UI which later features are live.

### 9.3 `GET /demo/personas`

**Auth:** none, demo mode only. `404` when demo mode is off.  
**200**

```json
{
  "items": [
    {
      "userId": "demo-donor-1",
      "role": "donor",
      "displayName": "Sharma Wedding Desk",
      "ngoId": null,
      "volunteerId": null
    },
    {
      "userId": "demo-ngo-1",
      "role": "ngo",
      "displayName": "Asha Community Kitchen",
      "ngoId": "ngo_01",
      "volunteerId": null
    },
    {
      "userId": "demo-volunteer-1",
      "role": "volunteer",
      "displayName": "Volunteer Riya",
      "ngoId": null,
      "volunteerId": "vol_01"
    },
    {
      "userId": "demo-admin-1",
      "role": "admin",
      "displayName": "Rescue Command",
      "ngoId": null,
      "volunteerId": null
    }
  ]
}
```

The frontend role switcher should persist the selected persona in `localStorage` under `ff.demoPersona`.

### 9.4 `GET /me`

**200**

```json
{
  "userId": "demo-ngo-1",
  "role": "ngo",
  "displayName": "Asha Community Kitchen",
  "email": null,
  "ngoId": "ngo_01",
  "volunteerId": null,
  "active": true,
  "demoMode": true
}
```

### 9.5 `POST /estimate`

Pure helper. Frontend may also compute the same formula locally from `/config` for instant UI, then optionally confirm with this endpoint.

**Body**

```json
{
  "guestsInvited": 400,
  "guestsCateredFor": 400,
  "guestsAttended": 340,
  "attendanceMode": "actual",
  "eventType": "wedding",
  "totalPlatesPrepared": 480
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `guestsAttended` | yes | Expected attendance before the event, actual afterwards |
| `eventType` | yes | enum |
| `guestsCateredFor` | no | preferred |
| `guestsInvited` | no | used only if `guestsCateredFor` is missing |
| `attendanceMode` | no | `expected` or `actual`, default `actual` |
| `totalPlatesPrepared` | no | caps the estimate |

**200**

```json
{
  "estimatedPlates": 119,
  "capped": false,
  "usedGuestsInvitedProxy": false,
  "attendanceMode": "actual",
  "formula": "round(guestsAttended * PLATES_PER_GUEST * LEFTOVER_RATE[eventType] + max(0, guestsCateredFor - guestsAttended) * PLATES_PER_GUEST * NO_SHOW_WASTE_RATE)",
  "explanation": "Heuristic only. Confirm untouched surplus before donating. Plate waste is not donatable.",
  "inputsUsed": {
    "guestsAttended": 340,
    "guestsCateredFor": 400,
    "eventType": "wedding",
    "platesPerGuest": 1.2,
    "leftoverRate": 0.15,
    "noShowWasteRate": 0.8,
    "totalPlatesPrepared": 480
  }
}
```

Worked example: `round(340 * 1.2 * 0.15 + 60 * 1.2 * 0.8) = round(61.2 + 57.6) = 119`.  
If `totalPlatesPrepared` is `100`, `estimatedPlates` becomes `100` and `capped` is `true`.

**400** if `eventType` is unknown or `guestsAttended` is missing.

### 9.6 `POST /donations`

**Auth:** donor  
**Headers:** `Idempotency-Key` recommended  
**Body**

```json
{
  "donorName": "Sharma Wedding",
  "eventType": "wedding",
  "foodItems": [
    { "name": "dal makhani", "isVeg": true },
    { "name": "jeera rice", "isVeg": true }
  ],
  "plates": 80,
  "category": "cooked",
  "cookedAt": "2026-12-20T15:30:00.000Z",
  "expiryDate": null,
  "storageCondition": "hot_held",
  "handlingHistory": {
    "keptCovered": true,
    "temperatureC": 64,
    "reheated": false,
    "notes": ""
  },
  "untouchedConfirmed": true,
  "imageKeys": [],
  "lat": 28.5708,
  "lng": 77.326,
  "addressText": "Sector 18, Noida"
}
```

Validation:

- `donorId` is **not** accepted from the body.
- `untouchedConfirmed` must be `true`.
- `plates` integer `>= 1`.
- `foodItems` length `>= 1`. Each item needs `name` and `isVeg`.
- `lat`/`lng` required. P1 UI can use a map pin, browser geolocation, or the seed city plus a typed address.
- Cooked: `cookedAt`, `storageCondition`, `handlingHistory.keptCovered` required. If any are missing, the donation is stored as `needs_review` and is **not** auto-matched.
- Packaged: `expiryDate`, `storageCondition`, `handlingHistory.packageIntact` required. Same fail-closed review rule.
- Mixed cooked + packaged lots must be submitted as **separate donations**.

**202**

```json
{
  "donationId": "dnr_01",
  "status": "pending",
  "safetyReviewStatus": "approved",
  "safeUntil": "2026-12-20T19:30:00.000Z",
  "createdAt": "2026-12-20T16:02:11.000Z"
}
```

If review is required:

```json
{
  "donationId": "dnr_02",
  "status": "needs_review",
  "safetyReviewStatus": "needs_review",
  "safeUntil": null,
  "createdAt": "2026-12-20T16:02:11.000Z",
  "reviewReasons": ["cookedAt missing"]
}
```

Frontend after 202: navigate to donation detail and poll `GET /donations/{id}` until status leaves `pending` / `matching`.

### 9.7 `GET /donations`

**Query**

| Param | Notes |
| --- | --- |
| `status` | optional donation status |
| `limit` | default 20, max 50 |
| `cursor` | opaque |

Role scope:

- donor: own donations
- ngo: donations that currently have, or previously had, an allocation for this NGO
- volunteer: donations tied to assigned tasks (P2; empty list in P1)
- admin: all

This GET also runs lazy expiry / timeout fallback.

**200**

```json
{
  "items": [{ "...Donation read model without agentLog": true }],
  "nextCursor": null,
  "serverTime": "2026-12-20T16:05:00.000Z"
}
```

List items include `allocations` summaries and omit `agentLog`. Fetch detail for the log.

### 9.8 `GET /donations/{id}`

**200:** full Donation read model, including `agentLog` and `allocations`.  
**404** if the caller is not allowed to see it.

Side effects on read: lazy timeout of unanswered allocations, lazy expiry if `now > safeUntil`.

### 9.9 `GET /ngos`

**Query:** `active=true` default. Admin may pass `active=false` to include inactive.

**200**

```json
{
  "items": [{ "...NGO public": true }],
  "nextCursor": null
}
```

Donors see active NGOs only, without phone numbers.

### 9.10 `GET /ngos/{id}`

- Owning NGO or admin: NGO self object, including `phone`.
- Other roles: public object.
- **404** if unknown.

### 9.11 `PATCH /ngos/{id}`

**Auth:** owning NGO or admin  
**Body** (all optional, at least one required)

```json
{
  "demandPlates": 90,
  "capacityPlates": 120,
  "needLevel": 3,
  "acceptsNonVeg": true,
  "storageCapabilities": ["hot_held", "refrigerated"],
  "dietaryRestrictions": [],
  "active": true,
  "phone": "9999900001",
  "version": 4
}
```

`version` is required for optimistic concurrency.  
**200:** NGO self object with incremented `version`.  
**409** if `version` is stale. Re-fetch and retry.

### 9.12 `GET /allocations`

**Query**

| Param | Notes |
| --- | --- |
| `donationId` | optional |
| `status` | optional allocation status |
| `limit` / `cursor` | pagination |

Role scope:

- ngo: own allocations
- donor: allocations on own donations
- volunteer: allocations assigned to this volunteer
- admin: all

**200**

```json
{
  "items": [{ "...Allocation read model": true }],
  "nextCursor": null,
  "serverTime": "2026-12-20T16:05:00.000Z"
}
```

NGO dashboard should use this, not infer inbox items from donation status.

### 9.13 `GET /allocations/{id}`

**200:** Allocation read model.  
**404** if out of scope.

### 9.14 `POST /allocations/{id}/accept`

**Auth:** owning NGO  
**Body:** `{}`  
Actor comes from auth, not the body.

Checks: ownership, status `matched`, reservation still held, `now < safeUntil`, `now < responseDeadline`.

**200:** updated Allocation, `status: "accepted"`.  
**409** if already accepted/rejected/timed out.  
**422** `DEADLINE_PASSED` if the window closed.

### 9.15 `POST /allocations/{id}/reject`

**Auth:** owning NGO  
**Body**

```json
{ "reason": "No refrigerated storage left tonight" }
```

`reason` required, 3–280 chars.

Effects:

- only this allocation is rejected
- reserved plates released
- NGO id added to donation `triedNgoIds`
- other accepted allocations stay intact
- backend replans the released quantity

**200**

```json
{
  "allocation": { "...Allocation status rejected": true },
  "donationId": "dnr_01",
  "releasedPlates": 50,
  "replanQueued": true
}
```

Frontend: poll donation/allocations; do not assume the replacement NGO is known in this response.

### 9.16 `GET /stats`

**200**

```json
{
  "donationsCompleted": 6,
  "platesRescued": 210,
  "peopleFed": 198,
  "foodMassKg": 84,
  "co2eKg": 210,
  "avgMatchMinutes": 3.4,
  "estimatesAreApproximate": true,
  "massFormula": "plates * KG_PER_PLATE",
  "co2eFormula": "kg * CO2E_PER_KG_FOOD",
  "syntheticData": true,
  "recentDeliveries": [
    {
      "allocationId": "alc_09",
      "donationId": "dnr_07",
      "donorName": "Lakeview Banquet",
      "ngoName": "Asha Community Kitchen",
      "deliveredPlates": 40,
      "peopleFed": 38,
      "deliveredAt": "2026-12-20T14:11:00.000Z",
      "addressText": "Sector 18, Noida"
    }
  ],
  "serverTime": "2026-12-20T16:05:00.000Z"
}
```

`platesRescued` counts **delivered** plates only.  
UI must label mass and CO2e as estimates. If seed records are shown, label them synthetic.

---

## 10. P2 endpoints (after core donor/NGO loop works)

### 10.1 `POST /allocations/{id}/pickup`

**Auth:** assigned volunteer  
**Body:** `{}`  
**200:** Allocation `status: "picked_up"`.  
**409** if task not accepted or already picked up.  
**422** if deadline passed.

### 10.2 `POST /allocations/{id}/deliver`

**Auth:** owning NGO  
**Body**

```json
{ "deliveredPlates": 48, "peopleFed": 46 }
```

- both integers, `deliveredPlates >= 1`, `peopleFed >= 0`
- `deliveredPlates` cannot exceed `allocatedPlates`
- metrics recorded once

**200:** Allocation `status: "delivered"`, plus donation aggregates.

### 10.3 `POST /volunteers`

Create the volunteer profile after first volunteer login/persona select.

```json
{
  "name": "Riya",
  "lat": 28.62,
  "lng": 77.21,
  "available": true,
  "vehicleCapacityPlates": 80,
  "availabilityStart": "2026-12-20T15:00:00.000Z",
  "availabilityEnd": "2026-12-20T22:00:00.000Z"
}
```

**201:** volunteer profile.

### 10.4 `GET /volunteers/me` and `PATCH /volunteers/me`

PATCH body: any of `lat`, `lng`, `available`, `vehicleCapacityPlates`, `availabilityStart`, `availabilityEnd`, `version`.

### 10.5 `GET /volunteers/me/tasks`

```json
{
  "items": [
    {
      "taskId": "tsk_01",
      "allocationId": "alc_01",
      "status": "assigned",
      "pickup": {
        "label": "Sharma Wedding",
        "addressText": "Sector 18, Noida",
        "lat": 28.5708,
        "lng": 77.326
      },
      "dropoff": {
        "label": "Asha Community Kitchen",
        "addressText": "Connaught Place, New Delhi",
        "lat": 28.6139,
        "lng": 77.209
      },
      "allocatedPlates": 50,
      "etaMinutes": 22,
      "safeUntil": "2026-12-20T19:30:00.000Z",
      "handlingNotes": "Keep covered. Deliver before operational deadline."
    }
  ]
}
```

### 10.6 `POST /allocations/{id}/volunteer-accept`

**Auth:** assigned volunteer  
**Body:** `{}`  
**200:** task `status: "accepted"`.

### 10.7 `GET /notifications`

```json
{
  "items": [
    {
      "notificationId": "ntf_01",
      "type": "allocation_offered",
      "allocationId": "alc_01",
      "donationId": "dnr_01",
      "message": "50 plates offered from Sharma Wedding.",
      "createdAt": "2026-12-20T16:02:18.000Z",
      "readAt": null
    }
  ],
  "unreadCount": 1,
  "nextCursor": null
}
```

### 10.8 `PATCH /notifications/{id}`

```json
{ "read": true }
```

**200:** updated notification.

### 10.9 `GET /donations/{id}/agent-events`

**Query:** `limit`, `cursor`  
**200**

```json
{
  "items": [
    {
      "eventId": "evt_01",
      "donationId": "dnr_01",
      "action": "assign",
      "timestamp": "2026-12-20T16:02:18.000Z",
      "toolName": "assign_ngo",
      "allocationId": "alc_01",
      "ngoId": "ngo_01",
      "reason": "Greedy fallback: top score among feasible NGOs.",
      "outcome": "committed",
      "correlationId": "corr_01"
    }
  ],
  "nextCursor": null
}
```

---

## 11. P3 endpoints (later; type them, stub the UI)

### 11.1 `POST /ai/parse-donation`

**Body:** `{ "text": "About 80 plates left...", "imageKey": null }`  
At least one of `text` or `imageKey`.

**200 success**

```json
{
  "source": "bedrock",
  "extracted": {
    "donorName": "Sharma wedding",
    "eventType": "wedding",
    "foodItems": [
      { "name": "dal makhani", "isVeg": true },
      { "name": "jeera rice", "isVeg": true }
    ],
    "plates": 80,
    "category": "cooked",
    "cookedAt": "2026-12-20T15:30:00.000Z",
    "expiryDate": null,
    "storageCondition": null,
    "handlingHistory": null,
    "addressText": "Sector 18 Noida",
    "lat": null,
    "lng": null
  },
  "fieldConfidence": {
    "plates": "high",
    "cookedAt": "low",
    "storageCondition": "missing",
    "lat": "missing"
  },
  "unconfirmedFields": ["cookedAt", "storageCondition", "lat", "lng"],
  "warnings": ["Images and text cannot certify food safety."],
  "fallbackMessage": null
}
```

**200 fallback** (Bedrock timeout/failure). HTTP is still 200 so the form can keep the pasted text:

```json
{
  "source": "fallback",
  "extracted": {},
  "fieldConfidence": {},
  "unconfirmedFields": [],
  "warnings": [],
  "fallbackMessage": "Couldn't read that automatically. Please fill in the details."
}
```

Frontend fills the form from `extracted`, highlights `unconfirmedFields`, and never auto-submits.

### 11.2 `POST /uploads/presign`

```json
{
  "fileName": "tray.jpg",
  "contentType": "image/jpeg",
  "byteSize": 248113
}
```

Allowed types: `image/jpeg`, `image/png`, `image/webp`. Max size from config later; P3 default 5 MB.

**200**

```json
{
  "uploadUrl": "https://s3.example/...",
  "imageKey": "donors/demo-donor-1/2026/tray.jpg",
  "expiresInSeconds": 300,
  "headers": { "Content-Type": "image/jpeg" }
}
```

Frontend `PUT`s the file to `uploadUrl` with the returned headers, then sends `imageKey` to parse/create.

### 11.3 `GET /routes/{id}`

`id` is a route/task id.

```json
{
  "routeId": "rte_01",
  "volunteerId": "vol_01",
  "volunteerName": "Riya",
  "volunteerLocation": { "lat": 28.62, "lng": 77.21, "updatedAt": null },
  "allocationStatus": "accepted",
  "etaMinutes": 34,
  "stops": [
    { "seq": 1, "kind": "pickup", "allocationId": "alc_01", "lat": 28.5708, "lng": 77.326 },
    { "seq": 2, "kind": "dropoff", "allocationId": "alc_01", "lat": 28.6139, "lng": 77.209 }
  ],
  "geometry": {
    "type": "LineString",
    "coordinates": [[77.326, 28.5708], [77.209, 28.6139]]
  },
  "source": "location_service"
}
```

If maps are not live, `geometry` may be a straight line and `source` is `"haversine_fallback"`. External Google Maps directions are a last-resort link only.

The donor who created the donation can also read this route, so the donor and the NGO can follow the assigned volunteer. `volunteerLocation` is the volunteer's last saved location. `updatedAt` is set when the volunteer updates `lat` or `lng` through `PATCH /volunteers/me`, and is `null` for the seeded location. Another donor receives 404.

### 11.4 `GET /command-centre`

Admin only.

```json
{
  "serverTime": "2026-12-20T16:05:00.000Z",
  "donations": [
    { "donationId": "dnr_01", "lat": 28.5708, "lng": 77.326, "status": "matched", "plates": 80, "safeUntil": "2026-12-20T19:30:00.000Z" }
  ],
  "ngos": [
    { "ngoId": "ngo_01", "ngoName": "Hope Kitchen", "lat": 28.6139, "lng": 77.209, "needLevel": 3, "availableCapacityPlates": 70 }
  ],
  "volunteers": [
    { "volunteerId": "vol_01", "volunteerName": "Riya", "lat": 28.62, "lng": 77.21, "available": true }
  ],
  "allocations": [
    { "allocationId": "alc_01", "donationId": "dnr_01", "ngoId": "ngo_01", "volunteerId": "vol_01", "allocatedPlates": 50, "status": "accepted" }
  ],
  "alerts": [
    { "kind": "deadline", "donationId": "dnr_01", "message": "28 minutes remaining" }
  ]
}
```

---

## 12. Frontend screen → API map

| Screen | Calls |
| --- | --- |
| App boot | `GET /config`, `GET /health`, `GET /me` |
| Demo role switcher | `GET /demo/personas` |
| Donor: estimator | local formula from `/config` and/or `POST /estimate` |
| Donor: AI paste/image | P3 `POST /uploads/presign`, `POST /ai/parse-donation` |
| Donor: confirm form | `POST /donations` |
| Donor: my donations | `GET /donations`, poll |
| Donor: donation detail | `GET /donations/{id}`, `GET /allocations?donationId=`, P2 agent events |
| NGO: profile/demand | `GET /ngos/{id}`, `PATCH /ngos/{id}` |
| NGO: inbox | `GET /allocations?status=matched` |
| NGO: accept/reject | `POST /allocations/{id}/accept`, `/reject` |
| NGO: confirm delivery | P2 `POST /allocations/{id}/deliver` |
| Volunteer: availability | P2 volunteer me endpoints |
| Volunteer: tasks | P2 tasks + volunteer-accept + pickup |
| Impact | `GET /stats` |
| Command centre | P3 `GET /command-centre` |
| Inbox bell | P2 notifications |

---

## 13. UI behaviour the frontend owns

These are client responsibilities even after the API is live:

1. Countdown timer from `safeUntil` and `serverTime`. Turn on alert styling at `warningMinutes`.
2. Poll dashboards every `pollSeconds`. Pause polling when the tab is hidden if you want, but resume immediately on focus.
3. Disable accept/pickup/deliver buttons when `serverTime >= safeUntil`.
4. Keep donor paste text if parse returns fallback.
5. Require the donor to confirm extracted fields before `POST /donations`.
6. Never label `safeUntil` as “safe to eat until”. Use “ redistribution deadline” or “operational deadline”.
7. Label mass/CO2e as estimates and seed data as synthetic.
8. Split mixed cooked/packaged donations in the form.

---

## 14. Safety policy the backend will apply

The blueprint forbids a silent universal 4-hour / 24-hour default. The backend will:

- fail closed to `needs_review` when required handling fields are missing
- compute `safeUntil` only from configured policy + donor-confirmed fields
- refuse new match/accept after `safeUntil`
- require pickup ETA + unload + `SAFETY_BUFFER_MINUTES` to fit before `safeUntil`

P1 operational policy, used only when required fields **are** present, and always labelled operational:

| Category + storage | Window from `cookedAt` or until `expiryDate` |
| --- | --- |
| cooked + `hot_held` | 4 hours |
| cooked + `room_temp` | 2 hours |
| cooked + `refrigerated` | 24 hours |
| cooked + `frozen` | needs_review in P1 |
| packaged + intact + before `expiryDate` | `safeUntil = expiryDate` end of that instant |
| packaged + not intact | needs_review |

These windows are hackathon operational defaults, not scientific certification. They can be tightened later through env config without changing response field names.

---

## 15. Matching behaviour the frontend should expect

P1 matching is deterministic greedy allocation, possibly split across NGOs. It is enough for the demo loop.

Later phases may change `matchSource` to `optimizer` or `agent`, but allocation objects stay the same.

On create:

1. donation stored
2. status `pending` then `matching`
3. zero or more allocations created
4. status becomes `matched`, `partially_matched`, `unmatched`, or `needs_review`

On NGO reject: only that slice is released and replanned. Other slices stay.

---

## 16. Seed data the frontend can rely on in demo

P1 backend seed, once deployed:

- 8 NGOs around Delhi / Noida, mixed veg and non-veg, mixed need levels
- 2 donor personas
- 3 NGO personas bound to 3 of the NGOs
- 4 volunteers (used from P2)
- 1 admin persona
- a few historical delivered donations so `/stats` is not empty

Exact IDs will be listed in `PROGRESS.md` after seeding. Until then, use section 18 mocks.

---

## 17. TypeScript types for the frontend

```ts
export type Role = "donor" | "ngo" | "volunteer" | "admin";
export type EventType = "wedding" | "corporate" | "festival" | "restaurant" | "other";
export type FoodCategory = "cooked" | "packaged";
export type StorageCondition =
  | "hot_held"
  | "room_temp"
  | "refrigerated"
  | "frozen"
  | "packaged_ambient"
  | "packaged_refrigerated";

export interface FoodItem {
  name: string;
  isVeg: boolean;
}

export interface HandlingHistory {
  keptCovered?: boolean;
  temperatureC?: number | null;
  reheated?: boolean;
  packageIntact?: boolean;
  notes?: string;
}

export interface ApiError {
  code: string;
  message: string;
  details?: { field: string; issue: string }[];
}

export interface AllocationSummary {
  allocationId: string;
  ngoId: string;
  ngoName: string;
  volunteerId: string | null;
  allocatedPlates: number;
  status: string;
  responseDeadline: string | null;
  routeEtaMinutes: number | null;
}

export interface Donation {
  donationId: string;
  donorId: string;
  donorName: string;
  eventType: EventType;
  foodItems: FoodItem[];
  plates: number;
  allocatedPlates: number;
  deliveredPlates: number;
  remainingPlates: number;
  category: FoodCategory;
  cookedAt: string | null;
  expiryDate: string | null;
  storageCondition: StorageCondition;
  handlingHistory: HandlingHistory;
  untouchedConfirmed: boolean;
  imageKeys: string[];
  safetyReviewStatus: "approved" | "needs_review" | "rejected";
  safeUntil: string | null;
  createdAt: string;
  matchedAt: string | null;
  acceptedAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  lat: number;
  lng: number;
  addressText: string;
  status: string;
  matchReason: string | null;
  matchSource: "optimizer" | "greedy_fallback" | "agent" | null;
  triedNgoIds: string[];
  rejections: { ngoId: string; reason: string; at: string }[];
  peopleFed: number;
  containsNonVeg: boolean;
  warning: boolean;
  allocations: AllocationSummary[];
  agentLog?: { at: string; action: string; ngoId: string | null; reason: string }[];
  serverTime: string;
}

export interface CreateDonationRequest {
  donorName: string;
  eventType: EventType;
  foodItems: FoodItem[];
  plates: number;
  category: FoodCategory;
  cookedAt?: string | null;
  expiryDate?: string | null;
  storageCondition: StorageCondition;
  handlingHistory: HandlingHistory;
  untouchedConfirmed: true;
  imageKeys?: string[];
  lat: number;
  lng: number;
  addressText: string;
}

export interface CreateDonationResponse {
  donationId: string;
  status: string;
  safetyReviewStatus: string;
  safeUntil: string | null;
  createdAt: string;
  reviewReasons?: string[];
}

export interface EstimateRequest {
  guestsInvited?: number;
  guestsCateredFor?: number;
  guestsAttended: number;
  attendanceMode?: "expected" | "actual";
  eventType: EventType;
  totalPlatesPrepared?: number;
}

export interface EstimateResponse {
  estimatedPlates: number;
  capped: boolean;
  usedGuestsInvitedProxy: boolean;
  attendanceMode: "expected" | "actual";
  formula: string;
  explanation: string;
  inputsUsed: Record<string, string | number>;
}
```

---

## 18. Mock fixtures for frontend start

Use these until `PROGRESS.md` posts a live `VITE_API_BASE_URL`.

**Persona headers for local mocks**

```ts
export const demoDonorHeaders = {
  "X-FeastForward-Demo": "true",
  "X-FeastForward-Role": "donor",
  "X-FeastForward-User-Id": "demo-donor-1",
};

export const demoNgoHeaders = {
  "X-FeastForward-Demo": "true",
  "X-FeastForward-Role": "ngo",
  "X-FeastForward-User-Id": "demo-ngo-1",
  "X-FeastForward-Ngo-Id": "ngo_01",
};
```

**Suggested mock module:** return the JSON examples in sections 7 and 9. For `POST /donations`, return the 202 body, then make `GET /donations/{id}` return `matching` once and `matched` afterwards.

---

## 19. Contract change rule

Frontend and backend both treat this file as source of truth for HTTP shapes.

If a field must change:

1. Update this file first.
2. Note the change at the top of `PROGRESS.md`.
3. Only then change code.

Do not invent extra query params or rename fields in the UI layer.

---

## 20. Registration endpoints

Contract addition, 2026-12-20. These endpoints add the registration workflow. Existing endpoint shapes are unchanged.

The registration page lets a person choose donor, NGO, or volunteer. There is no admin registration option.

The frontend creates the account with Cognito sign-up and confirms the email with the Cognito verification code. After confirmation, the user signs in with Cognito and sends the ID token:

```http
Authorization: Bearer <Cognito ID token>
```

The three applicant endpoints accept this token even when the account has no role group. The email must be confirmed. Demo persona headers are not accepted on these three endpoints.

Cognito user pool: `ap-south-1_thFZSeelY`. App client: `16gufame1b3mltqkhujaa7o1i9`. Region: `ap-south-1`.

After a role is assigned, the current ID token does not contain the new group. The frontend must refresh the Cognito session, or sign in again, before calling role-protected endpoints. Responses from donor registration include `refreshTokenRequired: true`.

### Registration page questions

Donor, button **Register as donor**:

- name
- email, entered during Cognito sign-up
- password, entered during Cognito sign-up

NGO, request for FeastForward approval:

- organisation name
- contact person
- email, entered during Cognito sign-up
- phone
- address
- location: latitude and longitude
- whether the NGO accepts non-vegetarian food
- storage capabilities

Volunteer, request for FeastForward approval:

- name
- email, entered during Cognito sign-up
- phone
- address
- location: latitude and longitude

NGO capacity and demand are not asked during registration. Volunteer availability and vehicle capacity are not asked during registration. The approved NGO or volunteer sets those values later on its profile.

### 20.1 `POST /registrations/donor`

Adds the signed-in account to the Cognito `donor` group immediately.

**Body**

```json
{ "name": "New Donor" }
```

`name` is optional.

**200**

```json
{
  "userId": "cognito-sub",
  "role": "donor",
  "status": "approved",
  "displayName": "New Donor",
  "refreshTokenRequired": true
}
```

Calling it again for an account that is already a donor returns the same 200 response.

**409** if the account already has another role, or if it has a pending NGO or volunteer request.

### 20.2 `POST /registrations/requests`

Creates a pending NGO or volunteer request. The account receives no role until an admin approves the request.

**NGO body**

```json
{
  "requestedRole": "ngo",
  "organisationName": "New Hope Kitchen",
  "contactPerson": "Asha Rao",
  "phone": "9999900123",
  "addressText": "Sector 62, Noida",
  "lat": 28.62,
  "lng": 77.36,
  "acceptsNonVeg": false,
  "storageCapabilities": ["refrigerated", "room_temp"]
}
```

**Volunteer body**

```json
{
  "requestedRole": "volunteer",
  "name": "New Volunteer",
  "phone": "9999900456",
  "addressText": "Lajpat Nagar, New Delhi",
  "lat": 28.57,
  "lng": 77.24
}
```

**201:** registration request object, shown in §20.7.

**400** if a required field is missing or invalid. `capacityPlates`, `demandPlates`, `available`, `availabilityStart`, `availabilityEnd`, and `vehicleCapacityPlates` are rejected because those values are set on the profile after approval.

**403** if `requestedRole` is `admin`.

**409** if the account already has a role or already has a pending request.

### 20.3 `GET /registrations/me`

Returns the caller's current role and latest registration request.

**200**

```json
{
  "userId": "cognito-sub",
  "email": "person@example.com",
  "role": null,
  "request": { "requestId": "reg_01", "status": "pending" }
}
```

`request` is `null` when the account has never submitted a request. The object in `request` has the fields in §20.7. `role` is `null` while the account has no role group.

### 20.4 `GET /registrations/requests`

Admin only. Optional query parameters: `status=pending|approved|rejected` and `requestedRole=ngo|volunteer`.

**200**

```json
{ "items": [] }
```

Each item is a registration request object from §20.7. Items are ordered by `createdAt`, oldest first.

**403** for other roles.

### 20.5 `POST /registrations/requests/{id}/approve`

Admin only. Approves a pending request.

For an NGO request, the backend creates an NGO record with `capacityPlates: 0` and `demandPlates: 0`, sets `custom:ngoId`, and adds the account to the `ngo` group. The NGO sets capacity and demand later with `PATCH /ngos/{id}`.

For a volunteer request, the backend creates a volunteer profile with `available: false` and `vehicleCapacityPlates: 0`, sets `custom:volunteerId`, and adds the account to the `volunteer` group. The volunteer sets availability and vehicle capacity later with `PATCH /volunteers/me`.

**200:** registration request object with `status: "approved"` and the assigned `ngoId` or `volunteerId`.

**404** if the request does not exist. **409** if the request is no longer pending, or if the account already has a different role.

### 20.6 `POST /registrations/requests/{id}/reject`

Admin only.

**Body**

```json
{ "reason": "Phone number could not be confirmed." }
```

`reason` is optional and can contain at most 280 characters.

**200:** registration request object with `status: "rejected"` and `rejectionReason`.

The rejected account receives no role. It can submit a new request or register as a donor.

### 20.7 Registration request object

```json
{
  "requestId": "reg_01",
  "userId": "cognito-sub",
  "email": "person@example.com",
  "requestedRole": "ngo",
  "status": "pending",
  "details": {
    "organisationName": "New Hope Kitchen",
    "contactPerson": "Asha Rao",
    "phone": "9999900123",
    "addressText": "Sector 62, Noida",
    "lat": 28.62,
    "lng": 77.36,
    "acceptsNonVeg": false,
    "storageCapabilities": ["refrigerated", "room_temp"]
  },
  "createdAt": "2026-12-20T04:30:00.000Z",
  "updatedAt": "2026-12-20T04:30:00.000Z",
  "reviewedBy": null,
  "reviewedAt": null,
  "rejectionReason": null,
  "ngoId": null,
  "volunteerId": null
}
```

`status` is `pending`, `approved`, or `rejected`. For a volunteer request, `details` contains `name`, `phone`, `addressText`, `lat`, and `lng`.

### Registration errors

| HTTP | `code` | When |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` | Missing or invalid Cognito ID token |
| 403 | `FORBIDDEN` | Email not confirmed, admin role requested, or caller is not an admin |
| 503 | `REGISTRATION_UNAVAILABLE` | Cognito is not configured on this API, including the local API unless Cognito IDs are set |
