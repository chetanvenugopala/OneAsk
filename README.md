<div align="center">  
 
<img src="docs/media/oneask-logo.png" alt="OneAsk logo" width="72" height="72" />

<h1>OneAsk</h1>

<p><strong>Turn vague client website requests into source-backed briefs, with the next question ready to ask.</strong></p>

<p>
  <a href="https://one-ask.vercel.app">Live Demo</a>
  ·
  <a href="#how-it-works">How It Works</a>
  ·
  <a href="#screenshots">Screenshots</a>
  ·
  <a href="#setup-and-environment-variables">Setup</a>
  ·
  <a href="#team">Team</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Frontend-React%2018%20%2B%20TypeScript-18181b?style=flat-square" alt="React 18 and TypeScript" />
  <img src="https://img.shields.io/badge/Backend-Ruby%203%2B%20%2B%20SQLite%20%7C%20PostgreSQL-18181b?style=flat-square" alt="Ruby 3+, SQLite, and PostgreSQL" />
  <img src="https://img.shields.io/badge/License-MIT-18181b?style=flat-square" alt="MIT License" />
</p>

</div>

---

## Product Preview

![OneAsk product preview](docs/media/oneask-ad-thumb.png)

---

## What OneAsk Does and Why

Website projects often stall before development begins because initial client messages blend firm requirements with guesses while skipping critical constraints such as audience, pages, timeline, or budget.

OneAsk helps freelance developers and small agencies convert unstructured notes into a structured, verifiable brief:

- **Evidence stays attached:** Facts are only marked `confirmed` when backed by a verbatim quote from the project notes. Uncertain phrasing remains labeled as an `assumption`.
- **No false certainty:** Checklist gaps stay explicitly marked `missing` rather than being filled in automatically.
- **Get the next question:** The brief highlights its highest-priority unanswered question so you can ask it directly and keep the conversation wherever you already communicate.
- **Works with or without an AI key:** Local rule-based extraction (`Fast extract`) runs without an AI key; configuring `OPENAI_API_KEY` enables AI-powered `Thorough brief` extraction and Markdown prompt refinement (`POST /api/refine`).
- **See service readiness:** The footer checks the API, database adapter, schema version, and enabled extraction capabilities. Use **Check again** to rerun the public health check.
- **Clear about billing:** The live page is a free demo with clickable example prompts. It does not offer subscription plans, checkout, or payment processing.

---

## How It Works

1. **Start from a messy ask**
   Pick one of six realistic client examples (`Portfolio website`, `Online store`, `Restaurant website`, `Event website`, `Nonprofit website`, `Home services website`) or paste a real message. As you type, client-side checks update the pixel clarity meter (`Vague`, `Getting there`, `Clear`) and offer clickable chips (`+ Budget`, `+ Timeline`, `+ Audience`, `+ Goal`).

2. **Inspect the extracted brief**
   OneAsk processes the request through `POST /api/public/briefs` and, when configured, `POST /api/refine`. The result shows five processing stages, evidence-backed checklist items, the highest-priority missing question, and a before-and-after slider when refinement succeeds.

3. **Ask the next question**
   Review the highest-priority unanswered question and copy it into your own client conversation.

https://github.com/user-attachments/assets/faab71b7-816b-4f06-996a-38ead77b707d

---

## Features

- **Source-backed checklist extraction:** Validates every `confirmed` item against exact client-provided text across an 11-point website project checklist.
- **Fast local & Thorough AI modes:** Runs local regex-based extraction without external credentials, or calls an OpenAI-compatible `/chat/completions` endpoint with automatic masking/restoration of detected emails, phone numbers, and UPI-like values.
- **Prompt refinement & Markdown export:** When an AI key is configured, turns rough notes into structured sections (`Goal`, `Context`, `Requirements`, `Output format`, `Open questions`) with a keyboard- and touch-accessible `BeforeAfterSlider`, clipboard copy, and `.md` file download.
- **Follow-up question & developer API:** Drafts an editable question for the highest-priority gap, tracks brief revision snapshots (`brief_versions`) and deliverables, and supports cursor-paginated `/api/briefs` and approved brief PDF export.
- **Backend health:** `GET /api/health` performs a read-only database probe and reports the adapter, schema version, extraction mode, and whether prompt refinement is configured. The footer exposes a manual retry; health responses never include credentials or connection strings.
- **No production billing:** Example cards are working buttons that load sample requests into the composer. Billing-cycle controls in the reusable template are only shown when priced plans are provided; OneAsk's demo supplies examples, not paid plans, and has no checkout integration.
- **Responsive visual craft:** Custom WebGL shader backdrop, inline pixel typography, toggleable UI enhancement flags (`src/config/uiFeatures.ts`), mobile touch targets, and full `prefers-reduced-motion` support.

---

## Screenshots

### Desktop (`1440x900`)

| Hero | Chat Box & Clarity Tools |
|---|---|
| ![OneAsk desktop hero](docs/screenshots/desktop-hero.png) | ![OneAsk desktop chat box with clarity meter and missing detail chips](docs/screenshots/desktop-chatbox.png) |

| Examples Section | Features Section |
|---|---|
| ![OneAsk desktop example prompt cards](docs/screenshots/desktop-examples.png) | ![OneAsk desktop feature cards](docs/screenshots/desktop-features.png) |

### Footer

![OneAsk desktop footer](docs/screenshots/desktop-footer.png)

### Mobile (`390x844`)

| Hero | Examples |
|---|---|
| <img src="docs/screenshots/mobile-hero.png" alt="OneAsk mobile hero" width="280" /> | <img src="docs/screenshots/mobile-examples.png" alt="OneAsk mobile examples" width="280" /> |

| Features | Footer |
|---|---|
| <img src="docs/screenshots/mobile-features.png" alt="OneAsk mobile features" width="280" /> | <img src="docs/screenshots/mobile-footer.png" alt="OneAsk mobile footer" width="280" /> |

---

## Tech Stack & Architecture

| Layer | Technologies | Notes |
|---|---|---|
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4 | Single-app brief composer and question follow-up experience (`src/App.tsx`). |
| **Visuals & Motion** | Custom WebGL GLSL sky, GSAP + ScrollTrigger, inline SVG pixel font | Self-contained in `mosaic-prompt-template.tsx` with reduced-motion and coarse-pointer safeguards. |
| **Backend API** | Ruby 3+, WEBrick HTTP server, `Net::HTTP` | Shared `OneAsk::App` router powering both local `backend/server.rb` and Vercel Ruby functions (`backend/vercel_handler.rb`). |
| **Database** | SQLite (`sqlite3` gem) or PostgreSQL (`pg` gem) | Stores briefs, checklist items, deliverables, follow-up drafts, and version snapshots. |
| **Testing** | Node built-in test runner (`node --test`), Ruby Minitest | Covers clarity scoring, Markdown export, API health and validation, rate limits, concurrency, and PDF generation. |

```mermaid
flowchart LR
  Browser["User or Client Browser"] -->|"UI and request flow"| Frontend["React + Vite Frontend"]
  Frontend -->|"/api proxy or VITE_ONEASK_API_URL"| API["Ruby API (OneAsk App)"]
  API -->|"Parameterized SQL"| DB[("SQLite or PostgreSQL")]
  API -->|"Optional HTTPS + masked PII"| LLM["OpenAI-Compatible API"]
```

For full request flows and component boundaries, see the [architecture guide](docs/ARCHITECTURE.md). The [API contract](docs/backend-frontend-handoff.md#api-contract) documents health checks and brief endpoints; the [operations guide](docs/operations-guide.md) covers local setup, runtime status, deployment boundaries, and troubleshooting.

---

## Setup and Environment Variables

### Requirements

- **Node.js 20+** (`npm`)
- **Ruby 3+** with **Bundler** (for the backend API and Ruby test suite)

### Install and Run Locally

```sh
npm ci
bundle install
npm run dev
```

On Windows PowerShell when script execution is restricted, use `npm.cmd` instead of `npm`. Vite proxies `/api` requests to `http://127.0.0.1:8000` during local development.

Start the Ruby API in a second terminal:

```sh
# macOS / Linux
export ONEASK_ADMIN_TOKEN="$(ruby -rsecurerandom -e 'puts SecureRandom.hex(32)')"
export OPENAI_API_KEY="sk-..."   # optional: enables AI extraction and /api/refine
npm run backend
```

```powershell
# Windows PowerShell
$env:ONEASK_ADMIN_TOKEN = ruby -rsecurerandom -e "puts SecureRandom.hex(32)"
$env:OPENAI_API_KEY = "sk-..."   # optional: enables AI extraction and /api/refine
npm.cmd run backend
```

### Verification Commands

```sh
npm run typecheck
npm run build
npm run test:frontend
npm run test:backend
```

After starting the backend, inspect its public readiness response with:

```sh
curl --fail-with-body http://127.0.0.1:8000/api/health
```

The health endpoint verifies database connectivity and reports the configured storage adapter and extraction capabilities. It never includes credentials or client brief content.

### Environment Variables

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `ONEASK_ADMIN_TOKEN` | Yes (backend) | — | Shared Bearer token for `/api/briefs*` developer routes (minimum 32 bytes). |
| `OPENAI_API_KEY` | No | Unset | Enables `POST /api/refine` and AI fact extraction. Without it, `/api/refine` returns `503 ai_not_configured` and extraction falls back to local rules. |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | OpenAI-compatible API base URL (`https://` required except loopback hosts). |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Model name sent to `/chat/completions`. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | No | `25` | Upstream read timeout for `/api/refine` requests. |
| `ONEASK_RATE_LIMIT_MAX` | No | `20` | Max `/api/refine` requests per IP per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Sliding window duration in seconds for the refinement route. |
| `ONEASK_RATE_LIMIT_MAX_CLIENTS` | No | `10000` | Maximum in-memory client buckets retained by the rate limiter. |
| `ONEASK_RATE_LIMIT_CLEANUP_SECONDS` | No | `30` | Interval for pruning expired rate-limiter buckets. |
| `ONEASK_DB_PATH` | No | `backend/data/oneask.sqlite3` | SQLite database file path (serverless Vercel functions default to `/tmp/oneask.sqlite3`, which is ephemeral). |
| `ONEASK_DATABASE_URL` | No | Unset | Optional PostgreSQL connection URL; takes precedence over SQLite and should be used for durable hosted data. Keep it server-side. |
| `ONEASK_ALLOWED_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin (`127.0.0.1` and ports `5173`/`5174` also allowed for local dev). |
| `HOST` / `PORT` | No | `127.0.0.1` / `8000` | Bind interface and port for `backend/server.rb`. |
| `VITE_ONEASK_API_URL` | No | Empty (uses relative `/api`) | Optional frontend API origin when hosting frontend and backend on separate origins. |

---

## Project Structure

```text
OneAsk/
├── api/                                # Vercel Ruby serverless endpoints (/api/health, /api/refine, /api/public/briefs)
├── backend/
│   ├── http_server.rb                  # Streaming 1 MB request-body guard over WEBrick
│   ├── oneask.rb                       # Core OneAsk::App router, SQLite/PostgreSQL schema, AI/local extraction, rate limiting & PDF export
│   ├── postgres_database.rb            # PostgreSQL adapter used when ONEASK_DATABASE_URL is set
│   ├── server.rb                       # Local WEBrick HTTP server and CORS/security headers
│   └── vercel_handler.rb               # Adapter mapping Vercel functions to OneAsk::App
├── docs/
│   ├── media/                          # Product preview/demo videos, thumbnails & logo mark
│   ├── screenshots/                    # Desktop and mobile UI captures
│   ├── ARCHITECTURE.md                 # System architecture, diagrams & component overview
│   ├── backend-frontend-handoff.md     # API contract, database schema & deployment notes
│   └── operations-guide.md             # Local workflow, health checks, deployment and troubleshooting
├── public/
│   └── robots.txt                      # Crawler rules
├── src/
│   ├── components/
│   │   └── ui/
│   │       ├── BeforeAfterSlider.tsx   # Pointer/keyboard original-vs-refined brief slider
│   │       └── mosaic-prompt-template.tsx # Main UI shell, WebGL sky, GSAP motion, composer & brief display
│   ├── config/
│   │   ├── briefDetails.ts             # Keyword checks for clarity score & missing-info chips
│   │   └── uiFeatures.ts               # Feature flags toggling the five composer UI additions
│   ├── demos/
│   │   └── demo-ember.tsx              # Standalone ember-accent template variant
│   ├── lib/
│   │   └── refineApi.ts                # POST /api/refine client & Markdown formatter
│   ├── App.tsx                         # Brief composer and /api/public/briefs integration
│   ├── index.css                       # Tailwind CSS v4 base configuration
│   └── main.tsx                        # React mount entry point
├── test/
│   ├── backend_test.rb                 # Minitest suite for API routes, SQLite, concurrency & PDF output
│   └── frontend.test.mjs               # Node test suite for clarity checks, Markdown & refine client
├── CONTRIBUTIONS.md                    # Team roles and commit-backed contributions
├── Gemfile                             # Ruby gem dependencies
├── Gemfile.lock                        # Locked Ruby gem versions
├── LICENSE                             # MIT License
├── SECURITY.md                         # Security policy & private vulnerability reporting
├── index.html                          # HTML shell, page metadata & SVG favicon
├── package.json                        # NPM scripts & JS dependencies
├── tsconfig.json                       # TypeScript configuration
└── vite.config.ts                      # Vite config with React, Tailwind v4 & /api proxy
```

---

## Team

| Member | Focus |
|---|---|
| **Akshay S** | Frontend and design |
| **Chandana B M** | Backend |
| **Chetan Venugopala** | Frontend and backend, API handling, and fine-tuning the instructions that generate the refined prompt |

See [CONTRIBUTIONS.md](CONTRIBUTIONS.md) for a detailed breakdown of team contributions.

---

## Project Documentation

- [Security Policy](SECURITY.md) — Built-in safeguards, data handling, and private vulnerability reporting
- [Contributions](CONTRIBUTIONS.md) — Team members, roles, and contribution history
- [Architecture Overview](docs/ARCHITECTURE.md) — System diagrams, frontend component structure, and design decisions
- [Backend & Frontend Handoff](docs/backend-frontend-handoff.md) — API contract, SQLite/PostgreSQL schema, health-check response, and deployment notes
- [Operations Guide](docs/operations-guide.md) — Local development, runtime health, storage, deployment, troubleshooting, and current product boundaries
- [License](LICENSE) — MIT License
