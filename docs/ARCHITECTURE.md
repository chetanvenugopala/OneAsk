# OneAsk Architecture

## Overview

OneAsk turns unstructured client website requests into structured, evidence-backed briefs. A user types or picks an example request in the browser, gets live local feedback on missing details (budget, timeline, audience, goal), and submits the request to a Ruby backend.

The backend extracts checklist items (via local regex rules or an optional OpenAI-compatible API), verifies that confirmed facts match client-provided text, stores the brief in SQLite, and issues a hashed client link so the client can answer the next missing question one at a time and approve assumptions. When an AI key is configured, the composer also refines the prompt into structured Markdown and displays a before-and-after comparison slider.

## System Architecture

```mermaid
flowchart LR
  User["User or Client Browser"] -->|"UI rendering and localStorage"| FE["React + Vite Frontend"]
  FE -->|"/api proxy (dev) or VITE_ONEASK_API_URL"| App["Ruby API Core (OneAsk App)"]
  WEBrick["Local HTTP Server (backend/server.rb)"] --> App
  Vercel["Vercel Functions (api/*.rb via vercel_handler.rb)"] --> App
  App -->|"Parameterized SQL"| DB[("SQLite Database")]
  App -->|"HTTPS + masked PII (when OPENAI_API_KEY is set)"| OpenAI["OpenAI-Compatible API (OPENAI_BASE_URL)"]
  FE -->|"User-initiated follow-up link"| WA["WhatsApp Web (wa.me)"]
```

## Request Flow

```mermaid
sequenceDiagram
  actor User
  participant UI as MosaicPromptTemplate
  participant Local as briefDetails and localStorage
  participant API as Ruby API Core
  participant LLM as OpenAI-Compatible API
  participant DB as SQLite Database

  User->>UI: Type messy request in composer
  UI->>Local: analyzeBriefDetails(prompt) and save draft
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
  API->>DB: Insert brief, items, deliverables, version and link hash
  API-->>UI: Return extracted brief + client_url and refined result
  UI-->>User: Show timeline, evidence brief, checklist, slider and share link
```

## Frontend Components

```mermaid
flowchart TD
  Main["main.tsx (React Root)"] --> App["App.tsx (Route Switch + /api/public/briefs)"]
  App -->|"?client_token present"| CQ["ClientQuestionnaire.tsx (Sequential Q and A + Approvals)"]
  App -->|"Default landing view"| MPT["MosaicPromptTemplate (WebGL Sky, GSAP and Composer)"]
  MPT -->|"Feature toggles"| Flags["uiFeatures.ts"]
  MPT -->|"Live keyword scoring"| Details["briefDetails.ts"]
  MPT -->|"Refinement and .md export"| Refine["refineApi.ts"]
  MPT -->|"Original vs refined view"| Slider["BeforeAfterSlider.tsx"]
  App -->|"Same-origin client URL"| URLUtil["clientQuestionnaireUrl.ts"]
```

## Project Structure

```text
OneAsk/
├── api/                                # Vercel Ruby serverless function entrypoints
│   ├── health.rb                       # GET /api/health handler
│   ├── refine.rb                       # POST /api/refine handler
│   ├── public/
│   │   └── briefs.rb                   # POST /api/public/briefs handler
│   └── client-links/
│       ├── [token].rb                  # GET /api/client-links/:token handler
│       └── [token]/
│           ├── answers.rb              # POST client answer handler
│           └── approvals.rb            # POST assumption approval or correction handler
├── backend/                            # Ruby API service and persistence layer
│   ├── oneask.rb                       # Core OneAsk::App router, SQLite schema, AI/local extraction, rate limiter and PDF export
│   ├── server.rb                       # Local WEBrick server, CORS/security headers and overdue follow-up sweeper
│   ├── http_server.rb                  # Streaming 1 MB body-size guard for WEBrick requests
│   └── vercel_handler.rb               # Request/response adapter mapping Vercel handlers to OneAsk::App
├── docs/                               # Project documentation
│   ├── ARCHITECTURE.md                 # System architecture, diagrams and project structure overview
│   └── backend-frontend-handoff.md     # API contract, SQLite data model, env vars and deployment notes
├── public/
│   └── robots.txt                      # Static crawler rules
├── src/                                # React + TypeScript frontend
│   ├── main.tsx                        # React mount point with global styles
│   ├── index.css                       # Tailwind CSS v4 import and theme variables
│   ├── App.tsx                         # Switches composer vs client questionnaire and calls /api/public/briefs
│   ├── components/
│   │   ├── ClientQuestionnaire.tsx     # Client-facing one-question-at-a-time form and assumption approval UI
│   │   ├── client-questionnaire.css    # Styles for the client questionnaire page
│   │   └── ui/
│   │       ├── BeforeAfterSlider.tsx   # Pointer and keyboard slider comparing original prompt and refined brief
│   │       └── mosaic-prompt-template.tsx # Main UI shell, WebGL shader sky, GSAP motion, composer, results and drafts
│   ├── config/
│   │   ├── briefDetails.ts             # Keyword checks backing missing-detail chips and clarity meter
│   │   └── uiFeatures.ts               # Feature flags for the five composer UI enhancements
│   ├── demos/
│   │   └── demo-ember.tsx              # Standalone ember-accent example usage of MosaicPromptTemplate
│   └── lib/
│       ├── clientQuestionnaireUrl.ts   # Helper constructing same-origin ?client_token= URLs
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
| **Frontend UI** | React 18, TypeScript, Vite 6, Tailwind CSS v4 | Single-app switch between composer and `?client_token=` view avoids extra router dependencies. |
| **Motion & Visuals** | Custom WebGL shader background, GSAP + ScrollTrigger, inline SVG pixel font | Keeps visuals self-contained in `mosaic-prompt-template.tsx` with reduced-motion and coarse-pointer fallbacks. |
| **Feature Toggles** | Static flags in `src/config/uiFeatures.ts` | Separates composer enhancements (chips, meter, pixel morph, slider, reactive mosaic) so each can be disabled cleanly. |
| **Client State** | React state and browser `localStorage` | Stores request drafts, acceptance checklist state, and up to 30 reusable question templates locally per browser. |
| **Backend API** | Ruby 3+, standard-library WEBrick + `Net::HTTP` | Zero framework overhead (`OneAsk::App`) shared identically between local WEBrick (`server.rb`) and Vercel Ruby functions (`vercel_handler.rb`). |
| **Database** | SQLite (`sqlite3` gem) with `PRAGMA user_version` | Zero-config local file storage (`backend/data/oneask.sqlite3` locally, `/tmp/oneask.sqlite3` in serverless) storing briefs, items, snapshots, and deliverables. |
| **Evidence & Privacy** | Regex extraction fallback, `OPENAI_API_KEY` integration, `mask_personal_data` | `confirmed` items require an exact verbatim quote match; common email/UPI/phone strings are masked before configured upstream AI calls; client tokens are stored as SHA-256 hashes. |
| **Auth & Abuse Control** | Bearer `ONEASK_ADMIN_TOKEN`, `RateLimiter`, 1 MB payload cap | Admin routes are isolated behind `Authorization: Bearer`; public routes use in-memory per-client limits while developer routes remain API-only. |
