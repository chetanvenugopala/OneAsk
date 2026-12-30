
https://github.com/user-attachments/assets/faab71b7-816b-4f06-996a-38ead77b707d
<div align="center"> 

<img src="docs/media/oneask-logo.png" alt="OneAsk logo" width="72" height="72" />

<h1>OneAsk</h1>

<p><strong>Turn vague client website requests into source-backed briefs—and collect the next answer without losing evidence.</strong></p>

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
  <img src="https://img.shields.io/badge/Backend-Ruby%203%2B%20%2B%20SQLite-18181b?style=flat-square" alt="Ruby 3+ and SQLite" />
  <img src="https://img.shields.io/badge/License-MIT-18181b?style=flat-square" alt="MIT License" />
</p>

</div>

---

## Product Preview

<p align="center">
  <a href="

https://github.com/user-attachments/assets/01567f07-3f23-4a73-b3da-22c95e358cc6

">
    <img src="docs/media/oneask-ad-thumb.png" alt="OneAsk overview video — click to play oneask-ad.mp4" width="780" />
  </a>
</p>

<p align="center">
  <sub>Click the thumbnail to open the overview video (<a href="docs/media/oneask-ad.mp4"><code>docs/media/oneask-ad.mp4</code></a>).</sub>
</p>

---

## What OneAsk Does and Why

Website projects often stall before development begins because initial client messages blend firm requirements with guesses while skipping critical constraints such as audience, pages, timeline, or budget.

OneAsk helps freelance developers and small agencies convert unstructured notes into a structured, verifiable brief:

- **Evidence stays attached:** Facts are only marked `confirmed` when backed by a verbatim quote from client-provided text or answers. Uncertain phrasing remains labeled as an `assumption`.
- **No false certainty:** Checklist gaps stay explicitly marked `missing` rather than being filled in automatically.
- **One question at a time for clients:** Instead of sending a long intake questionnaire, developers share a tokenized link (`/?client_token=...`) that asks the highest-priority open question first and lets clients approve or correct assumptions.
- **Works with or without an AI key:** Local rule-based extraction (`Fast extract`) runs out of the box without any model API key; setting `OPENAI_API_KEY` unlocks AI-powered `Thorough brief` extraction and Markdown prompt refinement (`POST /api/refine`).

---

## How It Works

1. **Start from a messy ask**
   Pick one of six realistic client examples (`Portfolio website`, `Online store`, `Restaurant website`, `Event website`, `Nonprofit website`, `Home services website`) or paste a real message. As you type, client-side checks update the pixel clarity meter (`Vague`, `Getting there`, `Clear`) and offer clickable chips (`+ Budget`, `+ Timeline`, `+ Audience`, `+ Goal`).

2. **Inspect the extracted brief**
   OneAsk processes the request through `POST /api/public/briefs` (and optionally `POST /api/refine` when configured), displaying five completion steps, evidence-backed checklist items, acceptance criteria derived from confirmed requirements, and a before-and-after slider comparing the raw notes against the refined brief.

3. **Resolve gaps with a client link**
   Share the generated `/?client_token=...` URL (or copy/open an editable follow-up message in WhatsApp). Clients answer the current top blocker sequentially and review flagged assumptions, keeping brief revisions and deliverables aligned.

<p align="center">
  <a href="docs/media/oneask-demo.mp4">
    <img src="docs/media/oneask-demo-thumb.png" alt="OneAsk interactive walkthrough — click to play oneask-demo.mp4" width="780" />
  </a>
</p>

<p align="center">
  <sub>Click the thumbnail to open the walkthrough video (<a href="docs/media/oneask-demo.mp4"><code>docs/media/oneask-demo.mp4</code></a>).</sub>
</p>

---

## Features

- **Source-backed checklist extraction:** Validates every `confirmed` item against exact client-provided text across an 11-point website project checklist.
- **Fast local & Thorough AI modes:** Runs local regex-based extraction without external credentials, or calls an OpenAI-compatible `/chat/completions` endpoint with automatic masking/restoration of detected emails, phone numbers, and UPI-like values.
- **Prompt refinement & Markdown export:** Turns rough notes into structured sections (`Goal`, `Context`, `Requirements`, `Output format`, `Open questions`) with a keyboard- and touch-accessible `BeforeAfterSlider`, clipboard copy, and `.md` file download when AI refinement is enabled.
- **Hashed, revocable client links:** Generates 256-bit random share tokens, persists only SHA-256 digests in SQLite, supports revocation, and restricts client endpoints to active questions and pending assumptions.
- **Follow-up drafts & developer API:** Tracks brief revision snapshots (`brief_versions`), deliverables, overdue question sweepers, cursor-paginated `/api/briefs`, and approved brief PDF export.
- **Responsive visual craft:** Custom WebGL shader backdrop, inline pixel typography, toggleable UI enhancement flags (`src/config/uiFeatures.ts`), mobile touch targets, and full `prefers-reduced-motion` support.

---

## Screenshots

### Desktop (`1280x800`)

| Hero | Chat Box & Clarity Tools |
|---|---|
| ![OneAsk desktop hero](docs/screenshots/desktop-hero.png) | ![OneAsk desktop chat box with clarity meter and missing detail chips](docs/screenshots/desktop-chatbox.png) |

| Examples Section | Features Section |
|---|---|
| ![OneAsk desktop example prompt cards](docs/screenshots/desktop-examples.png) | ![OneAsk desktop feature cards](docs/screenshots/desktop-features.png) |

| Generated Brief Result | Footer |
|---|---|
| ![OneAsk desktop generated brief result](docs/screenshots/desktop-result.png) | ![OneAsk desktop footer](docs/screenshots/desktop-footer.png) |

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
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4 | Single-app switch between the brief composer and `?client_token=` client questionnaire (`src/App.tsx`). |
| **Visuals & Motion** | Custom WebGL GLSL sky, GSAP + ScrollTrigger, inline SVG pixel font | Self-contained in `mosaic-prompt-template.tsx` with reduced-motion and coarse-pointer safeguards. |
| **Backend API** | Ruby 3+, WEBrick HTTP server, `Net::HTTP` | Shared `OneAsk::App` router powering both local `backend/server.rb` and Vercel Ruby functions (`backend/vercel_handler.rb`). |
| **Database** | SQLite (`sqlite3` gem) | Stores briefs, checklist items, hashed share tokens, answers, deliverables, follow-up drafts, and version snapshots. |
| **Testing** | Node built-in test runner (`node --test`), Ruby Minitest | Covers clarity scoring, Markdown export, URL encoding, API validation, rate limits, concurrency, and PDF generation. |

```mermaid
flowchart LR
  Browser["User or Client Browser"] -->|"UI and request flow"| Frontend["React + Vite Frontend"]
  Frontend -->|"/api proxy or VITE_ONEASK_API_URL"| API["Ruby API (OneAsk App)"]
  API -->|"Parameterized SQL"| DB[("SQLite Database")]
  API -->|"Optional HTTPS + masked PII"| LLM["OpenAI-Compatible API"]
```

For full request flows and component boundaries, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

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
export ONEASK_PUBLIC_APP_URL="http://localhost:5173"
export OPENAI_API_KEY="sk-..."   # optional: enables AI extraction and /api/refine
npm run backend
```

```powershell
# Windows PowerShell
$env:ONEASK_ADMIN_TOKEN = ruby -rsecurerandom -e "puts SecureRandom.hex(32)"
$env:ONEASK_PUBLIC_APP_URL = "http://localhost:5173"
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

### Environment Variables

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `ONEASK_ADMIN_TOKEN` | Yes (backend) | — | Shared Bearer token for `/api/briefs*` developer routes (minimum 32 bytes). |
| `OPENAI_API_KEY` | No | Unset | Enables `POST /api/refine` and AI fact extraction. Without it, `/api/refine` returns `503 ai_not_configured` and extraction falls back to local rules. |
| `OPENAI_BASE_URL` | No | `https://api.openai.com/v1` | OpenAI-compatible API base URL (`https://` required except loopback hosts). |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | Model name sent to `/chat/completions`. |
| `ONEASK_REFINE_TIMEOUT_SECONDS` | No | `25` | Upstream read timeout for `/api/refine` requests. |
| `ONEASK_RATE_LIMIT_MAX` | No | `20` | Max `/api/refine` and public client-link requests per IP per window. |
| `ONEASK_RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Sliding window duration in seconds for those public routes. |
| `ONEASK_RATE_LIMIT_MAX_CLIENTS` | No | `10000` | Maximum in-memory client buckets retained by the rate limiter. |
| `ONEASK_RATE_LIMIT_CLEANUP_SECONDS` | No | `30` | Interval for pruning expired rate-limiter buckets. |
| `ONEASK_DB_PATH` | No | `backend/data/oneask.sqlite3` | SQLite database file path (serverless Vercel functions default to `/tmp/oneask.sqlite3`). |
| `ONEASK_PUBLIC_APP_URL` | No | Empty | Public frontend origin used to build `client_url` on share-link creation. |
| `ONEASK_ALLOWED_ORIGIN` | No | `http://localhost:5173` | Allowed CORS origin (`127.0.0.1` and ports `5173`/`5174` also allowed for local dev). |
| `ONEASK_FOLLOW_UP_AFTER_HOURS` | No | `72` | Hours before creating an overdue follow-up draft once a question is served. |
| `ONEASK_FOLLOW_UP_SWEEP_INTERVAL_SECONDS` | No | `60` | Interval for the background overdue follow-up sweeper. |
| `HOST` / `PORT` | No | `127.0.0.1` / `8000` | Bind interface and port for `backend/server.rb`. |
| `VITE_ONEASK_API_URL` | No | Empty (uses relative `/api`) | Optional frontend API origin when hosting frontend and backend on separate origins. |

---

## Project Structure

```text
OneAsk/
├── api/                                # Vercel Ruby serverless endpoints (/api/health, /api/refine, /api/public/briefs, /api/client-links/[token]*)
├── backend/
│   ├── http_server.rb                  # Streaming 1 MB request-body guard over WEBrick
│   ├── oneask.rb                       # Core OneAsk::App router, SQLite schema, AI/local extraction, rate limiting & PDF export
│   ├── server.rb                       # Local WEBrick HTTP server, CORS/security headers & follow-up sweeper
│   └── vercel_handler.rb               # Adapter mapping Vercel functions to OneAsk::App
├── docs/
│   ├── media/                          # Product preview/demo videos, thumbnails & logo mark
│   ├── screenshots/                    # Desktop and mobile UI captures
│   ├── ARCHITECTURE.md                 # System architecture, diagrams & component overview
│   └── backend-frontend-handoff.md     # API contract, SQLite schema & deployment notes
├── public/
│   └── robots.txt                      # Crawler rules
├── src/
│   ├── components/
│   │   ├── ClientQuestionnaire.tsx     # Tokenized sequential client Q&A and assumption approvals
│   │   ├── client-questionnaire.css    # Styles for ClientQuestionnaire
│   │   └── ui/
│   │       ├── BeforeAfterSlider.tsx   # Pointer/keyboard original-vs-refined brief slider
│   │       └── mosaic-prompt-template.tsx # Main UI shell, WebGL sky, GSAP motion, composer & brief display
│   ├── config/
│   │   ├── briefDetails.ts             # Keyword checks for clarity score & missing-info chips
│   │   └── uiFeatures.ts               # Feature flags toggling the five composer UI additions
│   ├── demos/
│   │   └── demo-ember.tsx              # Standalone ember-accent template variant
│   ├── lib/
│   │   ├── clientQuestionnaireUrl.ts   # Same-origin ?client_token= URL builder
│   │   └── refineApi.ts                # POST /api/refine client & Markdown formatter
│   ├── App.tsx                         # Routes composer vs ?client_token= and wires /api/public/briefs
│   ├── index.css                       # Tailwind CSS v4 base configuration
│   └── main.tsx                        # React mount entry point
├── test/
│   ├── backend_test.rb                 # Minitest suite for API routes, SQLite, concurrency & PDF output
│   └── frontend.test.mjs               # Node test suite for clarity checks, URLs, Markdown & refine client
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
- [Backend & Frontend Handoff](docs/backend-frontend-handoff.md) — Detailed API contract, SQLite schema, and deployment notes
- [License](LICENSE) — MIT License
