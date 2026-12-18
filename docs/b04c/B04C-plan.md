# B04C — PostgreSQL / Neon, storage, jobs (status 2026-12-17)

## Done in source (not run against Postgres)
- `@payloadcms/db-postgres@3.91.0` installed (exact pin, matches Payload).
- `src/payload.config.ts` chooses the adapter from `DATABASE_URI`: `postgres://`/`postgresql://` → Postgres (`push: false`, `migrationDir: src/migrations-pg`, pool `DB_POOL_MAX`, default 5); anything else → SQLite as before. SQLite path re-tested (rbac-role-config 18/18).

## Not done / needs a Postgres server
1. Baseline: `payload migrate:create` against an EMPTY disposable Postgres → `src/migrations-pg/`. Never reuse `src/migrations/*` (SQLite SQL, includes B05). B05 tables are part of the schema, so they come with the baseline.
2. Run the baseline on a fresh disposable DB; compare schema; rehearse a data copy from a backup (row counts, relations).
3. Neon decisions needed: pooled (pgbouncer, transaction mode) vs direct URL for migrations/transactions, region, branch strategy, SSL (`?sslmode=require`).
4. Append-only audit at DB level (triggers or REVOKE UPDATE/DELETE) + least-privilege app role.

## SQLite-only / single-instance code to replace before multi-instance
- `lib/inventory.ts` `withStockLock` (process-local queue); callers: `receiptClaim.ts`, `rbac/tx.ts`, `orderFlow.ts`, `customer.ts`-adjacent flows. Needs row locks (`SELECT … FOR UPDATE`) or conditional UPDATEs.
- `lib/delivery/payloadStore.ts` `claimDue`/`adminUpdate` (process lock + read-back): replace with `UPDATE … WHERE id=? AND (locked_until IS NULL OR locked_until<now) RETURNING *`.
- `setupTokens` single-use consumption (comment says conditional UPDATE needed on Postgres).
- `rbac/tx.ts` SQLITE_BUSY background-work queue.
- Receipt claim (`receiptClaim.ts`).
- B05 role versions: unique `key` is a valid guard on Postgres, but a unique violation aborts the transaction; the recovery path already reads outside `req` — to be proven by a two-connection test.

## Storage / jobs / ops (all need owner approval or accounts)
- R2 for media + private payment proofs (signed short-lived URLs, audited); payment-proofs currently on local disk (`payment-proofs/`).
- Scheduler for order expiry + outbox runner with `CRON_SECRET` (Render cron), stalled-scheduler alert exists.
- Render topology, health check, secrets, DNS/TLS, backups/PITR, restore drill, rollback runbook.
