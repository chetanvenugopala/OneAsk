# Backend and frontend integration handoff

## What is implemented

This checkout has a Ruby HTTP API backed by SQLite locally or PostgreSQL when `ONEASK_DATABASE_URL` is set, and a Vite/React public brief composer. API implementation is in `backend/oneask.rb`; `backend/server.rb` starts the local WEBrick service, while `backend/vercel_handler.rb` adapts serverless requests. Vite proxies `/api` to the local backend during development. A developer dashboard is not implemented.

For local commands, the health indicator, deployment caveats, and troubleshooting, see the [Operations Guide](operations-guide.md).

The backend provides persistent briefs, fixed checklist questions ordered by blocker rank, quote validation, per-item developer review and final brief approval, before/after brief revision snapshots, a deliverables checklist, manually requested follow-up drafts, and text-based PDF export after approval. Public questionnaire links and client-answer endpoints are disabled.

The public health endpoint checks database readiness and returns safe runtime capabilities. The footer displays the result and provides a manual retry button. The public page is a demo with clickable prompt examples; billing, checkout, and subscription management are not implemented.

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
| `ONEASK_ALLOWED_ORIGIN` | `http://localhost:5173` | Allowed CORS origin. `http://127.0.0.1:5173` is also allowed for local development. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | `25` | Upstream read timeout for AI refinement. |
| `ONEASK_RATE_LIMIT_MAX` | `20` | Requests allowed per client address for `/api/refine` per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | `60` | Sliding-window duration for those public API routes. |
| `ONEASK_RATE_LIMIT_MAX_CLIENTS` | `10000` | Maximum in-memory client buckets for the public API limiter. |
| `ONEASK_RATE_LIMIT_CLEANUP_SECONDS` | `30` | Interval for pruning expired limiter buckets. |
| `HOST` | `127.0.0.1` | Backend bind interface. |
| `PORT` | `8000` | Backend HTTP port. |
| `OPENAI_API_KEY` | Unset | Optional OpenAI-compatible extraction. If unset, built-in local text rules process common brief details without a provider. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model used for structured extraction. |

Without `OPENAI_API_KEY`, built-in rules extract common, explicitly stated details across the fixed checklist. Each extracted item uses its complete source sentence as evidence; unmatched fields remain `missing`, and statements containing explicit uncertainty or negation become unapproved `assumption` items. This conservative local extraction covers common purpose, audience, pages, features, content, branding, domain/hosting, timeline, integrations, budget, and maintenance signals, but is not a general-purpose language model. With a provider configured, the backend sends the source message for structured extraction and independently rejects any `confirmed` item whose quote is not an exact substring of the original source. Provider failure returns an error and does not create a partial brief. AI-provider URLs must use HTTPS except for loopback URLs used during local development.

Before AI extraction or refinement, the server masks detected email, phone-number, and UPI-like values and restores them in the parsed response before evidence validation. This reduces exposure of common contact details, but pattern-based masking cannot guarantee that all personal or sensitive information is removed. Do not include information that should not be sent to the configured provider.

## Authentication and link behavior

- Every `/api/briefs...` route requires `Authorization: Bearer <ONEASK_ADMIN_TOKEN>`. `GET /api/health` is public.
- The public health route runs `SELECT 1` against the configured database. Healthy responses identify the storage adapter and schema version and report whether extraction uses local rules or a configured AI provider. A failed database check returns HTTP `503`; details are logged server-side and are not included in the response.
- There are no user accounts, roles, or per-brief ownership records. The configured admin token is shared by all developer clients and is suitable only for a trusted local/self-hosted setup.
- `POST /api/public/briefs` is limited to five submissions per IP per 15 minutes in process memory. It accepts `mode: "fast"` (local rules) or `mode: "thorough"` (configured extractor; local rules when no model key is set) and returns the brief, deliverables, and next question. `/api/refine` uses the configured per-IP sliding window, also in process memory. Limits are not shared across serverless instances and are not a distributed production limiter.
- Client answers are not collected through a separate questionnaire. Users can copy the next unanswered question into their own client conversation.
- CORS allows the configured origin and local Vite origins on ports 5173 and 5174. The local server binds to loopback by default. This is not a production deployment/security guarantee.

## Data model

SQLite or PostgreSQL stores the following data (SQLite schema changes are guarded by `PRAGMA user_version`; PostgreSQL uses a migration lock and a schema-version table):

- `briefs`: ID, original source message, creation time, last update time, final approval time.
- `brief_items`: one row per fixed website checklist key; state is `confirmed`, `missing`, or `assumption`; includes value, evidence quote, choices, rank, assumption approval flag, and developer review flag.
- `deliverables`: fixed checklist entries with completion state.
- `follow_ups`: generated draft history; drafts are not sent automatically.
- `brief_versions`: numbered before/after snapshots recording the action and actor for each brief revision.

The fixed checklist and its priority order live in `OneAsk::CHECKLIST` in `backend/oneask.rb`. Higher rank is asked first. “Not sure” (and explicit equivalents) in the original project notes becomes an unapproved assumption; other extracted facts require exact source evidence.

Brief status is `collecting` while any checklist item is Missing, `needs_approval` while an assumption awaits review, `ready_for_review` while any developer item review remains, `ready_for_approval` after all items are reviewed, and `approved` after final developer approval. Any later item edit or deliverables edit clears the final approval timestamp.

## API contract

All JSON request bodies must be objects and are limited to 1 MB. `source_text` is required and limited to 20,000 characters. Errors use:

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
| `GET /api/health` | Public | Read-only readiness check. Returns `status`, database check (`adapter`, `schema_version` when healthy), and non-secret extraction/refinement capabilities; returns `503` with a generic degraded state if the database probe fails. |
| `POST /api/refine` | Public | Accept `{ "prompt": "..." }` (or legacy `source_text`), run AI refinement, and return a structured result; returns `503 ai_not_configured` without an API key. |
| `POST /api/public/briefs` | Public | Create a brief from `{ "source_text": "...", "mode": "fast", "question_overrides": { "audience": "..." } }` without admin auth; mode defaults to `thorough`; limited to five requests/IP/15 minutes per process; returns `201` with `brief` and `deliverables`. The brief contains the next unanswered question. Overrides must use known checklist keys and non-empty questions up to 500 characters; ranks remain fixed. |
| `POST /api/briefs` | Admin | Create a brief from `{ "source_text": "...", "question_overrides": { "audience": "..." } }`; returns `201` with the brief, fixed checklist items, `next_question`, and `deliverables`. |
| `GET /api/briefs?limit=50&cursor=...` | Admin | List briefs with status and missing/approval counts. `limit` is 1–100; response includes `next_cursor` or `null`. |
| `GET /api/briefs/:id` | Admin | Read source, all items, evidence, approval state, and next question. |
| `GET /api/briefs/:id/versions` | Admin | Read ordered before/after snapshots for brief creation and subsequent changes. |
| `PATCH /api/briefs/:id/items/:key` | Admin | Review/edit an item. Allowed fields: `status`, `value`, `evidence_quote`, `reviewed`, `approved`. A `confirmed` state requires a non-empty quote matching the original project notes exactly; uncertain statements cannot be marked confirmed. Set `approved: true` to approve an assumption after review. Any item patch defaults `reviewed` to true. |
| `POST /api/briefs/:id/follow-up` | Admin | Immediately create and persist a draft containing a follow-up question for the highest-ranked missing blocker; returns the text. |
| `GET /api/briefs/:id/follow-ups` | Admin | List manually generated drafts, newest first. |
| `POST /api/briefs/:id/approve` | Admin | Finalize a brief only when no checklist item is Missing, all assumptions are approved, and every item has been reviewed. |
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

Example health response:

```json
{
  "status": "ok",
  "checks": {
    "database": {
      "status": "ok",
      "adapter": "postgresql",
      "schema_version": 3
    }
  },
  "capabilities": {
    "extraction": "ai",
    "prompt_refinement": true
  }
}
```

The health endpoint never returns credentials, connection strings, user content, or exception messages. The footer's **Check again** action reruns this request; it is a basic readiness indicator and does not replace monitoring or alerting.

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

The public brief response includes `brief.next_question` when any checklist items remain missing. This is a question for the user to ask directly; clients do not submit answers through OneAsk. Final developer approval returns `{ "brief": { ... } }` with `status: "approved"`; the PDF route returns binary PDF data rather than JSON.

## Product scope and remaining work

Implemented API workflows support website briefs, fixed checklist questions, assumption review, developer item review, final developer approval, deliverable completion, manually requested follow-up drafts, and PDF export. The supplied brief’s out-of-scope items remain out of scope: payments and checkout, chat, voice notes, and non-website projects.

The backend does not send follow-up messages or email reminders. The PDF is a text-based document, not a fillable AcroForm. The developer dashboard is not implemented.

The public composer keeps request text and interaction state in memory only; it does not persist drafts or checklist state in browser storage. The follow-up editor drafts a message containing the highest-priority unanswered question; copying or opening the prefilled WhatsApp URL is user initiated, and the application does not send it.

The checked-in Vercel functions expose health, public brief creation, and prompt refinement. The Vercel function adapter defaults SQLite to `/tmp/oneask.sqlite3`. Serverless files are ephemeral and instances may not share that database, so Vercel deployment is a demo path only and must not be used for durable brief storage. Before public production deployment, use a durable managed database and distributed rate limiting, add operational monitoring/backups, and configure HTTPS and production CORS. The SQLite/local HTTP service is a self-hosted starting backend, not a production multi-user service.
