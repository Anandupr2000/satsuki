# SATSUKI — Agent handoff

## Current state
- D01–D10 locked; eight-batch strategy approved.
- PAY-01 code generation reported complete by owner; local validation pending.
- T21–T24 reported delivered; T25 unconfirmed; T25–T32 not authorized.
- Owner confirmed (2026-12-09): the zip + my T21–T25 packages ARE the full codebase; no Git yet; PAY-01 is NOT in it (generated elsewhere, still unintegrated). Baseline = zip + T21–T25 + B02. Snapshot stack verified: Next 16.5.0, Payload 3.91.0, SQLite.
- B01 assessment delivered. **B02 delivered (local, sandbox-validated), awaiting review.** B03–B08 pending owner approval.
- STORE-01 planned for B06 subject to assessment.

## B01 result (docs in `docs/rbac/`)
- Reports: `B01-repository-assessment.md`, `B01-collection-endpoint-inventory.md`, `B01-permission-mapping.md`, `B01-migration-recovery-plan.md`, `B01-completion-report.md`.
- Key findings: only two effective tiers today (admin vs everyone); `finance` not enforced anywhere; null role treated as admin; manual paid confirmation not role-gated; staff self-update includes email/password; no audit/session/rate-limit controls; SVG media allowed; no GraphQL route; REST only. Snapshot defects fixed by T21 (missing `transactionOptions`, paid double-cancel restock) are absent from this baseline.
- Checks: tsc pass; order/manual/pending/resume suites fail on baseline (pre-existing); `npm audit` 18 vulns. No code, migration or account changes; RBAC branch not created (no repo).
- **Blockers:** BL-1 provide real repo with `.git` (+PAY-01, T21–T24); BL-2 confirm T25 state; BL-3 choose emergency Super Admin provisioning channel. Open: matrix conflicts C3 (subscribers), C4 (customer edit).
- **B02 readiness: blocked** until BL-1..3 resolved.

## B02 result
- Code: `src/lib/rbac/{registry,identity,engine,audit,migrate}.ts`; `access.ts` now uses RBAC identity (active staff + known role; missing role is no longer admin); `Users.ts` has five roles, `status`, protected `isEmergency`, `permissionVersion`, self-protection hooks. Migration `npm run rbac:migrate-roles` (dry run default; `--apply --backup-verified`). Tests: `npm run test:rbac` (+ regression suites all pass; tsc clean).
- Not yet done: collections still use coarse gates (B06); no durable audit store (B04); no sessions/onboarding/last-SA (B03); emergency Super Admin NOT seeded (BL-3 open); nothing applied to a real DB.
- Owner to-do before applying: init Git, back up DB + restore test, run migration dry run on a COPY, review conflicts.
- Open decisions: BL-3; matrix C3/C4 (encoded as proposed defaults).

## Next action
B03 awaits explicit approval. Read instructions.md and the B03 prompt first. Preserve existing repository handoff history; merge this status into it rather than overwriting newer findings. Read docs/payments/PAY-01-instructions.md for payment-related assessment. No application edits, migrations or account seeding in B01.

## Update after each batch
Record batch ID/status, baseline commit and branch, changed files, evidence/document paths, migration/backup status, actual validation commands/results, unresolved risks, deferred work, owner approval status and next authorized action. Never record secrets. Keep this file concise; link detailed reports instead of duplicating them.

## Batch tracker
| Batch | Status |
|---|---|
| B01 | Assessment delivered |
| B02 | Delivered, awaiting review (`docs/rbac/B02-completion-report.md`) |
| B03–B08 | Not authorized yet |
| PAY-01 / RBAC local validation | Pending |
| Production release | Not authorized |
