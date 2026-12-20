# FeastForward frontend

React, Vite, TypeScript and Tailwind. HTTP shapes follow [`docs/API_CONTRACTS.md`](../docs/API_CONTRACTS.md).

## Run

```bash
npm install
npm run dev        # http://localhost:5173
```

It calls the local API at `http://127.0.0.1:3000` by default (start it as described in the root README).
Open it as `localhost:5173`: the API's CORS list does not allow other ports.

To run without an API:

```bash
VITE_USE_MOCKS=true npm run dev
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://127.0.0.1:3000` | API to call |
| `VITE_USE_MOCKS` | `false` | `true` uses the contract fixtures |

Copy `.env.example` to `.env.local` to keep your settings. Other commands: `npm run build`, `npm run lint`, `npm run preview`.

## How it fits together

- `src/api/`: the typed client. Import everything from `src/api`; only `client.ts` calls `fetch`. It adds the demo persona headers and throws `ApiRequestError` (show `message`, branch on `code`).
- `src/api/mocks/`: read-only contract fixtures, plus creating a donation (`matching` on the first detail read, then `matched`). Accept, reject, pickup, deliver and PATCH are not mocked.
- `src/app/`: loads `/config` and `/demo/personas` at startup. `useApp()` gives you `config`, `persona`, `personas` and `setPersona`. The chosen persona's user id is saved in localStorage as `ff.demoPersona`.
- `src/components/ApiView.tsx`: loading skeleton, error and "not available yet" (404) states around a request. The volunteer endpoints return 404 on a backend without Phase 2.
- `src/lib/useApi.ts`: loading and polling. Pass `pollSeconds` from `useApp().config`; polling pauses while the tab is hidden.
- `src/components/Countdown.tsx`: time left to the operational deadline, on the server's clock.
- `src/app/ToastContext.ts`: `useToast().showError(message)` for failed actions. Failed page loads show a retry card instead.
- `src/components/QuickPost.tsx`: "Quick post with AI", shown only when `/config` has `aiParseEnabled: true`.
- `src/pages/`: `/donor` (list), `/donor/new` (form and estimator), `/donor/donations/:id` (live detail), `/ngo` (inbox and profile), `/volunteer` (availability and tasks), `/impact`.
