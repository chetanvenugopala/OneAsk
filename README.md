
# OneAsk

OneAsk is a client-brief tool concept for freelance website developers. The repository contains a Vite/React landing-page demo and a Ruby/SQLite API for briefs, client links, answers, approvals, follow-up drafts, deliverables, and PDF export. The current landing-page composer remains a demo and is not wired to these API workflows.

## Get started

Requirements: Node.js/npm and Ruby with Bundler.

```sh
npm ci
bundle install
npm run dev
```

In a second terminal, start the API with a generated local developer token:

```sh
export ONEASK_ADMIN_TOKEN="$(ruby -rsecurerandom -e 'puts SecureRandom.hex(32)')"
export ONEASK_PUBLIC_APP_URL="http://localhost:5173"
npm run backend
```

The Vite dev server proxies `/api` requests to `http://127.0.0.1:8000`. The API listens on loopback by default and stores data in `backend/data/oneask.sqlite3`.

### Backend configuration.

| Variable | Required | Purpose |
|---|---:|---|
| `ONEASK_ADMIN_TOKEN` | Yes | Shared Bearer token for developer/owner API routes; must be at least 32 bytes. |
| `ONEASK_DB_PATH` | No | SQLite file path; defaults to `backend/data/oneask.sqlite3`. |
| `ONEASK_PUBLIC_APP_URL` | No | Public frontend base URL used when constructing a client link. |
| `ONEASK_ALLOWED_ORIGIN` | No | Browser origin allowed by CORS; defaults to `http://localhost:5173`. |
| `ONEASK_FOLLOW_UP_AFTER_HOURS` | No | Time after the current client question is first served before the backend creates one follow-up draft; defaults to `72`. |
| `ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS` | No | How often the backend checks for overdue unanswered questions; defaults to `60`. |
| `HOST` / `PORT` | No | API bind address and port; defaults to `127.0.0.1:8000`. |
| `OPENAI_API_KEY` | No | Enables OpenAI-compatible structured extraction. If unset, built-in local text rules extract common, explicitly stated brief details without a provider. |
| `OPENAI_BASE_URL` | No | OpenAI-compatible API base URL; defaults to `https://api.openai.com/v1`. |
| `OPENAI_MODEL` | No | Extraction model; defaults to `gpt-4o-mini`. |

Without `OPENAI_API_KEY`, built-in rules identify common details such as purpose, audience, pages, features, content, branding, domain/hosting, timeline, integrations, budget, and maintenance. They use the matching source sentence as evidence, leave unmatched fields Missing, and mark explicitly uncertain statements as Assumptions for review. This offline extraction is deliberately conservative, not a general-purpose language model. When a key is configured, the original client message is sent to the configured LLM provider instead. The backend accepts only returned quotes found verbatim in that message; unsupported or invalid quotes leave that checklist item Missing. Provider errors fail brief creation explicitly rather than silently falling back.

## Available checks

```sh
npm run typecheck
npm run build
npm run test:backend
```

## Current implementation

- The app is mounted from `src/main.tsx`; the OneAsk demo content is in `src/App.tsx`.
- The reusable landing-page and prompt interaction are in `src/components/ui/mosaic-prompt-template.tsx`.
- Backend routes and payloads are documented in the [backend/frontend handoff](docs/backend-frontend-handoff.md).
- Developer API routes use the shared `ONEASK_ADMIN_TOKEN`; client links are random bearer tokens stored in SQLite as hashes and can be revoked.
- Client answers move the highest-priority Missing item forward one at a time. Exact “Not sure” answers become unapproved Assumptions.
- Developer review is tracked per item; final brief approval is blocked until every gap, client assumption approval, and item review is complete.
- If the current question remains unanswered for 72 hours after it is served, the backend creates a follow-up draft; the delay and sweep interval are configurable. Drafts are never sent automatically.
- PDF export is available only after final approval and creates a text-based PDF. It is not a fillable form PDF.

The API is a local/self-hosted implementation, not a deployed hosted backend. It has no user accounts or per-user authorization; before exposing it publicly, add account-scoped authorization, TLS, rate limits, operational backups, and a production database strategy.

See the [backend and frontend integration handoff](docs/backend-frontend-handoff.md) for endpoint details, request/response examples, error behavior, data model, and remaining integration work.
