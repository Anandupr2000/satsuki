# Acceptance checklist — not yet executed

## Per batch
- [ ] Scope and preceding approval verified; no unrelated changes.
- [ ] Safe available type/lint/test/build checks recorded with actual results.
- [ ] Structural migration (if authorized) backed up and restore verified; no real data reset.
- [ ] Completion report, handoff and checkpoint reviewed; owner approves next batch.

## Final local validation after B08
- [ ] V01 PAY-01: encrypted/write-only credentials, switch gating, preview-only alternatives, historical mode/account routing, webhook signatures/idempotency, resume/expiry/manual confirmation, no new checkout side effects when disabled.
- [ ] V02 staff: invite/temp 24h, reset 30min, email change 24h, password composition, cooldown 5/15/60min, idle 60min/warning 5min, absolute 12h, revocation, inactive denial, emergency login alerts and idempotent provisioning.
- [ ] V03 all five roles: direct REST/GraphQL/Local API/action/field/file bypass attempts, customer isolation, scoped records, unpaid dispatch denial, concurrent last-super protection.
- [ ] V04 configuration: draft isolation, invalid dependencies/ceilings denied, publish/restore/reset new versions, affected sessions revoked.
- [ ] V05 audit: append-only even for SA, mandatory reasons, atomic failure rollback, restricted detail access logging, CSV/JSON export redaction and formula safety, private files, security alerts.
- [ ] V06 CMS: authorized widgets, real data, empty/error states, responsive navigation, approvals/no self-approval, notifications, profile and permission summary.
- [ ] V07 combined regression: browsing/cart/customer login, checkout, orders, stock holds/release, fulfilment, content, STORE-01 and PAY-01 independent switches and existing payment recovery.
- [ ] V08 readiness: migration rehearsal, verified recovery, security review, P0/P1 resolved, owner release approval. Restrict admin exposure pending appropriate security protections; MFA recommended before unrestricted public access.

No live charges or production changes. Record evidence and pass/fail/blocked per case. Full manual testing pending; automated checks during each batch remain mandatory where safe and available.
