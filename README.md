# OneAsk 

**Turn your client’s rough website request into a source-backed plan—and get the next answer from them.**

OneAsk helps freelance website developers and small agencies turn a rough client request into a source-backed brief, making clear what the client said, what is uncertain, and what still needs an answer.

## Try the demo

1. Pick a website example or paste a real client request; choose Fast or Thorough extraction.
2. Review confirmed details with exact source quotes, assumptions, missing blockers, and the acceptance checklist.
3. Share the generated client link. The client sees one prioritized question at a time and can clarify or approve assumptions.
4. Track the handoff, edit follow-up drafts, then copy or download the brief as Markdown.

## What makes OneAsk useful

- **Evidence before confidence:** Brief items are labeled `confirmed`, `assumption`, or `missing`; a confirmed fact must match client-provided text.
- **A focused client flow:** The share link presents one highest-priority missing question at a time, then collects assumption corrections and approvals.
- **A practical handoff:** The developer can track acceptance criteria and deliverables, reuse topic-specific questions, and prepare follow-ups without auto-sending them.
- **Privacy-aware extraction:** Detected contact and payment identifiers are masked before configured AI requests and restored for evidence checks.
- **Accessible, polished interaction:** Keyboard focus, screen-reader labels, and reduced-motion preferences are supported.

The browser demo provides brief creation and the client questionnaire. Developer-only API routes also support review, revisions, and PDF export. Fast extraction uses local rules; Thorough extraction uses the configured provider when available and falls back to local rules when no key is set. AI prompt refinement requires an API key.

See the [backend/frontend handoff](docs/backend-frontend-handoff.md) for the API contract, data model, and deployment limitations.

## Get started

Requirements: **Node.js 20+** (`npm`), plus **Ruby 3+ with Bundler** if running the backend API.

```sh
npm ci  
bundle install
npm run dev
```

On Windows PowerShell when script execution is restricted, use `npm.cmd` instead of `npm`.

### Start the Ruby API (second terminal)

**macOS / Linux:**

```sh
export ONEASK_ADMIN_TOKEN="$(ruby -rsecurerandom -e 'puts SecureRandom.hex(32)')"
export ONEASK_PUBLIC_APP_URL="http://localhost:5173"
export OPENAI_API_KEY="sk-..."   # optional; enables AI refinement & extraction
npm run backend
```

**Windows PowerShell:**

```powershell
$env:ONEASK_ADMIN_TOKEN = ruby -rsecurerandom -e "puts SecureRandom.hex(32)"
$env:ONEASK_PUBLIC_APP_URL = "http://localhost:5173"
$env:OPENAI_API_KEY = "sk-..."   # optional; enables AI refinement & extraction
npm.cmd run backend
```

The Vite dev server proxies `/api` requests to `http://127.0.0.1:8000`. The API stores SQLite data in `backend/data/oneask.sqlite3` (ignored by Git). Never commit `.env` files or place API keys in frontend code.

Drafts, saved question templates, and checklist progress are browser-local; they do not sync between devices. Brief revision snapshots are stored in SQLite and exposed only through authenticated developer routes.

The public composer creates a brief through `POST /api/public/briefs` and displays a client link. The questionnaire is served at `/?client_token=...`; its answers and assumption approvals use the `/api/client-links/:token` routes. In production, set `ONEASK_PUBLIC_APP_URL` to the public frontend origin. The Vercel Ruby routes are present, but their default SQLite database is ephemeral; see the production limitation below before using hosted data.

## Backend configuration

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `ONEASK_ADMIN_TOKEN` | Yes | — | Shared Bearer token for `/api/briefs*` developer routes (≥32 bytes). |
| `OPENAI_API_KEY` | No | Unset | Enables `POST /api/refine` and structured fact extraction. If unset, `/api/refine` returns `503 ai_not_configured`. |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Model used for refinement and extraction. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | No | `25` | Read timeout for `/api/refine` upstream AI calls. |
| `ONEASK_RATE_LIMIT_MAX` | No | `20` | Max `/api/refine` and public client-link requests per IP per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Sliding window duration for those public API requests. |
| `ONEASK_RATE_LIMIT_MAX_CLIENTS` | No | `10000` | Maximum in-memory client buckets used by the public API rate limiter. |
| `ONEASK_RATE_LIMIT_CLEANUP_SECONDS` | No | `30` | Interval for pruning expired limiter buckets. |
| `ONEASK_DB_PATH` | No | `backend/data/oneask.sqlite3` | SQLite database file path. |
| `ONEASK_PUBLIC_APP_URL` | No | Empty | Public frontend base URL for client share links. |
| `ONEASK_ALLOWED_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin (`127.0.0.1` and ports `5173`/`5174` allowed locally). |
| `ONEASK_FOLLOW_UP_AFTER_HOURS` | No | `72` | Delay before creating one overdue follow-up draft. |
| `ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS` | No | `60` | Sweep interval for overdue questions. |
| `HOST` / `PORT` | No | `127.0.0.1:8000` | API bind address and port. |

## Prompt refinement endpoint

`POST /api/refine` accepts `{ "prompt": "..." }` (max 8,000 characters, rate-limited per IP) and returns:

```json
{
  "original": "Need a booking site for my bakery...",
  "generated_at": "2026-12-29T12:00:00Z",
  "result": {
    "goal": "...",
    "context": "...",
    "requirements": ["..."],
    "output_format": "...",
    "open_questions": ["..."],
    "refined_prompt": "## Goal\n..."
  }
}
```

## Available checks & tests

```sh
npm run typecheck
npm run build
npm run test:frontend
npm run test:backend
```

See [docs/backend-frontend-handoff.md](docs/backend-frontend-handoff.md) for the full brief/client-link API contract, data model, and production-hardening notes.

The Vercel function adapter currently stores SQLite under `/tmp`, which is ephemeral and not shared across instances. Treat that deployment as a demo only; use a durable managed database and distributed rate limiting before relying on hosted brief storage.
