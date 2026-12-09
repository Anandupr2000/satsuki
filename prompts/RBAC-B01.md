# RBAC-B01 — Repository Assessment and Migration Preparation

Read `instructions.md`, `AI-agent-handoff.md` and relevant `docs/rbac/` findings. Confirm explicit owner authorization for this batch and preceding batch acceptance (except B01). Inspect current Git state and preserve newer work.

**Task:** Inspect Git, stack, authentication, collections/globals, REST/GraphQL, Local API, hooks, actions, files and existing business features. Assess PAY-01, STORE-01, verified administrator mapping, emergency seeding, transaction support, backup/restore and migration dependencies. Produce repository assessment, collection/endpoint inventory, permission mapping, migration/recovery plan and completion report.

**Scope limits:** Assessment only; no application edits, migrations, account creation, dependency upgrades or external side effects. Safe Git preparation and documentation allowed. Follow master security, migration and deferred-scope rules. Automatic migrations only in authorized local implementation batches after verified recoverable backup. Report conflicts before changing locked requirements.

**Delivery:** Run safe applicable checks, record actual results and blockers in `docs/rbac/RBAC-B01-Completion-Report.md` using the report template. Update handoff with concise status and references. Preserve PAY-01 and existing functionality. Prepare independent checkpoint; no remote push or deployment.

Stop after this batch. Await Decision Planner review and explicit owner approval.
