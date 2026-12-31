# OneAsk Operations Guide

This guide explains how to run OneAsk, understand its request lifecycle, inspect service readiness, and diagnose common failures. It describes the behavior implemented in this repository; it is not a promise that a hosted deployment has every optional service configured.

For route payloads and the full API matrix, use the [backend/frontend handoff](backend-frontend-handoff.md#api-contract). For component boundaries and diagrams, use the [architecture guide](ARCHITECTURE.md).

## What the public app does

The public page accepts a website project request and creates a structured brief. It does not create an account, expose a client questionnaire, or provide a payment checkout.

The six example cards are interactive buttons. Selecting one places its sample text in the composer and focuses the input. The user can edit the sample or submit it as-is.

The composer displays a local clarity estimate while the user types. This is a set of keyword checks, not an AI judgment and not a substitute for reviewing the extracted brief.

When submitted, the brief extraction endpoint identifies checklist facts, checks that confirmed facts have exact source quotes, records unsupported fields as missing, and can mark uncertain statements as assumptions.

The result displays the original request, source-backed items, missing questions, and generated deliverables. The highest-priority missing question is shown first.

The optional refinement request converts notes into a formatted Markdown brief when an AI provider is configured. Without a provider key, extraction can still run locally; refinement is not available.

The result view does not send messages. Copying a follow-up question or opening the user's WhatsApp app requires an explicit click.

## Request lifecycle

```mermaid
sequenceDiagram
  actor User
  participant Browser as OneAsk browser UI
  participant API as Ruby API
  participant DB as Configured database
  participant Model as Optional AI provider

  User->>Browser: Enter or choose request
  Browser->>API: GET /api/health on page load
  API->>DB: SELECT 1
  DB-->>API: Database responds
  API-->>Browser: Readiness and non-secret capabilities
  User->>Browser: Submit request
  par Brief extraction
    Browser->>API: POST /api/public/briefs
    API->>DB: Persist brief, checklist, deliverables and version
    DB-->>API: Saved data
    API-->>Browser: Brief and next question
  and Optional prompt refinement
    Browser->>API: POST /api/refine
    API->>Model: HTTPS request if configured
    Model-->>API: Structured Markdown content
    API-->>Browser: Refined prompt or configuration error
  end
  Browser-->>User: Show result and unanswered questions
```

The browser runs the health request once on initial render. Use **Check again** in the footer to run it again manually.

Health status is only a point-in-time database and configuration check. It does not guarantee that an AI provider is reachable, that future extraction requests will succeed, or that serverless instances share the same database.

The extraction request and optional refinement request are separate. A failed refinement does not imply the brief-extraction request failed; the brief endpoint returns its own result or error.

## Processing stages shown in the UI

The result panel presents five stages so users can inspect how a brief was assembled:

1. **Reading the client request:** Displays the submitted source text.
2. **Extracting confirmed details:** Shows checklist facts that were supported by exact source text.
3. **Flagging assumptions for approval:** Lists assumptions, or explicitly says when none were identified.
4. **Preparing the deliverables:** Lists the standard deliverable checklist returned by the API.
5. **Ranking follow-up questions:** Lists missing-item questions in priority order.

During submission, the progress indicator advances through these stages. The extraction result is still determined by the API response; progress animation does not stand in for a saved or verified result.

`confirmed` means an extracted value has a quote that matches the original source. `assumption` means the wording is uncertain or the value was not established as fact. `missing` means the brief has no supported value for that checklist item.

Do not treat an AI response as authoritative merely because it is structured. The backend validates quote evidence before it accepts a fact as confirmed.

## Runtime readiness

`GET /api/health` is public and does not require the developer token. A healthy response includes:

| Field | Meaning |
|---|---|
| `status` | `ok` when the configured database answers the probe; `degraded` otherwise. |
| `checks.database.status` | `ok` after a successful `SELECT 1`; `unavailable` if the probe fails. |
| `checks.database.adapter` | `sqlite` or `postgresql`; present only when the check succeeds. |
| `checks.database.schema_version` | Current schema version reported by the selected adapter. |
| `capabilities.extraction` | `local_rules` when no AI key is configured, or `ai` when it is. |
| `capabilities.prompt_refinement` | Whether an AI key is configured for the refinement endpoint. |

Example:

```json
{
  "status": "ok",
  "checks": {
    "database": {
      "status": "ok",
      "adapter": "sqlite",
      "schema_version": 3
    }
  },
  "capabilities": {
    "extraction": "local_rules",
    "prompt_refinement": false
  }
}
```

When the database probe fails, the endpoint responds with HTTP `503` and a generic message:

```json
{
  "status": "degraded",
  "checks": {
    "database": {
      "status": "unavailable"
    }
  },
  "capabilities": {
    "extraction": "local_rules",
    "prompt_refinement": false
  }
}
```

The health endpoint intentionally does not return database connection strings, API keys, exception text, brief data, or IP addresses. The backend writes the exception class and message to its server log to aid a trusted operator.

The footer maps a valid healthy response to a short status line with the adapter, schema version, and configured extraction capabilities. If the check fails or the response is malformed, the footer says the service could not be reached and offers **Check again**.

## Local development

### Prerequisites

- Node.js 20 or newer with npm.
- Ruby 3 or newer with Bundler.
- SQLite support for the default local database.

### Install dependencies

```sh
npm ci
bundle install
```

### Start the backend

The API requires a server-side admin token even if you are only testing public extraction routes. Generate a local token rather than reusing a production value:

```sh
export ONEASK_ADMIN_TOKEN="$(ruby -rsecurerandom -e 'puts SecureRandom.hex(32)')"
npm run backend
```

The local API binds to `127.0.0.1:8000` by default. Local SQLite data is stored at `backend/data/oneask.sqlite3`.

### Start the frontend

In another terminal:

```sh
npm run dev
```

Vite serves the app on port 5173 and proxies `/api` requests to `http://127.0.0.1:8000`. The browser's service status should report the database adapter after both servers are running.

Verify the API directly:

```sh
curl --fail-with-body http://127.0.0.1:8000/api/health
```

If `curl` returns a connection error, verify the backend terminal is still running and listening on the configured `HOST` and `PORT`. If it returns HTTP `503`, inspect the backend log for the health-check exception.

For supported environment variables and the exact database configuration, see [Setup and Environment Variables](../README.md#setup-and-environment-variables).

## Storage and deployment

### Local SQLite

SQLite is the default for local development. `ONEASK_DB_PATH` can select another database file. The schema is versioned and migrations run when the API app starts.

Local development creates the database directory with restricted permissions and sets the SQLite file to owner read/write permissions.

Do not place the database under a publicly served directory. Do not commit the database file or copy it to a public artifact bucket.

### PostgreSQL

When `ONEASK_DATABASE_URL` is set, the PostgreSQL adapter takes precedence over SQLite. Set it only in the backend environment, never in a `VITE_` variable or browser bundle.

Use a managed PostgreSQL database for durable hosted records. Ensure the provider accepts the application's TLS connection and that the deployment has the `pg` gem installed.

The PostgreSQL migration code uses an advisory lock and a dedicated schema-version table. The SQLite schema uses `PRAGMA user_version`; the health endpoint reports the version from the active adapter.

### Vercel

Vercel function instances do not share local files. The default `/tmp/oneask.sqlite3` path is ephemeral; it is unsuitable for durable production data.

For a hosted deployment that must retain briefs, configure `ONEASK_DATABASE_URL` in the appropriate server-side deployment environments. Do not assume that preview, production, and local environments point to the same database.

Public extraction rate limits are held in process memory. They are not a distributed limiter and may not be shared across Vercel instances.

Deployments that expose only the checked-in function entrypoints have health, public brief creation, and prompt refinement functions. The authenticated `/api/briefs...` routes are implemented in the shared Ruby app and local server, but there is no public developer dashboard in this repository.

Before using a hosted instance with real client requests, verify the database configuration, persistence behavior, CORS allowlist, server-side secrets, logs, backups, and rate-limit requirements for that deployment.

## AI provider configuration

Without `OPENAI_API_KEY`, extraction uses local rules and refinement returns `503 ai_not_configured`.

With an API key, set `OPENAI_BASE_URL` and `OPENAI_MODEL` only when using an OpenAI-compatible provider. External provider URLs must use HTTPS; loopback URLs are permitted for local development.

Before making upstream extraction or refinement calls, the backend masks common email, phone-number, and UPI-like patterns. This pattern-based masking is incomplete: names, business information, and other text remain in the request, and unrecognized personal data may pass through.

Do not paste information that should not be sent to the configured provider. A health status of `AI extraction` means a key is configured; it does not confirm the provider is reachable or that the key is valid.

Provider errors are returned as request errors; the API does not silently replace a failed configured-provider response with a partial AI-generated brief. Local rule extraction is used when the configured mode does not request AI or when no provider key is set according to the route behavior documented in the [API handoff](backend-frontend-handoff.md#api-contract).

## Access control and data handling

The public app does not ask users to sign in. Public brief creation is rate-limited per client IP in process memory.

Developer `/api/briefs...` routes require `Authorization: Bearer <ONEASK_ADMIN_TOKEN>`. The token is a shared backend secret, not a user account, and the repository does not include a browser-based dashboard for those routes.

Never put `ONEASK_ADMIN_TOKEN`, `ONEASK_DATABASE_URL`, or `OPENAI_API_KEY` in frontend source, a `VITE_` environment variable, a URL, a screenshot, or a public issue.

The app does not collect client responses through a questionnaire. Existing old databases can retain records from earlier versions, but the retired questionnaire routes are no longer available and new schema migrations do not create their tables.

Application code does not provide an automated retention purge, delete-brief API, or self-serve deletion button. Use the configured database operator's controlled retention and backup procedures; review [Privacy Policy](../PRIVACY_POLICY.md) before publishing a deployment.

The application has no billing processor, payment collection, checkout route, or subscription model. The reusable template can render illustrative priced plans when supplied with plan data, but the live OneAsk page supplies prompt examples and does not charge users.

## Common failures

| Symptom | Likely explanation | Operator action |
|---|---|---|
| Footer says the API or database could not be reached | API is stopped, proxy/origin is incorrect, database connection failed, or health JSON is malformed. | Run `curl` against `/api/health`, confirm host/port, then inspect the backend log. |
| Health returns `503` | The database `SELECT 1` failed. | Check local file permissions and path, or check server-side PostgreSQL configuration and availability. |
| Brief submission returns HTTP `429` | The per-process public brief limit was exceeded. | Wait for the configured window to expire; the default public brief limit is five requests per IP per 15 minutes. |
| Refinement returns `503 ai_not_configured` | `OPENAI_API_KEY` is absent from the backend environment. | Configure the server-side key if refinement is required; brief extraction can still use local rules. |
| Refinement reports a provider error | The key, provider URL, model, quota, network, or provider response may be invalid. | Inspect the backend error response and server-side provider logs; verify HTTPS and provider settings. |
| A fact is marked missing | Local extraction did not find evidence, AI omitted it, or evidence did not match the source exactly. | Ask the client the displayed question or review the source text; do not promote unsupported content to confirmed. |
| A fact is marked assumption | The source contains uncertainty or the extraction could not establish it as confirmed. | Keep the distinction visible and seek approval through a trusted developer workflow. |
| Previously saved hosted briefs disappear | The deployment may be using ephemeral serverless SQLite storage or a different database environment. | Configure `ONEASK_DATABASE_URL` and verify environment scoping before creating production records. |
| Public and developer records appear separate | Requests may be served by different environments or serverless instances with ephemeral storage. | Check deployment URL, database host/schema, and that both environments use the intended durable database. |
| A developer route returns `401` | The Bearer token is missing, invalid, or configured differently in that process. | Confirm the server-side token and send it in the Authorization header; never send it in a query parameter. |

## Verification

Run the frontend checks after changes to React or TypeScript:

```sh
npm run typecheck
npm run test:frontend
npm run build
```

Run the Ruby backend suite after changes to API behavior or storage:

```sh
npm run test:backend
```

The backend tests cover API authorization, public brief creation, health status, storage migrations, pagination, rate limits, concurrency, and PDF output.

The frontend tests cover local clarity checks, UI feature defaults, Markdown formatting, and refinement response/error handling. Typecheck and production build catch TypeScript integration and bundler errors.

For a release smoke check, start both services, open the Vite page, verify the footer's database status, click an example button, submit a non-sensitive sample prompt, and confirm the result shows source evidence and the next missing question.

Do not call the site “10/10” based on a single build. Evaluate accessibility, keyboard behavior, mobile layout, persistence, error handling, privacy, and performance in the target deployment before making quality claims.

## Current product boundaries

- The brief schema and extraction checklist are tailored to website projects.
- The public flow does not create client questionnaires or collect client answers.
- There is no billing/checkout or payment processing.
- There is no email notification, automated follow-up sending, or client communication automation.
- There is no public developer dashboard; developer API routes require a server-side Bearer token.
- The health indicator is a database/configuration readiness check, not an uptime monitor.
- SQLite on ephemeral serverless files is not durable storage.
- In-memory rate limiting is not shared across instances.

These are intentional boundaries of the current application, not features that should be implied by example cards, template defaults, or documentation.
