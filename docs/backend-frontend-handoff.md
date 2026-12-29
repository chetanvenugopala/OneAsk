# Backend and frontend integration handoff

## Status of this checkout

This repository currently contains a Vite/React landing-page and interaction demo. It does not contain a backend implementation or a defined frontend-to-backend API contract. Treat the product behavior below as requirements from the product brief, not as shipped functionality.

The current application is mounted by `src/main.tsx`. `src/App.tsx` renders `MosaicPromptTemplate` with OneAsk marketing copy. The template's composer trims the prompt, shows a local nudge for an empty prompt, optionally calls its `onSubmit` prop, and then animates a local demo build log and preview. `App.tsx` does not provide `onSubmit`, so submitting the current demo does not call a server. The displayed build steps and preview are simulated.

## Local setup

The checked-in app uses React, TypeScript, Vite, Tailwind's Vite plugin, and GSAP. It is not a Next.js application. There are no backend or database SDK dependencies in `package.json`.

```sh
npm ci
npm run dev
```

The current frontend does not require environment variables. `npm run typecheck` and `npm run build` are the available static validation commands.

## Backend contract inventory

| Area | Implemented in this checkout |
|---|---|
| Routes or server actions | None found; there is no server framework or API route directory. |
| Data model or persistence | None; no brief, answer, user, or client-link records are stored. |
| Brief extraction / LLM | None; no LLM client or extraction service is configured. |
| Validation and ranking | No server-side quote checks, fixed checklist, or blocker ranking. |
| Authentication / authorization | No user or client authentication flow or access policy. |
| Share links | No link creation, token validation, or client questionnaire route. |
| Follow-ups, approvals, export | No follow-up generation, approval persistence, or PDF export implementation. |
| Request/response and error format | Not defined. There are no backend payloads or error responses to integrate with. |

Do not treat the component's `MosaicSubmit` type as a backend DTO. It currently has the UI shape `{ prompt: string, platform: string, model: string, files: string[] }`; that callback is optional, is not wired by `App.tsx`, and does not establish a server request, upload format, response, or error contract.

## Product behavior in the brief (not implemented)

The backend and connected UI still need to support the following product requirements:

- Turn a pasted client message into a structured website brief.
- Use `Confirmed`, `Missing`, and `Assumption` as the planned item states. A `Confirmed` item must have a matching quote from the client's message; without evidence it must not be marked confirmed.
- Derive missing questions from a fixed website checklist, and rank them by how much work each answer blocks.
- Let a client answer one question at a time through a link without creating an account. Answers can include choices and “Not sure”; “Not sure” becomes an assumption for client approval.
- If the client does not reply, prepare a follow-up draft about that blocker.
- Let the developer review each brief item and provide assumption approval, a deliverables checklist, and editable PDF export.

Payments, chat, voice notes, and non-website projects are outside the supplied brief.

## Frontend integration notes

1. The current landing-page entry is `src/App.tsx`; the composer and its demo state are in `src/components/ui/mosaic-prompt-template.tsx`.
2. The optional `onSubmit` callback is the existing UI seam for a future integration, but its present payload is demo-oriented. Agree on and document the backend request, response, validation, and error shapes before wiring it to a service.
3. The current marketing copy uses “Unclear” (including “Not sure” staying “Unclear”), while the supplied product brief calls for an `Assumption` that needs client approval. Align the UI vocabulary and state transitions with the product behavior before implementing the flow.
4. No share-link, client questionnaire, authentication, or API flow can currently be exercised end-to-end from this app.

## Handoff readiness

Backend integration is not ready to begin against a real service until its routes, data model, payloads, validation/error behavior, and client-link access rules are implemented and documented. Until then, frontend work can use local mock state, but it should not assume any endpoint, database schema, auth guarantee, or deployed service from this repository.
