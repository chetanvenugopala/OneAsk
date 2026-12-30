# Contributions

OneAsk was built collaboratively across frontend design, API handling, backend workflows, and prompt refinement.

## Team Members & Roles

| Team Member | Role |
|---|---|
| **Akshay S** | Frontend and design |
| **Chandana B M** | Backend |
| **Chetan Venugopala** | Frontend and backend, API handling, and fine-tuning the instructions that generate the refined prompt |

## Key Contributions

### Akshay S
- Built frontend UI enhancements and toggleable feature flags in `src/config/uiFeatures.ts` and `src/config/briefDetails.ts` (missing-detail chips, pixel clarity meter, pixel morph transition, and reactive mosaic effects).
- Implemented the prompt-refinement UI (`src/components/ui/BeforeAfterSlider.tsx`, `src/lib/refineApi.ts`), Copy / Markdown `.md` export, inline retry feedback, and frontend unit tests in `test/frontend.test.mjs`.
- Built responsive 6-card Examples layout updates, mobile optimizations, touch interactions (tap/drag pixel scatter, tap ripples, active press states), and the custom SVG arrow cursor with its 6-square trail in `src/components/ui/mosaic-prompt-template.tsx`.
- Authored project documentation including `SECURITY.md` and `docs/ARCHITECTURE.md`.

### Chandana B M
- Implemented core Ruby API and SQLite persistence workflows in `backend/oneask.rb` and `backend/server.rb`, along with schema migrations, cursor pagination, per-client rate limiting, and Minitest coverage in `test/backend_test.rb`.
- Built local rule-based brief extraction fallback, overdue follow-up draft generation with background sweeping, and Vercel Ruby serverless adapters (`api/*.rb`, `backend/vercel_handler.rb`).
- Added the `/api/client-links/:token` lifecycle endpoints alongside the sequential `ClientQuestionnaire` interface (`src/components/ClientQuestionnaire.tsx`, `src/components/client-questionnaire.css`).
- Documented the API contract and data model in `docs/backend-frontend-handoff.md` and refined demo messaging in `README.md`.

### Chetan Venugopala
- Initialized the repository (`LICENSE`, Vite/React/TypeScript foundation, and base Mosaic landing-page template in `src/components/ui/mosaic-prompt-template.tsx`) and configured Ruby/SQLite deployment dependencies (`Gemfile`, `Gemfile.lock`).
- Hardened backend HTTP request handling with the 1 MB streaming guard in `backend/http_server.rb`, tightened HTTPS provider and payload checks, and added brief/API contract test coverage.
- Built full-stack brief creation and review flows (`POST /api/public/briefs`, brief status clarity indicators, revision snapshots, acceptance criteria and follow-up workflows, and same-origin client links in `src/lib/clientQuestionnaireUrl.ts`), plus PII masking around the `/api/refine` and extraction provider calls and fine-tuning of the refined-prompt generation instructions.
- Added starter example prompts and introduced the custom desktop cursor interaction.
