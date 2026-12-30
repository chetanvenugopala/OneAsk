# Security Policy

Thank you for helping keep OneAsk safe for everyone. We welcome coordinated, private security reports and review every submission carefully.

## Built-in Protections

- **Scoped access controls:** Developer endpoints (`/api/briefs*`) require an `Authorization: Bearer` token (`ONEASK_ADMIN_TOKEN`, minimum 32 bytes when starting the Ruby server) validated via byte-wise comparison (`secure_equal?`).
- **Hashed, revocable client links:** Client questionnaire links use random tokens generated with `SecureRandom.urlsafe_base64(32, false)`. Only SHA-256 digests are persisted in SQLite (`share_links.token_hash`), active links can be revoked at any time, and client endpoints return only the active question, pending assumption approvals, and completion status rather than the full developer brief or raw source text.
- **Request bounds and validation:** JSON request payloads are capped at 1 MB (`BoundedHTTPRequest` and `parse_json`), and string fields enforce strict length limits (`source_text`: 20,000 chars, `/api/refine` `prompt`: 8,000 chars, client answers/corrections: 2,000 chars, `question_overrides`: 500 chars for known checklist keys).
- **Parameterized database queries:** SQLite operations use parameterized placeholders (`?`) with `PRAGMA foreign_keys = ON`.
- **Rate limiting and transport checks:** Public brief creation (`/api/public/briefs`), `/api/refine`, and client-link endpoints enforce in-memory per-client rate limits with `429 Retry-After` responses. Configured `OPENAI_BASE_URL` endpoints must use HTTPS unless targeting a loopback address for local development, and upstream AI calls enforce connect and read timeouts.
- **Browser and local server safeguards:** The local Ruby server binds to `127.0.0.1` by default, applies an origin allowlist for CORS, and sets `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`. The React UI renders text with standard JSX escaping (no `dangerouslySetInnerHTML` or `innerHTML`) and opens external links with `rel="noreferrer"`.

## Secrets and User Data

- **Backend-only secrets:** `ONEASK_ADMIN_TOKEN` and `OPENAI_API_KEY` are read solely from backend environment variables and are never included in frontend bundles.
- **Repository hygiene and file permissions:** `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `backend/data/`, `node_modules`, and `dist`. Local SQLite directories and database files are created with restricted permissions (`0700` and `0600`).
- **Pre-request PII masking:** Before sending user text to an external OpenAI-compatible provider, `mask_personal_data` replaces detected email/UPI-like identifiers and 10+ digit phone numbers with temporary tokens and restores them locally after parsing.
- **Browser-local convenience data:** Drafts, checklist progress, question overrides, and saved question templates are stored in browser `localStorage` on your device. Follow-up drafts and share links are never sent automatically; copying or opening them is user-initiated.

## Reporting a Vulnerability

Please report suspected security vulnerabilities privately instead of opening a public issue:

1. Use **Private Vulnerability Reporting** on the repository's GitHub **Security** tab (`https://github.com/chetanvenugopala/OneAsk/security`), or contact the repository maintainers directly.
2. Include a clear description of the issue, steps to reproduce, affected files or endpoints, and potential impact.

We will acknowledge your report, investigate promptly, and work with you on coordinated disclosure before any public announcement.
