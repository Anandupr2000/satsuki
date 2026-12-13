# RBAC-B04B — Durable audit store and enforcement: Completion Report

**Status: IMPLEMENTED AND TESTED IN A SANDBOX COPY OF THE UPLOADED REPO. Not applied to your real `satsuki.db`. Not committed, merged or pushed. B05 not started.**

## 1. Provenance
| Item | Finding |
|---|---|
| Baseline | Your uploaded `satsuki-ai-handoff.zip` (B02 + B03 + B04A integrated, baseline migration). No `.git` in the upload, so no commit hash. |
| Owner decisions used | Q1 (denied without reason → `security.access.restricted`), Q2 (`store`/`email`/`export` = 7 years), Q3 (`users`→`staff` in the sink), BL-3 (invitation, no credential file), B03/B04A accepted, **no real-DB migration approval**. |
| Not available to me | `AI-agent-handoff.md`, `docs/rbac/completion-report-template.md` (this report follows the B04A sections), your real `satsuki.db`. |

## 2. Scope delivered
| Requirement | Where | Evidence |
|---|---|---|
| 1 Durable append-only store | `collections/AuditLog.ts` (`audit-log`), `audit-store/guard.ts` | Tests: update/delete/bulk/unscoped create refused for every role and with `overrideAccess`; REST PATCH/DELETE/POST refused for a signed-in Super Admin; GraphQL switched off for the collection; DB triggers abort raw UPDATE/DELETE |
| 2 Staff auditing connected, atomic | `audit-store/sink.ts`, `install.ts`, `payload.config.ts` `onInit` | Test: with the sink failing, `createStaff` and `setStaffStatus` roll back (no user, status unchanged, no half rows); service resumes afterwards. `users`→`staff` mapped in the sink; catalogue is authoritative for category/allowlist. B03 files are unchanged |
| 3 Scoped reads + restricted-access log | `audit-store/policy.ts`, `read.ts`, collection `access`/field access/read hook | Tests per role; IP/user agent Super Admin only; reading full history or financial activity writes `security.access.restricted`; read refused if that write fails |
| 4 Export | `audit-store/export.ts`, `POST /api/audit-log/export` | Super Admin only, reason + confirmation, filters validated, formula-safe (B04A serialiser), no network columns, in memory only, cap 10 000, audited **before** data is returned (fail closed), refusals and failures recorded; cross-site POST refused |
| 5 Private files | `lib/rbac/files.ts`, `app/store/admin/private-file/route.ts`, `PaymentProofs.ts` | Payment screenshots: `payments.read` only (Order/Content managers lose access), 5-minute links bound to person + file, audited per open, fail closed, `no-store`/`nosniff`/sandbox headers. Payload's own file URL is also permission-checked and audited (≤ once/min/person) |
| 6 Security events and alerts | `policy.ts` (severity), `install.ts` (email), `GET /api/audit-log/alerts` | In-app = security-filtered audit view (Super Admin). Email to Super Admins for warning/critical events, fixed text with no detail, one per action per 10 min, only if the row really exists. B03's own cooldown/emergency emails are not duplicated |
| 7 PAY-01 / checkout unchanged | — | No PAY-01, webhook, checkout, resume or manual-confirm code touched; their suites unchanged in result (see §5) |
| BL-3 | `emergency.ts`, `scripts/rbac-provision-emergency.ts` | `inviteEmergencySuperAdmin`: only an active Super Admin can invite; idempotent; refuses existing emails; audited with a reason; holder sets own password via the normal invitation. Credential-file code removed. B03's emergency test rewritten accordingly |

## 3. Files
**New:** `src/collections/AuditLog.ts`; `src/lib/rbac/audit-store/{guard,policy,sink,denied,read,export,install}.ts`; `src/lib/rbac/files.ts`; `src/app/store/admin/private-file/route.ts`; `src/migrations/20261213_100725_b04b_audit_log.{ts,json}`; `tests/rbac-audit-policy.test.mts` (9), `tests/rbac-audit-store.test.mts` (9); this report.
**Changed:** `src/payload.config.ts` (register `AuditLog`, `onInit` installs the store); `src/migrations/index.ts`; `src/payload-types.ts` (regenerated); `src/collections/PaymentProofs.ts` (read = `payments.read`, audited file handler); `src/lib/rbac/emergency.ts`; `src/scripts/rbac-provision-emergency.ts`; `src/lib/rbac/audit-foundation/catalog.ts` (actors for events whose actor is not yet a valid staff identity: `staff.login*`, `staff.onboarding.complete`, `staff.password.reset`, `security.access.restricted`, `audit.export`); `tests/rbac-staff.test.mts` (emergency test only); `package.json` (`test:rbac`).

## 4. Migration
Generated with `npx payload migrate:create b04b_audit_log`; it only creates `audit_log` (+ indexes) and one column on `payload_locked_documents_rels`. Tested on an **empty scratch DB**: baseline + B04B run cleanly; table.column diff against a dev-push DB built from the same config: **identical (620 = 620)**; after boot both triggers exist. **Not tested on a copy of your dev DB (I do not have it) and not applied to `satsuki.db`.** The append-only triggers are created at every start-up (idempotent), so no hand edit of the migration is needed. Until the migration is run, audited staff actions refuse to run (safe failure).

## 5. Checks actually run (sandbox, Node 22, Payload 3.91, real SQLite)
| Check | Result |
|---|---|
| `npm run test:rbac` | **99/99** (engine 16, identity 9, staff 22, foundation 34, policy 9, store 9) |
| `npx tsc --noEmit` | clean |
| All 15 test files (`node --import tsx --test tests/*.test.mts`) | 193/195. The 2 failures (`payments.test.mts`; `orders.test.mts` #20 "partial legacy SQLite schema") **fail identically on your untouched upload in my sandbox**, so they are not caused by B04B. You reported everything passing, so they are probably environment-specific; please confirm on your machine |
| Not run | `next build`, lint, a browser, real email, upload through the admin UI, migration on a copy of your dev DB, real `satsuki.db` |

Note: `npm run test:all` uses `node --test tests/` (a directory), which fails on Node 22 in my sandbox; I used the glob above.

## 6. Findings and conflicts (for your decision)
1. **Payment QR image is in public media (conflict, not changed).** `PaymentSettings.upi.qrImage` uploads to `media`, which is world-readable. Moving it to a private collection changes the PAY-01 schema and needs a data move, which conflicts with "leave PAY-01 unchanged". Recommend B06. Impact is limited (the UPI ID is shown to shoppers anyway), but it is not "separated from ordinary media" yet.
2. **Reading audit rows via the admin list** is logged at most once a minute per person and area (to avoid one record per page view).
3. **Alert email can be sent for an event whose transaction later rolled back** — guarded by a check that the row exists, but the check runs before a later rollback of an *outer* operation; negligible.
4. **P1 platform risk unchanged:** overlapping SQLite writes (`SQLITE_BUSY`). Audit writes join the caller's transaction or run through the existing serialised `atomic()`, so they do not add a new unserialised writer. Not fixed here.
5. **Limits:** retention is a label only; DB triggers do not stop someone with file access to the DB from dropping the table; no tamper detection or off-site copy (AUD-05/06); no UI beyond the standard admin list and JSON endpoints (B07).
6. Existing `PaymentAudit` (payment-settings change log) stays separate; it is not merged into `audit-log`.
7. A second AI agent produced a different B04 (`audit-events`, global transaction serialisation, `private-files`). **Do not merge both.** Its P1 fix (`dbResilience`) is the only part worth reviewing separately.

## 7. Commands for you
```bash
# 1. unpack the zip over the repo root, then
npm run test:rbac                       # expect 99 passing
npx tsc --noEmit
# 2. scratch migration check (does not touch satsuki.db)
DB_PUSH=false DATABASE_URI=file:./fresh.db npx payload migrate && rm fresh.db
# 3. on a COPY of your dev DB (stop the server first)
cp satsuki.db copy.db && sqlite3 copy.db "PRAGMA integrity_check;"
DB_PUSH=false DATABASE_URI=file:./copy.db npx payload migrate:status && DB_PUSH=false DATABASE_URI=file:./copy.db npx payload migrate
# 4. only after you approve: back up and apply to satsuki.db the same way
```

## 8. PROGRESS.md entries to paste
- Section 4: **B04B** → ✅ in sandbox (`audit-log` collection, sink, scoped reads, export, private proofs, alerts, emergency invitation); 🟡 not applied to the real DB.
- Section 6: close "emergency.ts still implements the random-file option" (replaced by invitation).
- Change log: `R5 | 13 Dec 2026 | B04B delivered; migration 20261213_100725_b04b_audit_log generated, tested on empty DB only | sandbox run`.

## 9. Status table
| Category | Items |
|---|---|
| Implemented | all seven B04B tasks above plus BL-3 |
| Verified (by execution) | 99 RBAC tests, strict `tsc`, empty-DB migration + schema parity, trigger installation |
| Unverified | browser/admin UI behaviour, real email, migration on your DB copy, `next build`, the 2 payment/orders failures on your machine |
| Deferred | QR image separation (B06), role editor (B05), audit UI (B07), tamper detection/retention tooling |
**Unresolved P0/P1 from B04B: none new.** Known P1 (SQLite concurrency) remains open.
