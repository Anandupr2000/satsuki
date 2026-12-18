# OBS-01 planning proposal (2026-12-18) — NOT IMPLEMENTED, awaiting owner approval

Per the spec's planning gate, nothing below has been built, no schema has changed and no credentials or external calls exist. Decisions needed from the owner are in section 12.

## 1. What I inspected (existing building blocks to reuse)
- **Audit log** (`audit-log`, append-only, DB triggers): records WHO did WHAT on purpose. It is not an error log and stays separate (different retention and readers).
- **Email outbox (T36)** `src/lib/delivery/*`: a proven pattern for a durable queue: atomic claim (`FOR UPDATE SKIP LOCKED` on Postgres), lease, exponential backoff, failure classes, hold, "exhausted" end state, stalled-scheduler detection. OBS-01's delivery worker should copy this pattern rather than invent a new one.
- **Scheduler**: `POST /store/cron/expire-orders` runs every minute on Render (cron job) and already runs the outbox, receipts, notification purge and approvals expiry. OBS-01's worker is one more step there (cadence = 1 minute).
- **Notification centre (T38)** and `alertSuperAdmins` (email): existing in-app and email alert paths for staff.
- **RBAC**: `audit.read`-style permissions exist; viewing errors would be Super Admin only (no new permission needed to start).
- **Hosting**: Render + Neon + R2 (B04C). Logs written to stdout by Render are NOT durable enough to be the record.

## 2. Principles (from the spec)
Central `captureError()` is the only API modules call; modules never call Google. Redact BEFORE persistence. Primary record is our database. Sheets is a copy. Logging can never throw into, wait for, or slow a checkout/payment/order/inventory operation (fire-and-forget with a bounded in-process buffer; if the DB write fails the event goes to a bounded memory ring and stdout line, never an exception, never recursion).

## 3. What counts as an error (classification)
Captured: unexpected exceptions; failed business operations (payment webhook processing failed, stock release failed, email gave up, receipt claim failed, storage write failed, DB/connection errors, scheduler step failed, audit write refused); client crashes from the storefront/admin.
NOT captured as system errors: validation failures, 4xx caused by the caller, declined cards, customer cancellations, rate-limit denials, expected permission denials (those are audit/security events).
Severity: `critical` (money/stock/auth integrity at risk, pipeline down), `error` (operation failed, needs a person), `warning` (recovered/retried), `info` (not sent to Sheets by default).
Categories → tabs: checkout, payment, upi, auth, order, email, inventory, cms_admin, api_server, frontend, system.

## 4. Schema (needs approval) — two new tables, additive migrations for SQLite and Postgres
`error-events` (source of truth, one row per DISTINCT problem = fingerprint, with counters):
`fingerprint` (unique, hash of category+module+operation+normalised message+top stack frame), `category`, `severity`, `module`, `operation`, `environment`, `message` (redacted, ≤500), `stack` (redacted, ≤4000 chars, frames only), `entityRef` (e.g. `order:1234`, safe ids only), `firstSeenAt`, `lastSeenAt`, `occurrences`, `lastEventId`, `lastCorrelationId`, `status` (open/acknowledged/resolved), `sheetState` (pending/sent/dead), `sheetAttempts`, `sheetNextAttemptAt`, lease fields, `sheetLastError`.
`error-occurrences` is NOT created: only a bounded sample (first, last, and a capped ring of the last 20 event IDs/timestamps in a json field) is kept per fingerprint, so a flood of identical errors cannot grow storage. Alternative if you want every occurrence queryable: add the table with 30-day retention (cost: volume).
Retention: resolved events 90 days, others 180 days (proposal), purged by the existing cron.
Access: Super Admin read; acknowledge/resolve by Super Admin; nobody can create/edit through REST.

## 5. Redaction (before persistence)
Allow-list shape for context (`{ orderId, collection, route, statusCode, provider }`), not "log everything then scrub". Plus a scrubber over message/stack: removes emails, phone numbers, bearer/JWT/`token=` values, cookies, Stripe keys (`sk_`, `whsec_`, `pi_…secret`), card-like numbers, UPI ids and long digit strings (UTR), URLs' query strings and anything under `/payment-proofs/` or signed R2 URLs, and the `Authorization` header. Request bodies are never captured. Unit tests with hostile fixtures.

## 6. Capture points
Next route handlers via a small `withCapture()` wrapper (checkout, webhook, cron, customer endpoints, upload handlers); Payload `afterError` hook (global) for collection/hook/access failures; the existing `try/catch` sites that currently swallow errors (outbox failure, receipt retry, stock release, storage handler, scheduler steps) call `captureError` instead of `catch {}`; `/store/client-error` endpoint (rate-limited per IP, size-capped, same redaction, accepts only an allow-listed shape) fed by a tiny error boundary + `window.onerror` in the storefront and admin; `instrumentation.ts` `onRequestError` for unhandled server errors. Rollout in slices, checkout/payment first.

## 7. Delivery to Google Sheets
- **Auth**: a dedicated Google **service account** with no project roles; the spreadsheet is shared with its email as **Editor on that one file only**. JSON key stored as a Render secret (`GOOGLE_SA_JSON`, or split `GOOGLE_SA_EMAIL` + `GOOGLE_SA_PRIVATE_KEY`) and, optionally, encrypted in an admin global like the email/storage settings. Never committed, never logged. `GOOGLE_SHEET_ID` is config. Scope `https://www.googleapis.com/auth/spreadsheets` only.
- **Worker**: a step in the existing 1-minute cron: claim ≤ N pending events (atomic, leased), group by tab, ONE `values.append` per tab per run (batching), mark sent. Target latency: **p95 under 3 minutes** from capture to a row in the sheet while the cron runs every minute. Not instantaneous.
- **Idempotency/dedupe**: the sheet row carries the event ID in its first column; a repeat sends an UPDATE of the fingerprint's row (last seen, count) instead of a new row. Before append the worker de-dupes by reading the ID column for the last N rows (bounded) so a crash-after-send never duplicates more than once-bounded.
- **Retry/DLQ**: backoff 1, 2, 5, 15, 60 minutes, max 8 tries; after that `sheetState=dead` (dead letter) and a row in `SHEETS_DELIVERY_ERRORS` is attempted once the sheet works again. Dead rows can be re-queued by a Super Admin.
- **Quota**: Sheets API default 60 write requests/min/user: batching keeps us at ≤ ~13 calls/min even in a storm; a global cap and a "storm" mode (aggregate into the occurrence counter, send at most one update per fingerprint per 5 minutes). Sheet size cap: a 10M-cell limit exists; rows are trimmed monthly (see 12).
- **Tabs**: exactly the 13 in the spec; `ERROR_OVERVIEW` = one row per open fingerprint (updated in place), the category tabs = append-only history of first sightings + status changes, `SHEETS_DELIVERY_ERRORS` = delivery failures. Header row created on first run; columns per spec: UTC timestamp, event id, correlation id, module, category, severity, environment, redacted message, redacted stack, endpoint/operation, entity ref, fingerprint, first/last seen, count, status.
- **Sheet as reporting only**: nothing ever reads the sheet back into the app.

## 8. Alerting (separate from Sheets)
Needs an owner-approved channel. Proposal: (1) email to Super Admins via the existing path for any `critical` event (deduped: once per fingerprint per hour) and for "Sheets delivery dead-lettered ≥ N or oldest pending > 30 minutes"; (2) in-app notification (new type in the existing centre); (3) the existing health check: `/store/health` gets a second, independent signal if the error queue itself cannot be written. Optional later: a webhook to Slack/WhatsApp. An email alert can fail when email is the thing that is broken, so critical alerts also appear on the admin dashboard banner (no dependency on email/Sheets).

## 9. Non-blocking and recursion safety
`captureError` never awaits the DB on the caller's path (queued microtask, timeout 500 ms, bounded buffer 200, drop-oldest with a counter). A re-entrancy guard stops errors inside the logger from being captured again. A failure to persist emits a single rate-limited stdout line. Tests assert that a throwing/slow logger does not change a checkout result or latency.

## 10. Tests to add
Redaction fixtures (every secret class above, plus PII); fingerprint stability/normalisation; dedupe and counters; flood (10k identical errors → 1 row, bounded work); concurrent claim on Postgres (two workers); fake Sheets server: success, 429, 5xx outage, partial failure, duplicate-after-crash, auth failure → backoff → DLQ → requeue; tab routing; non-blocking (logger down, slow, throwing); alert dedupe; client-error endpoint abuse (size, rate, shape); capture-site integration (webhook failure produces exactly one event; expected 4xx produces none).

## 11. Effort and order
Slice 1: core (`captureError`, redaction, fingerprint, store, collection, migrations, retention, tests) → Slice 2: delivery worker with a FAKE Sheets endpoint, DLQ, alerts, admin view → Slice 3: capture sites (checkout/payment first), client-error endpoint → Slice 4 (after you provide credentials): real Sheets verification. Slices 1–3 need no external account.

## 12. Decisions needed from the owner
1. Approve the schema (one `error-events` table; occurrences table yes/no).
2. Retention: 90/180 days OK? Sheet row trimming policy (e.g. keep last 90 days, monthly cleanup)?
3. Alert channel and thresholds (email to Super Admins + in-app + dashboard banner proposed; Slack/WhatsApp later?). Who receives them?
4. Google: who creates the project, service account and spreadsheet (and in which Google account/Workspace)? Confirm "service account with the sheet shared to it as Editor on that file only" and where the key lives (Render secret only, vs also encrypted in admin).
5. Severity `info` never goes to Sheets: agree?
6. Latency target "p95 under 3 minutes" OK?
7. Do you want admin screens to acknowledge/resolve errors inside the app, or Sheets-only visibility?
8. Environments: one spreadsheet with an `environment` column, or separate sheets for staging/production?
