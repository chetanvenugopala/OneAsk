# Backend and frontend integration handoff

## What is implemented

This checkout has a Ruby HTTP API backed by SQLite and a Vite/React public brief composer and client questionnaire. API implementation is in `backend/oneask.rb`; `backend/server.rb` starts the local WEBrick service, while `backend/vercel_handler.rb` adapts serverless requests. Vite proxies `/api` to the local backend during development. A developer dashboard is not implemented.

The backend provides persistent briefs, fixed checklist questions ordered by blocker rank, quote validation, hashed/revocable client-link tokens, sequential client answers, assumption approvals, per-item developer review and final brief approval, before/after brief revision snapshots, a deliverables checklist, timed no-reply follow-up drafts, and text-based PDF export after approval.

## Run locally

Install the JavaScript and Ruby dependencies (Node.js 20+ and Ruby 3+):

```sh
npm ci
bundle install
```

Start the Vite frontend in one terminal:

```sh
npm run dev
```

Start the backend in another:

```sh
export ONEASK_ADMIN_TOKEN="$(ruby -rsecurerandom -e 'puts SecureRandom.hex(32)')"
export ONEASK_PUBLIC_APP_URL="http://localhost:5173"
npm run backend
```

The API defaults to `http://127.0.0.1:8000`; SQLite data is stored at `backend/data/oneask.sqlite3`. The server binds to loopback unless `HOST` is explicitly changed. For the backend test suite, run `npm run test:backend`.

### Production database

Vercel functions do not share persistent files, so do not use the default SQLite database for production. Create a managed PostgreSQL database (for example, Neon), then set `ONEASK_DATABASE_URL` in the Vercel project's Production and Preview environments to its connection URL. The Ruby API will use PostgreSQL when this variable is present; local development and tests continue to use SQLite. The database must allow SSL connections from Vercel and the URL must remain a server-only secret.

### Environment variables

| Name | Default | Description |
|---|---|---|
| `ONEASK_ADMIN_TOKEN` | Required | Shared Bearer token for developer routes; must be at least 32 bytes. Server startup fails if absent or too short. |
| `ONEASK_DB_PATH` | `backend/data/oneask.sqlite3` | SQLite database file. |
| `ONEASK_DATABASE_URL` | Unset | Optional PostgreSQL connection URL. Set this to a durable managed database for Vercel deployments; it takes precedence over SQLite. |
| `ONEASK_PUBLIC_APP_URL` | Empty | Frontend URL used to construct `client_url` when a link is created. |
| `ONEASK_ALLOWED_ORIGIN` | `http://localhost:5173` | Allowed CORS origin. `http://127.0.0.1:5173` is also allowed for local development. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | `25` | Upstream read timeout for AI refinement. |
| `ONEASK_RATE_LIMIT_MAX` | `20` | Requests allowed per client address for `/api/refine` and public client-link routes per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding-window duration for those public API routes. |
| `ONEASK_RATE_LIMIT_MAX_CLIENTS` | `10000` | Maximum in-memory client buckets for the public API limiter. |
| `ONEASK_RATE_LIMIT_CLEANUP_SECONDS` | `30` | Interval for pruning expired limiter buckets. |
| `ONEASK_FOLLOW_UP_AFTER_HOURS` | `72` | Delay from when the current question is first served by its client link before one follow-up draft is created. Must be positive. |
| `ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS` | `60` | Background check interval for overdue questions. Must be positive. |
| `HOST` | `127.0.0.1` | Backend bind interface. |
| `PORT` | `8000` | Backend HTTP port. |
| `OPENAI_API_KEY` | Unset | Optional OpenAI-compatible extraction. If unset, built-in local text rules process common brief details without a provider. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used for structured extraction. |

Without `OPENAI_API_KEY`, built-in rules extract common, explicitly stated details across the fixed checklist. Each extracted item uses its complete source sentence as evidence; unmatched fields remain `missing`, and statements containing explicit uncertainty or negation become unapproved `assumption` items. This conservative local extraction covers common purpose, audience, pages, features, content, branding, domain/hosting, timeline, integrations, budget, and maintenance signals, but is not a general-purpose language model. With a provider configured, the backend sends the source message for structured extraction and independently rejects any `confirmed` item whose quote is not an exact substring of the original source. Provider failure returns an error and does not create a partial brief. AI-provider URLs must use HTTPS except for loopback URLs used during local development.

Before AI extraction or refinement, the server masks detected email, phone-number, and UPI-like values and restores them in the parsed response before evidence validation. This reduces exposure of common contact details, but pattern-based masking cannot guarantee that all personal or sensitive information is removed. Do not include information that should not be sent to the configured provider.

## Authentication and link behavior

- Every `/api/briefs...` route requires `Authorization: Bearer <ONEASK_ADMIN_TOKEN>`. `GET /api/health` is public.
- There are no user accounts, roles, or per-brief ownership records. The configured admin token is shared by all developer clients and is suitable only for a trusted local/self-hosted setup.
- A client link is an unguessable random token; only its SHA-256 hash is stored. The raw token is returned once by link creation. A link remains active until revoked; expiry is not implemented.
- `POST /api/public/briefs` is limited to five submissions per IP per 15 minutes in process memory. It accepts `mode: "fast"` (local rules) or `mode: "thorough"` (configured extractor; local rules when no model key is set) and returns a client token/link. `/api/refine` and client-link routes use the configured per-IP sliding window, also in process memory. Limits are not shared across serverless instances and are not a distributed production limiter.
- Client-link routes expose the current highest-ranked missing question and pending assumption approvals, not the original source text or the full developer brief. Clients do not need an account.
- CORS allows the configured origin and local Vite origins on ports 5173 and 5174. The local server binds to loopback by default. This is not a production deployment/security guarantee.

## Data model

SQLite stores (schema changes are guarded by `PRAGMA user_version` and lookup indexes):

- `briefs`: ID, original source message, creation time, last update time, final approval time.
- `brief_items`: one row per fixed website checklist key; state is `confirmed`, `missing`, or `assumption`; includes value, evidence quote, choices, rank, client approval flag, and developer review flag.
- `share_links`: one active token hash per brief, with revocation state.
- `answers`: append-only client answer history with a flag for recognized uncertainty.
- `deliverables`: fixed checklist entries with completion state.
- `follow_ups`: generated draft history; drafts are not sent automatically.
- `question_prompts`: first-served timestamp and draft-created timestamp for each checklist question, used to make overdue draft generation idempotent.
- `brief_versions`: numbered before/after snapshots recording the action and actor for each brief revision.

The fixed checklist and its priority order live in `OneAsk::CHECKLIST` in `backend/oneask.rb`. Higher rank is asked first. “Not sure” (and explicit equivalents) becomes an unapproved assumption; other non-empty answers become confirmed with the exact answer as evidence. Answers must be submitted for the currently active question, so clients cannot skip ahead.

Brief status is `collecting` while any checklist item is Missing, `needs_approval` while an assumption awaits the client, `ready_for_review` while any developer item review remains, `ready_for_approval` after all items are reviewed, and `approved` after final developer approval. Any later answer, item edit, approval change, or deliverables edit clears the final approval timestamp.

## API contract

All JSON request bodies must be objects and are limited to 1 MB. `source_text` is required and limited to 20,000 characters; client answers are required and limited to 2,000 characters. Errors use:

```json
{
  "error": {
    "code": "validation_error",
    "message": "source_text is required."
  }
}
```

| Method and path | Access | Behavior |
|---|---|---|
| `GET /api/health` | Public | `{ "status": "ok" }`. |
| `POST /api/refine` | Public | Accept `{ "prompt": "..." }` (or legacy `source_text`), run AI refinement, and return a structured result; returns `503 ai_not_configured` without an API key. |
| `POST /api/public/briefs` | Public | Create a brief from `{ "source_text": "...", "mode": "fast", "question_overrides": { "audience": "..." } }` without admin auth; mode defaults to `thorough`; limited to five requests/IP/15 minutes per process; returns `201` with `brief`, `deliverables`, and a `client_token`/`client_url`. Overrides must use known checklist keys and non-empty questions up to 500 characters; ranks remain fixed. |
| `POST /api/briefs` | Admin | Create a brief from `{ "source_text": "...", "question_overrides": { "audience": "..." } }`; returns `201` with the brief, fixed checklist items, `next_question`, and `deliverables`. |
| `GET /api/briefs?limit=50&cursor=...` | Admin | List briefs with status, missing/approval counts, and link state. `limit` is 1–100; response includes `next_cursor` or `null`. |
| `GET /api/briefs/:id` | Admin | Read source, all items, evidence, approval state, and next question. |
| `GET /api/briefs/:id/versions` | Admin | Read ordered before/after snapshots for brief creation and subsequent changes. History is not exposed through public client links. |
| `PATCH /api/briefs/:id/items/:key` | Admin | Review/edit an item. Allowed fields: `status`, `value`, `evidence_quote`, `reviewed`. A `confirmed` state requires a non-empty quote matching the original message or a saved answer for that same checklist key exactly; uncertain answers cannot be marked confirmed. Changing an assumption resets its client approval. Only the client link can approve assumptions. Any item patch defaults `reviewed` to true. |
| `POST /api/briefs/:id/share-link` | Admin | Create/rotate link token; returns `token`, `api_url`, and configured `client_url` (or `null`). |
| `DELETE /api/briefs/:id/share-link` | Admin | Revoke the active client link. |
| `GET /api/client-links/:token` | Link token | Return the next question, completion state, and pending assumption approvals. |
| `POST /api/client-links/:token/answers` | Link token | Submit `{ "key": "audience", "answer": "..." }` for only the current question. |
| `POST /api/client-links/:token/approvals` | Link token | Approve an assumption with `{ "key": "...", "approved": true }`, or replace its value with `{ "key": "...", "correction": "..." }`; corrected assumptions remain pending until approved. |
| `POST /api/briefs/:id/follow-up` | Admin | Immediately create and persist a draft for the highest-ranked missing blocker; returns the text. |
| `GET /api/briefs/:id/follow-ups` | Admin | List generated drafts, newest first. Includes drafts created by the no-reply sweeper. |
| `POST /api/briefs/:id/approve` | Admin | Finalize a brief only when no checklist item is Missing, all client assumptions are approved, and every item has been reviewed. |
| `GET /api/briefs/:id/deliverables` | Admin | Read the fixed deliverables checklist. |
| `PATCH /api/briefs/:id/deliverables/:key` | Admin | Update `{ "done": true }` for one item. |
| `GET /api/briefs/:id/export.pdf` | Admin | Download a text-based PDF containing the source, items, evidence, approval state, and deliverables; returns `409 brief_not_approved` until final approval. |

Example create request:

```sh
curl -X POST http://localhost:8000/api/briefs \
  -H "Authorization: Bearer $ONEASK_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"source_text":"We need a booking website for our bakery."}'
```

Example brief response (shortened):

```json
{
  "brief": {
    "id": "generated-uuid",
    "status": "collecting",
    "items": [
      {
        "key": "purpose",
        "label": "Website goal",
        "status": "missing",
        "value": null,
        "evidence_quote": null,
        "approved": false,
        "reviewed": false
      }
    ],
    "next_question": {
      "key": "purpose",
      "question": "What should the website help your business or organization accomplish?",
      "choices": ["Share information", "Get inquiries", "Sell products", "Take bookings", "Not sure"]
    }
  }
}
```

`GET /api/client-links/:token` returns a client-safe shape:

```json
{
  "brief_id": "generated-uuid",
  "status": "collecting",
  "complete": false,
  "question": {
    "key": "purpose",
    "label": "Website goal",
    "prompt": "What should the website help your business or organization accomplish?",
    "choices": ["Share information", "Get inquiries", "Sell products", "Take bookings", "Not sure"]
  },
  "pending_approvals": []
}
```

Client-link answers can be plain text or one of the returned suggested choices. Answers containing explicit uncertainty are recorded as assumptions; other non-empty free text is recorded as confirmed with that exact answer as its evidence. Final developer approval returns `{ "brief": { ... } }` with `status: "approved"`; the PDF route returns binary PDF data rather than JSON.

## Product scope and remaining work

Implemented API workflows support website briefs, fixed checklist questions, one-at-a-time client answers, assumption approvals, developer item review, final developer approval, deliverable completion, timed follow-up draft generation, and PDF export. When the current question is first served through the client link, the backend records the time. If it remains the highest-ranked Missing item without an answer for 72 hours (configurable), the running backend creates one draft; it does not send the draft. The scheduler checks on startup and at the configured interval. The supplied brief’s out-of-scope items remain out of scope: payments, chat, voice notes, and non-website projects.

The backend does not send follow-up messages or email reminders. The PDF is a text-based document, not a fillable AcroForm. The public composer and client questionnaire are integrated; the developer dashboard is not. Any future developer surface must keep the admin Bearer token out of public client pages.

The composer stores request drafts, reusable questions (up to 30), selected question overrides, and acceptance-checklist progress in browser local storage. These are device-local conveniences, not shared or server-backed records. The share-ready follow-up editor drafts a message for the highest-priority unanswered item; copying or opening the prefilled WhatsApp URL is user initiated, and the application does not send it.

The checked-in Vercel functions expose health, public brief creation, prompt refinement, and client-link lifecycle routes. The Vercel function adapter defaults SQLite to `/tmp/oneask.sqlite3`. Serverless files are ephemeral and instances may not share that database, so Vercel deployment is a demo path only and must not be used for durable brief storage. Before public production deployment, replace the shared-token model with account-scoped authorization, use a durable managed database and distributed rate limiting, add operational monitoring/backups, and configure HTTPS and production CORS. The SQLite/local HTTP service is a self-hosted starting backend, not a production multi-user service.
