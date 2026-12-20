# SQLite → PostgreSQL data copy: rehearsal procedure and result (2026-12-17)

Never run against the live SQLite file or production. Always: backup → copy → rehearse → compare → only then plan a cutover (owner approval required).

1. Take a SQLite backup copy (`cp satsuki.db <scratch>/copy.db`); the script opens it read-only.
2. Create an EMPTY Postgres database; apply the baseline: `DATABASE_URI=<owner-url> npx payload migrate`.
3. `node --import tsx src/scripts/sqlite-to-postgres.ts <copy.db> <owner-url> --report report.json`
   - refuses a non-empty target (exit 3); one transaction (all or nothing); converts booleans, timestamps (ms/ISO → timestamptz), JSON → jsonb; copies only columns present on both sides and reports dropped ones; fixes id sequences; checks per-table counts; never prints row contents; skips `payload_migrations` and the lock tables.
4. Compare through the app, not just SQL: load every collection via Payload on both databases and hash the normalised documents (done in the rehearsal with a throwaway script).
5. Apply `docs/b04c/db-roles.sql` as the owner, set the app's URL to `satsuki_app`, run the app smoke.

## Result on a copy of the current development database (43 tables, all 7 SQLite migrations applied, 21 populated tables)
- Script: COMMITTED, every populated table source count = target count (e.g. orders 4→4, products 4→4, audit_log 11→11, staff_sessions 12→12, users 1→1); no dropped columns, no source-only tables reported.
- App-level comparison (Payload Local API, depth 0, normalised): orders, products, users, media, audit-log, payment-audit, staff-sessions, payload-preferences and the home-page / email-settings / payment-settings globals hash identically on SQLite and Postgres. `site-settings` hash differs between runs even on the same database (default-generated values), so it is excluded.
- Scope caveat: the dev database is tiny and has no customers, setup tokens, outbox rows or role-config versions; the production copy must be rehearsed the same way before any cutover.
- Not decided (owner): cutover window, whether to keep staff sessions (all staff would simply sign in again), media/payment-proof files (still on local disk; R2 step), and rollback = keep the SQLite file untouched.

## Later: `--sync` and Postgres to Postgres

- `sqlite-to-postgres.ts --sync` (and `npm run db:copy-from-postgres`, `src/scripts/postgres-to-postgres.ts`) migrate the target, add missing columns, and upsert by id into a target that already has data. Trigger-guarded tables such as `audit_log` are updated with the trigger disabled inside the transaction. Needs the direct owner URL. See deploy.md, section on moving data to Neon.
- `src/scripts/import-from-old-db.mjs` now reports columns present in the old file but missing from the current database (their data is not copied).
