# RBAC-B04 — Audit and Security

Read `instructions.md`, `AI-agent-handoff.md` and relevant `docs/rbac/` findings. Confirm explicit owner authorization for this batch and preceding batch acceptance (except B01). Inspect current Git state and preserve newer work.

**Task:** Implement append-only scoped audit, atomic mandatory audit, redaction, private file protection, CSV/JSON exports, security events and B03 integration.

**Scope limits:** No automatic retention disposal or external tamper-detection system. Follow master security, migration and deferred-scope rules. Automatic migrations only in authorized local implementation batches after verified recoverable backup. Report conflicts before changing locked requirements.

**Delivery:** Run safe applicable checks, record actual results and blockers in `docs/rbac/RBAC-B04-Completion-Report.md` using the report template. Update handoff with concise status and references. Preserve PAY-01 and existing functionality. Prepare independent checkpoint; no remote push or deployment.

Stop after this batch. Await Decision Planner review and explicit owner approval.
