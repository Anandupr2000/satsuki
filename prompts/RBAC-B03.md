# RBAC-B03 — Staff Management and Authentication

Read `instructions.md`, `AI-agent-handoff.md` and relevant `docs/rbac/` findings. Confirm explicit owner authorization for this batch and preceding batch acceptance (except B01). Inspect current Git state and preserve newer work.

**Task:** Implement secure onboarding, lifecycle, recovery, session revocation/timeouts, rate limits, last-super protection and emergency provisioning per master instructions.

**Scope limits:** Gate sensitive mutations until B04 audit integration; email change remains gated until B08. No MFA or advanced session features. Follow master security, migration and deferred-scope rules. Automatic migrations only in authorized local implementation batches after verified recoverable backup. Report conflicts before changing locked requirements.

**Delivery:** Run safe applicable checks, record actual results and blockers in `docs/rbac/RBAC-B03-Completion-Report.md` using the report template. Update handoff with concise status and references. Preserve PAY-01 and existing functionality. Prepare independent checkpoint; no remote push or deployment.

Stop after this batch. Await Decision Planner review and explicit owner approval.
