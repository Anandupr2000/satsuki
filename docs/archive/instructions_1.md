# SATSUKI — Coding Agent Instructions

**Updated:** 16 December 2026  
**Purpose:** Canonical working rules for all SATSUKI development groups and coding agents.

## 1. Source-of-truth order

1. Current repository code, schema, migrations and actual working tree determine what is implemented.
2. Latest explicit owner decisions determine intended behaviour and confirmed task status.
3. Tests establish coverage only; a test file existing does not prove the test was executed or passed.
4. `PROGRESS.md` is the append-only historical record; `PROGRESS_COMPACT.md` is the current handoff.
5. Roadmaps and prompts define planned work, not proof of implementation.
6. Older prompts, copied snippets and stale status tables are subordinate to current code and latest owner decisions.

If documents conflict, do not silently rewrite history. Inspect current source, preserve prior progress entries, add a dated reconciliation and clearly label owner-reported versus independently verified facts.

## 2. Mandatory pre-work inspection

Before any code change:
- Inspect `git status`, current branch and uncommitted changes; never overwrite user work.
- Read this file and `PROGRESS_COMPACT.md`.
- Inspect relevant source, production call sites, tests, generated types, package scripts, dependency versions, migrations and current DB adapter.
- Identify exact file ownership, shared-file conflicts and integration dependencies.
- Confirm target environment and whether a proposed operation touches production data.
- Work only on the task authorized by the owner. Planning-only prompts must not modify code.

## 3. Confirmed completion baseline

The owner explicitly reports **T1–T32 completed and verified**, including T25 and T28, and the UPI verification regression-test work. The B04 migration was applied and personally verified by the owner. Treat these as complete; do not schedule them again or ask for routine re-verification absent new contradictory evidence.

The latest repository archive may contain older progress documentation. The owner’s latest explicit completion report supersedes stale T26–T32 statuses in that snapshot. This is an owner-reported status, not a claim that this documentation-generation task independently reran the tests.

Keep the following separate:
- B04 migration: applied and owner-verified.
- B04B: delivered and owner-integrated per handoff.
- B04C: separate PostgreSQL/Neon readiness workstream; not completed by B04.

## 4. Global safety and delivery rules

- Plan first. Do not implement until the owner explicitly approves implementation when the task prompt requires approval.
- Break work into small, bounded tasks; stop at the prompt’s stop condition.
- Do not invent product decisions, provider configuration, schemas, file paths or test results. Ask when an owner decision is required.
- Back up the actual target database before schema changes. Never reset, reseed, delete or overwrite real orders, customers, payments or audit data.
- No production migration, deployment, live payment, production email, destructive DB operation, Git push/merge or production data change without explicit owner approval.
- Deliver only changed/new files with exact repository paths; do not return a full repository unless explicitly requested.
- Update `PROGRESS.md` append-only after each approved task and refresh `PROGRESS_COMPACT.md`; record commands and observed outputs accurately.
- Report inspected, owner-reported, tests added, tests executed, build/type-check results and external acceptance separately.
- Never claim a test/build passed unless it was run and its output observed.

## 5. Payment and order invariants — mandatory

### Stripe
- Server-calculated totals are authoritative. Never trust browser-supplied prices, stock, payment state, customer identity or order ownership.
- Preserve confirmed-payment gating, webhook signature verification, idempotency and stock invariants.

### UPI — manual verification only
- UPI verification must always be manual by authorised staff.
- Submitting a UTR/reference or uploading a screenshot/proof must never mark an order paid.
- Neither UTR nor screenshot submission may move an order into `order_processing`.
- Only authorised staff, after independently checking the bank transaction, manually confirms payment.
- Amount mismatch is flagged for staff review; staff contacts the customer and decides whether the order can proceed. Never auto-approve or silently change the server-calculated order total.
- Preserve the existing QR amount behaviour.
- Repeated staff confirmation must be idempotent and must not duplicate stock, receipt or account processing.
- Error monitoring may record a UPI workflow failure but must never change payment or order state.

## 6. Customer account and token invariants

- Account creation requires explicit account opt-in and confirmed payment.
- Existing customer credentials must never be overwritten, duplicated or taken over.
- `email_setup` proves mailbox ownership and may verify email/link eligible historical guest orders. `browser_setup` proves possession of the original checkout browser only; it must not verify email or link historical guest orders.
- Browser setup grants current-order access only. Neither setup path automatically signs the shopper in.
- Setup tokens are purpose-separated, random, hash-only at rest, customer/order-bound, expiring and single-use.
- Do not casually rotate/revoke a token already delivered to a customer.
- Never expose raw setup tokens, passwords, proof-cookie values, private tracking URLs or unnecessary customer details in logs, fixtures, HTML, error responses or spreadsheets.

## 7. Email and notification invariants

- Provider acceptance is not proof of inbox delivery.
- Email failure must not reverse a confirmed payment, cancel an order, or block checkout completion.
- Use durable idempotency/retry state where approved; do not claim exactly-once delivery without a protocol that guarantees it.
- Do not assume a Payload jobs worker or scheduler exists. Verify the actual configured runner and deployment.
- Customer emails are distinct from internal staff notifications.
- UPI-related customer notifications must not imply payment confirmation before staff manually confirms it.

## 8. Database and environment rules

- Current reviewed repo baseline: Next.js 16.5, React 19.2, Payload 3.91.0, SQLite for local development, Stripe. Confirm versions in the actual checkout before using APIs.
- Production direction: Neon PostgreSQL; object storage provider and final hosting topology remain decisions to confirm. Do not treat the planned stack as provisioned or implemented.
- SQLite is local-development/test use. Do not spend production-readiness scope solving SQLite-specific `SQLITE_BUSY`; do not add SQLite-only retries/locking workarounds as a substitute for PostgreSQL correctness. Keep local SQLite workflow functional.
- Production concurrency, transactions, migrations, worker execution and storage must be designed/tested for Neon PostgreSQL and the chosen hosting topology.
- Keep SQLite migrations separate from a newly generated PostgreSQL baseline. Never reuse SQLite SQL as PostgreSQL migrations.
- `DB_PUSH`/schema push and migration workflows must not be mixed on the same DB without an explicit, verified plan.

## 9. OBS-01 — central error monitoring and Google Sheets reporting

OBS-01 is a planned Group 7 task, not yet implemented. Its purpose is to make failures across customer-facing and staff-facing functionality visible quickly.

### Coverage expectation
Capture unexpected exceptions and handled operational failures that prevent a requested functionality from completing across:
- Frontend/browser runtime and critical UI actions;
- Next.js pages, Server Actions, route handlers and API endpoints;
- Payload collections, hooks, access control and admin operations;
- Checkout, Stripe webhooks, payment/refund processing and order lifecycle;
- UPI proof/reference submission and staff manual-confirmation workflow;
- Customer authentication, account setup and order access;
- Email provider calls, retries and notification dispatch;
- Inventory/stock reservation and release;
- Database, object storage, scheduled jobs, queues and infrastructure integrations.

Do not classify expected validation errors, normal customer cancellations, declined payments or ordinary 4xx responses as system failures unless they indicate an unexpected defect or a failed business operation. Define severity and classification explicitly.

### Reporting design
- Central structured logger/error-capture interface; modules must not call Google Sheets directly.
- Durable backend persistence/outbox or equivalent retryable queue is the source of truth.
- Google Sheets is a reporting/visibility destination only; Sheets/API outages must not lose the primary error record or affect checkout/payment/order operations.
- Near-real-time delivery must be defined by a measurable target and actual worker/scheduler cadence. Do not promise instantaneous delivery.
- Use a least-privilege Google service identity, secret management, batching, backoff, idempotency/deduplication and delivery-failure monitoring.
- One spreadsheet with meaningful tabs, including at minimum: `ERROR_OVERVIEW`, `CHECKOUT_ERRORS`, `PAYMENT_ERRORS`, `UPI_ERRORS`, `AUTH_ERRORS`, `ORDER_ERRORS`, `EMAIL_ERRORS`, `INVENTORY_ERRORS`, `CMS_ADMIN_ERRORS`, `API_SERVER_ERRORS`, `FRONTEND_ERRORS`, `SYSTEM_ERRORS`, and `SHEETS_DELIVERY_ERRORS`.
- Every record should include timestamp (UTC; IST display optional), error/event ID, correlation/request ID, module/functionality, category, severity, environment, sanitised message/stack, endpoint/operation, safe entity reference where permitted, fingerprint, first/last seen and occurrence count/status where applicable.
- Never log passwords, tokens, cookies, auth headers, payment credentials, full UTR/reference values, private proof URLs, raw request bodies, unnecessary customer PII or secrets. Redaction must happen before persistence.
- Critical alerting is separate from Sheets and needs an owner-approved channel/threshold. A spreadsheet row alone is not an immediate alert.
- Logging must be non-blocking from the user operation’s perspective, bounded, observable and safe against recursive logger failures.

### OBS-01 planning gate
First inspect existing audit log, email log, job/queue, RBAC, deployment and database structures. Propose schema, retention, Google API authentication, sheet/tab schema, delivery worker, rate limits, retry/DLQ, alert channel, access policy, cost/quota handling and tests. Stop for owner approval before schema changes, external credentials or implementation.

## 10. Required final report for every task

- Task ID, scope and dependency status.
- Files inspected and files changed.
- Exact behaviour implemented or design proposed.
- Tests added and exact commands actually run, with observed results.
- Migrations/schema impact and backup/rollback plan.
- Security/privacy review and redaction review where logging is involved.
- Limitations, owner decisions still needed and next recommended task.
- Explicit statement that no out-of-scope task was started.
