# Privacy Policy for OneAsk

**Effective Date:** `[Insert Effective Date, e.g., December 30, 2026]`  
**Website:** [https://one-ask.vercel.app/](https://one-ask.vercel.app/)

> **Notice:** This is a generic privacy policy template tailored to OneAsk's codebase. Fill in the bracketed owner, location, age, retention, and contact placeholders and review them against your hosting and deployment settings before publishing.

---

## 1. Who We Are

OneAsk is operated by **`[Owner or Business Name]`** (`[Country]`). OneAsk helps freelance developers and small teams turn unstructured client website requests into structured briefs and follow up on missing project details.

For privacy questions or requests, contact us at **`[Contact Email]`**.

---

## 2. Information We Collect

OneAsk does not require public visitors to create an account or log in, and file attachments/uploads are disabled in the web composer. Depending on how you use the site, we collect:

- **Project notes and brief prompts:** Text you enter or submit in the OneAsk composer (for example, to extract a brief via `POST /api/public/briefs` or refine notes via `POST /api/refine`), along with your selected extraction mode (`Fast extract` or `Thorough brief`).
- **Client information you paste into OneAsk:** Because users often paste raw emails, chat messages, or project notes from their clients, that text may contain client names, business details, contact details, or other information. **Please remove unnecessary sensitive personal information before pasting client messages.** Once submitted:
  - The text is processed to generate the checklist, deliverables, and follow-up drafts.
  - If you share the generated client questionnaire link (`/?client_token=...`), the client link view shows only the highest-priority open question, pending assumption statements, and completion status — it does not return the full original pasted message.
- **Client questionnaire responses:** When a client opens a shared `/?client_token=...` link, OneAsk collects the answers they submit and whether they approve or correct flagged assumptions.
- **Temporary technical metadata (IP address):** The backend temporarily holds the requester's IP address in server memory to enforce rate limits on public brief creation, AI refinement, and client-link endpoints. IP addresses are not saved in OneAsk's SQLite database.

---

## 3. How We Use Information

We use the information you and your clients submit to:

- Extract structured requirements, confirmed quotes, assumptions, deliverables, and open questions into a brief.
- Optionally rewrite rough notes into a structured Markdown prompt when AI refinement is enabled.
- Display the active question and pending assumptions on tokenized client questionnaire links (`/?client_token=...`) and record responses.
- Draft editable follow-up messages for you to review (OneAsk never sends messages to clients automatically).
- Protect the service from automated abuse and excessive requests through rate limiting.

---

## 4. AI Processing

OneAsk supports both local rule-based extraction and optional AI-assisted extraction and prompt refinement:

- **Without an AI key configured:** Fact extraction runs locally in the backend using pattern matching (`extract_facts_locally`), and no prompt text is sent to an external AI model (`/api/refine` is unavailable).
- **When an AI provider is enabled (`OPENAI_API_KEY` configured):** Project notes sent for extraction or `/api/refine` are forwarded over HTTPS to the configured OpenAI-compatible API endpoint (by default `https://api.openai.com/v1/chat/completions`, model `gpt-4o-mini` unless configured otherwise).
- **Basic masking before AI calls:** Before sending text to the AI provider, OneAsk's backend runs `mask_personal_data`, which detects patterns matching email addresses, UPI-like identifiers, and phone numbers with 10 or more digits, replaces them with temporary tokens, sends the masked text to the AI provider, and restores the original values locally after the response returns. Other text in the prompt (such as names, business details, or non-matching numbers) is still sent to the AI provider.

---

## 5. Sharing and Third Parties

We do not sell your personal information. Data may be shared or processed with the following parties strictly to operate OneAsk:

- **Hosting provider (Vercel):** OneAsk (`https://one-ask.vercel.app/`) is built to deploy on Vercel, which receives web requests and executes serverless API handlers.
- **AI provider (if enabled):** The configured OpenAI-compatible service receives masked project notes when AI extraction or refinement runs.
- **Clients you invite via share links:** Anyone who holds an active `/?client_token=...` link can access the current open question and pending assumptions for that brief and submit responses until the link is revoked.
- **WhatsApp (user-initiated only):** Clicking **Open in WhatsApp** opens a `wa.me` link pre-filled with the follow-up message you choose to share. That action happens only when you click the button and is governed by WhatsApp's own privacy policy.

---

## 6. Cookies, Local Storage, and Analytics

In its current application code, OneAsk:

- Does **not** run third-party analytics or advertising trackers.
- Does **not** set tracking or session cookies from application code.
- Does **not** store user data in browser `localStorage` or `sessionStorage`.

Client questionnaire access uses the token in the page URL query string (`/?client_token=...`). Hosting platforms (such as Vercel) may still process standard server logs or technical routing metadata under their own platform policies.

---

## 7. Data Retention

Briefs, extracted checklist items, deliverables, client answers, follow-up drafts, brief revision snapshots, and SHA-256 digests of client tokens are stored in a SQLite database:

- **Hosted serverless default:** When deployed on Vercel with default settings (`ONEASK_DB_PATH` unset), the SQLite file is written to temporary serverless storage (`/tmp/oneask.sqlite3`), which is non-persistent and is cleared when serverless instances restart or recycle.
- **Persistent database deployments:** If a persistent database path is configured (`ONEASK_DB_PATH`), records remain stored until deleted or overwritten. Currently, OneAsk does not include an automated retention purge job or a self-serve "delete brief" button in the web UI (developers with API admin access can revoke active client links via `DELETE /api/briefs/:id/share-link`).
- **Configured retention policy:** `[Insert retention policy — e.g., Brief data is kept only temporarily while the hosted instance is active / kept for up to X days unless you request deletion earlier.]`

---

## 8. Security

OneAsk includes technical safeguards in code, such as:

- Hashing client share tokens with SHA-256 before storing them in SQLite (allowing active links to be revoked).
- Protecting developer API routes (`/api/briefs*`) with a server-side Bearer token (`ONEASK_ADMIN_TOKEN`) using constant-time comparison.
- Using parameterized SQLite queries, 1 MB request body caps, field length limits, HTTPS checks for external AI endpoints, rate limiting, and `X-Content-Type-Options: nosniff` / `Cache-Control: no-store` headers.
- Rendering text safely via standard React escaping without raw HTML injection.

No method of transmission over the internet or electronic storage is completely risk-free, so please avoid entering highly sensitive personal or payment details.

---

## 9. Your Rights and Choices

Depending on your region (`[Target Users' Regions, e.g., Global / India / EU / UK / US]`), you may have rights to ask what information is stored about you, request corrections, revoke a client questionnaire link, or ask for your data to be deleted.

Because OneAsk does not have user accounts or a self-serve brief deletion tool in the public UI:

- **Before submitting:** You can edit or remove sensitive names or contact details from your notes.
- **To request access, correction, link revocation, or deletion:** Email **`[Contact Email]`** and include the brief ID or client questionnaire link so we can locate the relevant record. We will review and respond within **`[Response Timeframe, e.g., 30 days]`**.

---

## 10. Children's Privacy

OneAsk is intended for freelance developers, teams, and business clients and is not directed to individuals under the age of **`[Minimum Age, e.g., 13 / 16 / 18]`**. We do not knowingly collect personal information from children under that age. If you believe a child has submitted personal information through OneAsk, please contact **`[Contact Email]`** so we can review and remove it if stored.

---

## 11. International Data Transfers

OneAsk is operated from **`[Country]`** and hosted on cloud infrastructure (Vercel), with optional AI processing through an external OpenAI-compatible provider. As a result, text submitted through OneAsk may be processed on servers located outside your home country or region.

---

## 12. Changes to This Policy

We may update this Privacy Policy as OneAsk's features or data handling practices change. When we make updates, we will post the revised version here and update the **Effective Date** at the top of the page.

---

## 13. Contact Us

If you have questions about this Privacy Policy or want to make a data request, contact:

- **Operator:** `[Owner or Business Name]`
- **Country:** `[Country]`
- **Email:** `[Contact Email]`
- **Website:** [https://one-ask.vercel.app/](https://one-ask.vercel.app/)
