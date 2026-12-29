
# OneAsk

OneAsk is a client-brief product concept for freelance website developers. This repository currently contains a Vite/React landing-page and interaction demo; the backend workflows described by the product concept are not implemented here.

## Get started

Requirements: Node.js and npm.

```sh
npm ci
npm run dev
```

The development server prints the local URL when it starts. No environment variables are currently required.

## Available checks

```sh
npm run typecheck
npm run build
```

## Current implementation

- The app is mounted from `src/main.tsx`; the OneAsk demo content is in `src/App.tsx`.
- The reusable landing-page and prompt interaction are in `src/components/ui/mosaic-prompt-template.tsx`.
- Prompt submission currently drives a simulated client-side build animation. It does not call an API or persist data.
- This checkout does not include backend routes, a database, authentication, client share links, brief extraction, or PDF export.

See the [backend and frontend integration handoff](docs/backend-frontend-handoff.md) for the verified implementation inventory, product requirements that remain unimplemented, and integration notes for the frontend developer.
