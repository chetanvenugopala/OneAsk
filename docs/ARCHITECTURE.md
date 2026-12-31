# OneAsk Architecture

## Overview

OneAsk turns unstructured client website requests into structured, evidence-backed briefs. A user types or picks an example request in the browser, gets live local feedback on missing details (budget, timeline, audience, goal), and submits the request to a Ruby backend.

The backend extracts checklist items (via local regex rules or an optional OpenAI-compatible API), verifies that confirmed facts match the original project notes, and stores the brief in SQLite or PostgreSQL. The composer highlights the next missing question for the user to ask directly. When an AI key is configured, the composer also refines the prompt into structured Markdown and displays a before-and-after comparison slider. A public health endpoint checks database connectivity and reports safe capability metadata; the site footer displays that status and offers a retry action.

The public page is a working brief-extraction demo, not a subscription storefront. Example cards are real buttons that load sample prompts. There is no billing provider, checkout route, or subscription state.

## System Architecture

```mermaid
flowchart LR
  User["User or Client Browser"] -->|"UI rendering and in-memory state"| FE["React + Vite Frontend"]
  FE -->|"/api proxy (dev) or VITE_ONEASK_API_URL"| App["Ruby API Core (OneAsk App)"]
  WEBrick["Local HTTP Server (backend/server.rb)"] --> App
  Vercel["Vercel Functions (api/*.rb via vercel_handler.rb)"] --> App
  App -->|"Parameterized SQL"| DB[("SQLite or PostgreSQL")]
  App -->|"HTTPS + masked PII (when OPENAI_API_KEY is set)"| OpenAI["OpenAI-Compatible API (OPENAI_BASE_URL)"]
  FE -->|"User-initiated follow-up message"| WA["WhatsApp Web (wa.me)"]
  FE -->|"GET /api/health (on load or manual retry)"| App
```

## Request Flow

```mermaid
sequenceDiagram
  actor User
  participant UI as MosaicPromptTemplate
  participant Local as briefDetails (in-memory)
  participant API as Ruby API Core
  participant LLM as OpenAI-Compatible API
  participant   DB as SQLite or PostgreSQL

  User->>UI: Type messy request in composer
  UI->>Local: analyzeBriefDetails(prompt)
  Local-->>UI: Missing chips and clarity meter label
  User->>UI: Submit request (Enter or Send)
  UI->>API: POST /api/refine (refined Markdown brief)
  UI->>API: POST /api/public/briefs (mode + question_overrides)
  alt OPENAI_API_KEY set for thorough mode or refine
    API->>API: mask_personal_data(text)
    API->>LLM: HTTPS POST /chat/completions
    LLM-->>API: JSON facts or refined sections
    API->>API: restore_private_values and validate quotes
  else Fast mode or no API key for brief extraction
    API->>API: extract_facts_locally(source)
  end
  API->>DB: Insert brief, items, deliverables and version
  API-->>UI: Return extracted brief and refined result
  UI-->>User: Show evidence brief, checklist, next question and slider
```

## Frontend Components

```mermaid
flowchart TD
  Main["main.tsx (React Root)"] --> App["App.tsx (/api/public/briefs)"]
  App --> MPT["MosaicPromptTemplate (WebGL Sky, GSAP and Composer)"]
  MPT -->|"Feature toggles"| Flags["uiFeatures.ts"]
  MPT -->|"Live keyword scoring"| Details["briefDetails.ts"]
  MPT -->|"Refinement and .md export"| Refine["refineApi.ts"]
  MPT -->|"Original vs refined view"| Slider["BeforeAfterSlider.tsx"]
```

## Project Structure

```text
OneAsk/
├── api/                                # Vercel Ruby serverless function entrypoints
│   ├── health.rb                       # GET /api/health handler
│   ├── refine.rb                       # POST /api/refine handler
│   ├── public/
│   │   └── briefs.rb                   # POST /api/public/briefs handler
├── backend/                            # Ruby API service and persistence layer
│   ├── oneask.rb                       # Core OneAsk::App router, SQLite/PostgreSQL schema, health probe, extraction and PDF export
│   ├── postgres_database.rb            # PostgreSQL adapter used when ONEASK_DATABASE_URL is set
│   ├── server.rb                       # Local WEBrick server and CORS/security headers
│   ├── http_server.rb                  # Streaming 1 MB body-size guard for WEBrick requests
│   └── vercel_handler.rb               # Request/response adapter mapping Vercel handlers to OneAsk::App
├── docs/                               # Project documentation
│   ├── ARCHITECTURE.md                 # System architecture, diagrams and project structure overview
│   ├── backend-frontend-handoff.md     # API contract, SQLite/PostgreSQL data model and deployment notes
│   └── operations-guide.md             # Runtime health, local workflow, storage and troubleshooting
├── public/
│   └── robots.txt                      # Static crawler rules
├── src/                                # React + TypeScript frontend
│   ├── main.tsx                        # React mount point with global styles
│   ├── index.css                       # Tailwind CSS v4 import and theme variables
│   ├── App.tsx                         # Brief composer and /api/public/briefs integration
│   ├── components/
│   │   └── ui/
│   │       ├── BeforeAfterSlider.tsx   # Pointer and keyboard slider comparing original prompt and refined brief
│   │       └── mosaic-prompt-template.tsx # Main UI shell, WebGL shader sky, GSAP motion, composer, results and drafts
│   ├── config/
│   │   ├── briefDetails.ts             # Keyword checks backing missing-detail chips and clarity meter
│   │   └── uiFeatures.ts               # Feature flags for optional composer UI enhancements
│   ├── demos/
│   │   └── demo-ember.tsx              # Standalone ember-accent example usage of MosaicPromptTemplate
│   └── lib/
│       └── refineApi.ts                # POST /api/refine client with timeout/abort handling and Markdown builder
├── test/                               # Automated backend and frontend tests
│   ├── backend_test.rb                 # Minitest suite for API routes, SQLite migrations, concurrency and PDF export
│   └── frontend.test.mjs               # Node test suite for clarity checks, URL builder, Markdown output and refine API
├── Gemfile                             # Ruby dependencies (sqlite3, webrick, minitest)
├── Gemfile.lock                        # Locked Ruby gem versions
├── index.html                          # HTML shell, page metadata and SVG favicon
├── LICENSE                             # Project license
├── package.json                        # NPM scripts and React/Vite/TypeScript/GSAP/Tailwind dependencies
├── package-lock.json                   # Locked JavaScript dependency tree
├── README.md                           # Setup guide, feature summary and configuration reference
├── SECURITY.md                         # Security policy and private vulnerability reporting instructions
├── tsconfig.json                       # Strict TypeScript configuration with @/* path alias
└── vite.config.ts                      # Vite config with React, Tailwind v4 and /api proxy to port 8000
```

## Tech Stack and Key Design Decisions

| Layer | Choices in Code | Design Decisions |
|---|---|---|
| **Frontend UI** | React 18, TypeScript, Vite 6, Tailwind CSS v4 | Single-app brief composer and follow-up question view. |
| **Motion & Visuals** | Custom WebGL shader background, GSAP + ScrollTrigger, inline SVG pixel font | Keeps visuals self-contained in `mosaic-prompt-template.tsx` with reduced-motion and coarse-pointer fallbacks. |
| **Feature Toggles** | Static flags in `src/config/uiFeatures.ts` | Separates composer enhancements (chips, meter, pixel morph, slider, reactive mosaic) so each can be disabled cleanly. |
| **Client State** | React component state | Request text, extraction progress, and checklist interaction state are held in memory; the public composer does not save browser-local drafts. |
| **Backend API** | Ruby 3+, standard-library WEBrick + `Net::HTTP` | Zero framework overhead (`OneAsk::App`) shared identically between local WEBrick (`server.rb`) and Vercel Ruby functions (`vercel_handler.rb`). |
| **Database** | SQLite (`sqlite3` gem) or PostgreSQL (`pg` gem) | SQLite is convenient locally; `ONEASK_DATABASE_URL` selects PostgreSQL for durable hosted storage. |
| **Evidence & Privacy** | Regex extraction fallback, `OPENAI_API_KEY` integration, `mask_personal_data` | `confirmed` items require an exact verbatim quote match; common email/UPI/phone strings are masked before configured upstream AI calls. |
| **Auth & Abuse Control** | Bearer `ONEASK_ADMIN_TOKEN`, `RateLimiter`, 1 MB payload cap | Admin routes are isolated behind `Authorization: Bearer`; public extraction and refinement use in-memory per-client limits. |

## Health and runtime visibility

`GET /api/health` is public and read-only. It runs `SELECT 1` against the configured database and reports the adapter, schema version, extraction mode, and whether prompt refinement is configured. It does not expose database URLs, API keys, connection errors, or user data. A failed database probe returns HTTP `503` with a generic degraded state; server logs retain exception details for operators.

The frontend checks the endpoint on first render and from a **Check again** button in the footer. The status shows whether the API and database are reachable, the adapter and schema version, and which extraction capabilities are enabled. Brief extraction still returns its own error message if a request fails after the health check.

This is a basic readiness indicator, not full production monitoring: there is no alerting, distributed tracing, provider-latency dashboard, or payment/billing integration.
