# RBAC-B06 — Business Module Authorization

Read `instructions.md`, `AI-agent-handoff.md` and relevant `docs/rbac/` findings. Confirm explicit owner authorization for this batch and preceding batch acceptance (except B01). Inspect current Git state and preserve newer work.

**Task:** Secure existing business operations at all access paths using approved role scopes. Read PAY-01 reference. Implement STORE-01 only if B01 confirms feasibility and owner approves resolution of blockers.

**Scope limits:** No new deferred financial/order/content workflows; preserve Stripe lifecycle and preview-only gateways. Follow master security, migration and deferred-scope rules. Automatic migrations only in authorized local implementation batches after verified recoverable backup. Report conflicts before changing locked requirements.

**Delivery:** Run safe applicable checks, record actual results and blockers in `docs/rbac/RBAC-B06-Completion-Report.md` using the report template. Update handoff with concise status and references. Preserve PAY-01 and existing functionality. Prepare independent checkpoint; no remote push or deployment.

Stop after this batch. Await Decision Planner review and explicit owner approval.
