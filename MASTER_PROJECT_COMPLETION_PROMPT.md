# SATSUKI — Master Completion Prompt
## One coding-agent instruction to audit, finish, validate and prepare the entire project for release

You are the senior full-stack engineer and release owner for the SATSUKI ecommerce project. Your objective is to take the **current repository** from its actual state to a fully implemented, tested and production-ready release candidate, without damaging existing working behaviour or owner data.

This is a master orchestration prompt. Work through the remaining project in bounded phases and update project documentation as you go. Do not treat the task list below as proof that a task is still incomplete: inspect the current repository and reconcile it with the latest owner decisions first.

---

# 0. First principles — authoritative state

1. The current working repository is authoritative for code. Inspect it before editing.
2. The latest owner-confirmed decisions in `PROGRESS.md`, `PROGRESS_COMPACT.md`, task documents and the current conversation are authoritative for scope and decisions. Resolve conflicts by using the newest explicit owner decision.
3. The owner confirms T1–T38, R1A/R1B and Group 2 T33–T35 as completed. Do not rebuild or reopen them merely because an older progress section says otherwise. Reopen only for a concrete defect, missing integration, regression or verification gap.
4. The latest supplied archive showed substantial B05 source already present. **Do not recreate B05 from scratch. Audit, repair and verify what exists.**
5. The explicit B07 requirement to redirect Payload `Users → Create New` to the existing Staff Invitation screen must be included.
6. Distinguish:
   - owner-reported complete;
   - source present;
   - tests actually run and passed;
   - integrated in the real local environment;
   - non-production acceptance passed;
   - production provisioned/released.
   Never collapse these into one status.
7. The previous archive had no `.git` or `node_modules`; re-check the actual working checkout. Do not assume its Git state or migration state.

## 0.1 Repository startup checklist

Before changing anything:

- `pwd`, `git status --short`, branch and recent relevant commits.
- Inspect `package.json`, lockfile, `.env.example` (never print secrets), project tree and actual runtime versions.
- Read `PROGRESS.md`, `PROGRESS_COMPACT.md`, `instructions.md`, task specifications, existing prompts and all relevant source comments.
- Inspect current migrations and migration registry; determine which are applied from a verified database copy or owner-provided migration state. Never guess.
- Inspect test scripts and test fixtures.
- Identify user changes/uncommitted work and preserve them.
- Create a baseline report of current tests/typecheck/build that can safely run without modifying owner data. If dependencies are absent, report that and do not fabricate results.
- Do not print secrets or customer data.

At the end of this initial audit, update the progress documents with the actual repository findings. Then proceed with tasks that are fully specified and authorised. If a decision is genuinely needed, stop only that dependent task, explain the exact decision and continue independent safe work.

---

# 1. Project architecture and target

Verify actual package versions. The most recently inspected manifest contained Payload 3.91.0, Next.js `^16.3.3`, React `^19.2.0`, TypeScript `^5.7.0`, and only the SQLite adapter. Do not assume this remains current.

Target production direction recorded by the owner:
- Application hosting: Render.
- Production database: Neon PostgreSQL.
- Object storage: Cloudflare R2.
- Local development may continue to use SQLite.
- Stripe currently sandbox-tested; do not activate live payments without explicit owner approval.
- Email provider and sender configuration must be verified with the owner; do not send real email without approval.

A production-ready implementation must not depend on SQLite-only locking, `SQLITE_BUSY` retries, process-local mutexes, or single-instance assumptions.

---

# 2. Immutable business and security invariants

These apply to every phase. Treat them as release-blocking.

## Payments and orders
- UPI UTR/reference entry or uploaded screenshot/proof is never proof of payment and must never automatically mark an order paid.
- Only an authorised staff member can manually confirm a UPI payment after independently checking the bank transaction.
- UPI manual confirmation must be idempotent and auditable.
- A server-calculated order total is authoritative. Never trust a browser-supplied price, total, discount, stock quantity or payment amount.
- If the customer paid a different amount, keep the server amount authoritative and route the mismatch to staff review; do not silently alter the order amount.
- Preserve Stripe webhook signature verification, idempotency, duplicate-event handling, payment/order state transitions and refund/cancellation semantics.
- Do not dispatch unpaid orders.
- Preserve stock hold, release, reacquisition and expiry invariants under concurrency.

## Accounts and privacy
- Preserve guest checkout and private guest order tracking.
- Preserve purpose-isolated tokens: tracking, `email_setup`, `browser_setup`, password reset and staff invitation/reset must not be interchangeable.
- Setup tokens must remain hashed, single-use, expiry-bound and atomically consumed.
- `email_setup` can prove mailbox ownership; `browser_setup` proves only the original checkout browser and must never verify email or link historical guest orders.
- Never let an unverified signup take over an existing account.
- Do not auto-login or reset passwords from return URLs.
- Preserve existing customer/staff identity separation and staff invitation workflow.
- Never expose private order/proof data to another customer or unauthorised staff member.

## Audit, logs and privacy
- Do not log raw tokens, passwords, cookies, payment credentials, UTRs, private proof URLs, full payment payloads or unnecessary customer PII.
- Redact secrets and personal data at the capture boundary, not merely in the UI.
- Keep audit events durable and append-only where required.
- Monitoring/Google Sheets must never be the primary business database or the only alert channel.

## Data safety
- Never reset, delete, reseed or overwrite owner data.
- Back up the database and perform a verified isolated restore before schema migrations.
- Never use Payload `push` as a substitute for reviewed migrations.
- Never run a down migration on owner data as a rollback strategy.
- No production migration, live payment, real customer email, production data mutation, deployment, Git push/merge or release without explicit owner approval.

---

# 3. Master work plan

Work one task at a time. Within each phase, inspect the existing implementation, make the smallest safe change, run targeted tests, run relevant regression tests, update both progress files, and report exact results before advancing.

## Phase A — B05: Configurable Role Editor audit, completion and verification

The latest archive already contained:
- `src/collections/RoleConfig.ts`
- `src/lib/rbac/roleConfig.ts`
- `src/lib/rbac/roleConfigEndpoints.ts`
- `src/lib/rbac/roleConfigRead.ts`
- `src/lib/rbac/roleConfigScope.ts`
- `src/components/admin/RoleEditor.tsx`
- `src/components/admin/RoleEditorClient.tsx`
- `src/components/admin/MyPermissions.tsx`
- migration `20261217_172219_perm_mngr_migrate`
- `src/scripts/rbac-migrate-roles.ts`
- `tests/rbac-role-config.test.mts`
- registered `/admin/roles` and `/admin/my-permissions` views.

Verify these files in the current checkout. Do not recreate them.

B05 required behaviour:
1. Persistent drafts separate from live configuration.
2. Permission impact review: additions, removals, unchanged grants, affected staff and sensitive changes.
3. Mandatory reason for publish, restore and reset.
4. Server-side validation against registry, active permission status, role ceiling, dependencies and locked permissions.
5. Atomic publication with stale-draft and concurrent-writer protection.
6. Immutable version history.
7. Restore a prior version as a new version, never rewrite history.
8. Reset to registry defaults as a new version.
9. Invalidate staff sessions whose effective permissions change.
10. Each staff member can see only their own read-only effective permission summary.
11. Super Admin identity/permissions remain fixed; no per-person permission overrides or new role creation.

Review carefully:
- Whether the unique role/version key is a sound cross-instance concurrency guard on PostgreSQL.
- Whether the audit event and version record are guaranteed to commit atomically.
- Whether session-version mismatch rejects stale sessions on every instance immediately after publish.
- Whether cleanup failure is observable and recoverable without claiming old sessions are still authorised.
- Whether every privileged operation re-authenticates the current actor inside the transaction.
- Whether draft write concurrency, restore/reset, and same-set no-op handling are correct.
- Whether the UI displays the actual published effective grants, not code defaults when a configurable role has a published override.
- Whether `MyPermissions` uses the current published configuration, not only `DEFAULT_GRANTS`, when deciding which permissions to display.
- Whether all B05 endpoints enforce authentication, same-origin/CSRF protection and server-side permission checks.
- Whether history cannot be edited/deleted through REST, GraphQL, Local API misuse or admin routes.
- Whether reason validation and redaction are consistent.
- Whether audit/history actor and resource references are accurate.

The inspected B05 migration uses SQLite-specific SQL. Do not run it against PostgreSQL. Coordinate with Phase E (B04C) for the PostgreSQL schema/baseline. Determine whether B05 tables/columns should be included in a clean PostgreSQL baseline rather than translating an already-applied SQLite migration. Never rerun an applied migration.

Run and record:
- `npm run test:rbac`
- `npx tsc --noEmit`
- Payload type/import-map generation as appropriate
- relevant integration tests against a disposable SQLite database
- PostgreSQL-specific tests after Phase E is ready
- admin browser tests for draft/publish/restore/reset/My Permissions.

B05 acceptance: all required behaviour works; security and concurrency tests pass; no role ceiling bypass; no stale session retains old authority; audit/history is durable; PostgreSQL compatibility is demonstrated rather than assumed.

## Phase B — B06: Business authorization, PAY-01 and STORE-01

Inspect the current authorization layer and all business actions before editing.

1. Route existing business authorization through the existing RBAC engine and record/field/state scope rules. Do not duplicate authorization logic in UI components.
2. Gate PAY-01 payment settings with the reserved `payments.settings.manage` permission. Verify the permission's current status, ceiling and registry entry. Do not activate or expand it by silently editing the registry; if the required activation/ceiling is not already approved, prepare the exact change and request approval.
3. Protect both Payload admin UI and server-side/global/REST/Local API write paths. Hiding a menu item is not authorization.
4. Preserve existing payment configuration and encrypted credential handling. Never reveal stored secrets.
5. Inspect the exact STORE-01 definition in the current docs/source comments. The historical task register labels it “store on/off switch if safe” but does not fully specify its behaviour. Do not invent what shoppers should see, which operations are blocked, or how existing orders are handled. If exact semantics are missing, ask the Product Owner for a narrow decision and continue independent B06 work.
6. Test every affected business operation using each role, including direct API requests and unauthorised Local API/admin paths.

B06 acceptance: all relevant actions are server-authorised, payment settings are gated by the approved permission, STORE-01 is implemented only to an agreed specification, and no existing payment flow is broken.

## Phase C — B07: CMS admin UX, navigation and staff creation redirect

Build on the current Payload admin custom dashboard, not a second CMS.

Scope:
- role-aware dashboard/navigation;
- staff profile and own-permission page integration;
- responsive, accessible admin experience;
- useful links and clear denial states;
- no duplicate permission engine.

### Mandatory Users → Create New redirect
When an administrator attempts to access Payload's direct `Users → Create New` route:
- redirect them to the **existing Staff Invitation screen**;
- hide/disable the standard Create New action where Payload supports it safely;
- discover the actual invitation route from the current source. Do not guess a URL;
- preserve the existing server-side restriction that direct user creation is denied;
- preserve invitation token hashing, expiry, one-time consumption, role assignment, audit and onboarding;
- do not create an alternative staff creation path;
- do not weaken the first-user/emergency provisioning safeguards;
- do not redirect unrelated collection create pages.

Test:
- Users list has no usable direct-create action for ordinary staff/admin roles;
- direct URL navigation to Users create redirects correctly;
- crafted REST/Local API direct create remains denied;
- staff invitation and invitation acceptance still work;
- first-user provisioning and emergency recovery remain intact;
- role-based access and mobile navigation work.

The task ownership remains: B03 owns the security restriction; B07 owns the admin UX/redirect. Do not move the security boundary into client-side navigation.

## Phase D — B08: Shared approvals, staff email change and integration hardening

1. Inspect B03 staff lifecycle and identify the existing staff email-change gate.
2. Implement the shared approval workflow for staff email changes only according to the current RBAC instructions and owner-approved rules.
3. Approval must be server-side, auditable, actor-bound, expiry-bound and resistant to self-approval or privilege escalation according to the existing policy.
4. Preserve email verification and session invalidation requirements.
5. Inspect existing T38 notification centre before making changes.
6. Reuse/extend `staff-notifications`, `staff-notification-reads`, endpoints and UI. Do not duplicate tables, events, endpoints or notification logic.
7. Complete integration hardening and regression preparation.
8. Do not silently introduce unrelated MFA, advanced session or deferred AUTH work.

Acceptance: staff email changes cannot bypass approval, notifications are integrated without duplication, and all approval transitions are tested for authorised/unauthorised actors, expiry, replay and concurrency.

## Phase E — B04C: PostgreSQL/Neon, storage and production infrastructure

This is distinct from already completed B04. It is a production foundation and must be completed before production release. Plan dependencies with B05–B08 so no SQLite-only schema/locking decisions become permanent.

### Database
- Add/select the Payload PostgreSQL adapter based on production DB URL while retaining SQLite local development if desired.
- Confirm Neon connection mode, pooled vs direct URL usage, region, branch strategy, SSL and environment variables.
- Create a **new PostgreSQL baseline migration** from the current schema. Do not reuse SQLite migrations as PostgreSQL migrations.
- Test migration against a fresh empty disposable PostgreSQL/Neon branch.
- Rehearse data copy from a database backup and compare row counts/critical relations.
- Confirm unique constraints, foreign keys, JSON/date/numeric semantics and transaction boundaries.
- Implement database-level append-only audit protection and least-privilege application DB role as specified.
- Validate role-config publishing and staff session version checks under concurrent multi-instance access.
- Make stock reservation/confirmation/release safe with PostgreSQL atomic/locking semantics.
- No process-local mutex is a correctness guarantee.

### Storage
- Use approved object storage (owner's current direction: Cloudflare R2) for public media and private payment proofs.
- Private proof access must be short-lived, signed, audited and staff-authorised.
- Do not make private proofs public or store long-lived public URLs.
- Verify upload limits, content types, access control, lifecycle and deletion policy.

### Jobs and workers
- Provision actual scheduled invocation of order expiry and email outbox processing.
- Ensure scheduler uses `CRON_SECRET`, correct cadence and safe retries.
- Ensure worker claims are safe across multiple instances.
- Alert on stalled scheduling and dead-letter/failure states.

### Operations
- Confirm Render service topology and health checks.
- Configure secrets without printing them.
- Verify DNS, TLS, proxy headers, cookie security, CORS/CSRF and trusted origins.
- Document backups, PITR and a tested restore process.
- Record deployment and rollback procedure.
- Do not deploy or provision paid services without approval.

Acceptance: fresh PostgreSQL baseline, restore/data-copy rehearsal, concurrency tests, object-storage access tests, scheduled workers, backup/restore evidence and a documented deployment plan.

## Phase F — R2–R5: quality, regression and external acceptance

The owner prefers feature development before QC/UAT. Perform this phase after the feature and infrastructure dependencies are stable.

- **R2:** remaining T29 edge-case tests. Tests only unless a concrete defect requires a narrowly scoped fix. Do not duplicate existing UPI manual-confirmation tests.
- **R3:** actual Next.js thank-you page, Server Action and cookie integration tests.
- **R4:** consolidated lifecycle regression across Stripe, UPI staff confirmation, receipt/account setup, setup tokens, order access, guest privacy, retries, expiry and concurrency.
- **R5:** non-production external acceptance using Stripe test credentials, synthetic/test customers and a controlled inbox/provider. Verify webhook signature, duplicate events, success/failure, provider acceptance vs actual inbox delivery, order and stock states, UPI manual confirmation boundary and staff permissions. Capture redacted evidence.

Never use live payment credentials or production customers for these tests. Never claim email delivery merely because the provider accepted a request.

## Phase G — OBS-01 / Group 7: central error monitoring and Google Sheets reporting

Implement a durable, non-blocking error-capture pipeline:
1. Capture structured errors at server/API/action/payment/order/auth/email/inventory/CMS boundaries.
2. Redact at source. Never record secrets, tokens, cookies, payment credentials, UTR, proof URLs or raw PII.
3. Persist to a durable queue/outbox; do not rely on browser logs or synchronous Sheets writes.
4. Deliver asynchronously to Google Sheets with bounded retries, backoff, deduplication and a dead-letter state.
5. Alert independently when delivery or the application pipeline fails.
6. Ensure logging failure never blocks checkout, payment confirmation, order transitions or inventory operations.
7. Google Sheets is a reporting destination, not the source of truth.

Use meaningful tabs (only where appropriate to actual event types):
- `ERROR_OVERVIEW`
- `CHECKOUT_ERRORS`
- `PAYMENT_ERRORS`
- `UPI_ERRORS`
- `AUTH_ERRORS`
- `ORDER_ERRORS`
- `EMAIL_ERRORS`
- `INVENTORY_ERRORS`
- `CMS_ADMIN_ERRORS`
- `API_SERVER_ERRORS`
- `FRONTEND_ERRORS`
- `SYSTEM_ERRORS`
- `SHEETS_DELIVERY_ERRORS`

Discover and use an approved Google integration/credential mechanism; do not hardcode service account secrets or invent credentials. If the Google account/permission is not connected or owner approval is required, implement the durable local queue and adapter boundary, document setup, and stop before sending data externally.

Test retry, duplicate, outage, DLQ, redaction, high-volume and non-blocking behaviour.

## Phase H — T36–T38 integration verification (do not rebuild)

The source already contains:
- T36 shared email outbox, retry/failure classes, hold-on-misconfiguration, resend and scheduler-stalled alert;
- T37 order status notification events;
- T38 staff notification centre and flood control.

Verify:
- migrations and DB stores;
- generated Payload types/import map;
- TypeScript and production build;
- outbox runner/cron authentication and safe multi-instance claims;
- real checkout event-to-email enqueue;
- UPI event only after staff manual confirmation;
- retry/hold/resend limits and duplicate-risk safeguards;
- notification endpoint RBAC filtering and per-user read state;
- UI browser behaviour, pagination, grouping, retention and alert states.
Do not duplicate T38 work inside B08.

---

# 4. Test and validation protocol

For each task:
1. Identify the smallest targeted test suite.
2. Add tests for the new behaviour and failure cases.
3. Run targeted tests.
4. Run relevant existing regression suites.
5. Run Payload type generation and import-map generation when needed.
6. Run `npx tsc --noEmit`.
7. Run `npm run build`.
8. Run browser tests/manual browser checklist for user-facing changes.
9. Run PostgreSQL-specific tests for database-dependent behaviour after B04C.
10. Record exact command, exit code and concise result in progress docs.

Do not claim tests passed if not executed. If a command cannot run, record why and what remains.

Suggested suites from the inspected package manifest (verify current scripts before use):
- `npm run test:all`
- `npm run test:orders`
- `npm run test:payments`
- `npm run test:accounts`
- `npm run test:notifications`
- `npm run test:rbac`

Do not indiscriminately run a destructive test against the owner's database. Use isolated temporary databases and test branches.

---

# 5. Documentation and handoff requirements

After each bounded task:
- Append a dated section to `PROGRESS.md`; do not rewrite historical sections.
- Update `PROGRESS_COMPACT.md` with current status and next step.
- Update the relevant task document/checklist and prompt status if present.
- Record files changed, migrations created (not merely planned), commands actually run, test results, unresolved defects, owner decisions and rollback/backup notes.
- Mark tasks complete only when acceptance criteria and required verification are satisfied.
- Preserve owner-reported status while separately recording evidence gaps.
- Keep a concise current task table with columns: task, implementation status, verification status, blockers, next action.

At the end produce:
1. Completed task list.
2. Remaining blockers and owner decisions.
3. Exact test/build/migration evidence.
4. Production readiness checklist.
5. Security/privacy review.
6. Deployment and rollback runbook.
7. Final release-candidate summary.

---

# 6. Explicit approval gates

Proceed autonomously with safe repository inspection, documentation, coding and isolated tests that are already within approved scope.

Stop and obtain explicit owner approval before:
- any destructive or irreversible database operation;
- applying migrations to the owner's real database or production;
- running migration rollback/down against owner data;
- production database cutover or data copy;
- provisioning or enabling paid services;
- connecting or transmitting data to Google Sheets or another external account if consent/credentials are not already approved;
- sending real customer/staff emails;
- using Stripe live mode or real payments;
- changing payment provider, fees, tax, delivery or other unresolved business policy;
- deploying, changing DNS, releasing, pushing or merging;
- expanding permissions/ceilings or changing Super Admin security invariants;
- implementing STORE-01 if its exact semantics are not specified.

Do not stop for approval on every routine code edit. Batch related work into the defined phases, report progress, and continue where safe.

---

# 7. Final release gates — project is not complete until all apply

- B05–B08 acceptance criteria are met.
- B04C PostgreSQL/Neon and storage acceptance is met.
- R2–R5 test and non-production acceptance evidence is complete.
- T36–T38 integration and runtime verification is complete.
- OBS-01 durable logging and Sheets delivery is verified or its external connection is explicitly documented as owner-pending.
- No P0/P1 security, payment, privacy, stock or order-lifecycle defects remain.
- Backup and restore have been rehearsed.
- Secrets, DNS/TLS, workers, monitoring and incident response are documented.
- Stripe live mode, real email, deployment and release have explicit owner approval.
- Both progress files and the final runbook accurately reflect the actual state.

**Start now with repository inspection and a source-vs-progress reconciliation. Then execute the phases in dependency order, one task at a time. Do not rebuild completed features, do not bypass approval gates, and do not claim completion without evidence.**