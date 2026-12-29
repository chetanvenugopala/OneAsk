# OneAsk

OneAsk is a client-brief tool for freelance website developers and small agencies. It combines a Vite/React landing page and interactive brief composer with a Ruby/SQLite API for AI-assisted prompt refinement, briefs, client links, answers, approvals, follow-up drafts, deliverables, and PDF export.

## Features

- **Example prompts:** Ready-made messy requests (`Portfolio website`, `Online store`, `App redesign`) that load straight into the composer.
- **UI feature flags ([`src/config/uiFeatures.ts`](src/config/uiFeatures.ts)):** Toggle any added UI feature independently:
  - `missingInfoChips`: Glass chips (`+ Budget`, `+ Timeline`, `+ Audience`, `+ Goal`) for missing details.
  - `vaguenessMeter`: Pixel-segmented clarity meter (`Vague` / `Getting there` / `Clear`).
  - `pixelMorph`: Brief (<1s) mosaic break-apart transition when analysis starts.
  - `beforeAfterSlider`: Draggable glass divider (mouse, touch, and keyboard) comparing the original prompt with the refined brief.
  - `reactiveMosaic`: Subtle cursor proximity glow and typing ripple on the WebGL mosaic background (pauses when off-screen or tab is hidden).
- **Export & history:** Copy refined Markdown, download as `.md`, and reopen or delete previous briefs stored in `localStorage`.
- **Accessibility & motion:** Visible focus rings, screen-reader labels on pixel headings, readable contrast over animated backgrounds, and full `prefers-reduced-motion` support.

## Get started

Requirements: **Node.js 20+** (`npm`), plus **Ruby with Bundler** if running the backend API.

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

## Backend configuration

| `ONEASK_ADMIN_TOKEN` | Yes | — | Shared Bearer token for developer/owner API routes; must be at least 32 bytes. |
| `ONEASK_DB_PATH` | No | `backend/data/oneask.sqlite3` | SQLite file path. |
| `ONEASK_PUBLIC_APP_URL` | No | — | Public frontend base URL used when constructing a client link. |
| `ONEASK_ALLOWED_ORIGIN` | No | `http://localhost:5173` | Browser origin allowed by CORS. |
| `ONEASK_FOLLOW_UP_AFTER_HOURS` | No | `72` | Time after the current client question is first served before the backend creates one follow-up draft. |
| `ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS` | No | `60` | How often the backend checks for overdue unanswered questions. |
| `HOST` / `PORT` | No | `127.0.0.1:8000` | API bind address and port. |
| `OPENAI_API_KEY` | No | — | Enables OpenAI-compatible structured extraction. If unset, built-in local text rules extract common, explicitly stated brief details without a provider. |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Extraction model. |

Without `OPENAI_API_KEY`, built-in rules identify common details such as purpose, audience, pages, features, content, branding, domain/hosting, timeline, integrations, budget, and maintenance. They use the matching source sentence as evidence, leave unmatched fields Missing, and mark explicitly uncertain statements as Assumptions for review. This offline extraction is deliberately conservative, not a general-purpose language model. When a key is configured, the original client message is sent to the configured LLM provider instead. The backend accepts only returned quotes found verbatim in that message; unsupported or invalid quotes leave that checklist item Missing. Provider errors fail brief creation explicitly rather than silently falling back.

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `ONEASK_ADMIN_TOKEN` | Yes | — | Shared Bearer token for `/api/briefs*` developer routes (≥32 bytes). |
| `OPENAI_API_KEY` | No | Unset | Enables `POST /api/refine` and structured fact extraction. If unset, `/api/refine` returns `503 ai_not_configured`. |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | OpenAI-compatible API base URL. |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Model used for refinement and extraction. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | No | `25` | Read timeout for `/api/refine` upstream AI calls. |
| `ONEASK_RATE_LIMIT_MAX` | No | `20` | Max `/api/refine` requests per IP per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Sliding window duration in seconds for `/api/refine`. |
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
