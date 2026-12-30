 # OneAsk 
 
OneAsk is a client-brief tool for freelance website developers and small agencies. It combines a Vite/React landing page and interactive brief composer with a Ruby/SQLite API for AI-assisted prompt refinement, briefs, client links, answers, approvals, follow-up drafts, deliverables, and PDF export.

## Features

- **Example prompts:** Six ready-made requests that load straight into the composer.
- **Brief creation:** Choose Fast (local rules) or Thorough (configured extractor; local rules when no model key is set), then get a brief and a shareable client questionnaire link.
- **Client questionnaire:** Clients answer the highest-priority missing question one at a time, provide corrections to assumptions, and approve corrected or existing assumptions.
- **Workflow continuity:** Brief drafts and acceptance-checklist progress autosave in the current browser. Confirmed requirements with source quotes become checklist items; the API also retains before/after brief revisions for authenticated developer access.
- **Reusable questions:** Save up to 30 topic-specific questions in the browser and apply them to future client questionnaires without changing the checklist priority.
- **Share-ready follow-ups:** Edit a warm, professional, or brief message for the highest-priority unanswered question, then copy it or open a prefilled WhatsApp message. Nothing is sent automatically.
- **AI data minimization:** Detected email, phone, and UPI-like values are masked before extraction/refinement requests when an AI provider is configured; matching values are restored for evidence validation.
- **UI feature flags ([`src/config/uiFeatures.ts`](src/config/uiFeatures.ts)):** Toggle any added UI feature independently:
  - `missingInfoChips`: Glass chips (`+ Budget`, `+ Timeline`, `+ Audience`, `+ Goal`) for missing details.
  - `vaguenessMeter`: Pixel-segmented clarity meter (`Vague` / `Getting there` / `Clear`).
  - `pixelMorph`: Brief (<1s) mosaic break-apart transition when analysis starts.
  - `beforeAfterSlider`: Draggable glass divider (mouse, touch, and keyboard) comparing the original prompt with the refined brief.
  - `reactiveMosaic`: Subtle cursor proximity glow and typing ripple on the WebGL mosaic background (pauses when off-screen or tab is hidden).
- **Export:** Copy refined Markdown or download it as `.md`.
- **Accessibility & motion:** Visible focus rings, screen-reader labels on pixel headings, readable contrast over animated backgrounds, and full `prefers-reduced-motion` support.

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
