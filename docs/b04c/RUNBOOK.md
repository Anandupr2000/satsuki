# SATSUKI production runbook (draft, 2026-12-17)

Status labels used below: **TESTED** = exercised in this repository's tests or a rehearsal on a disposable database; **DRAFT** = written but never run against the real service (Neon, Render, R2, Stripe live, real email, DNS). Nothing in this file has been executed against production. Every step marked ⚠ needs the owner's explicit approval first.

## 1. Topology
| Part | Service | Notes |
|---|---|---|
| App (storefront + CMS admin) | Render web service `satsuki` (`render.yaml`) | health check `GET /store/health` |
| Scheduler | Render cron job `satsuki-scheduler`, every minute | calls `POST /store/cron/expire-orders` with `CRON_SECRET` |
| Database | Neon PostgreSQL | app role `satsuki_app`; migrations role = owner (direct URL) |
| Files | Cloudflare R2 (or disk in dev), chosen in Admin → Content → File storage | both buckets private |
| Payments | Stripe (test mode until approved) + UPI manual confirmation | live mode needs ⚠ owner approval |
| Email | provider chosen in Admin → Email settings | real sends need ⚠ owner approval |

## 2. Secrets (set in Render; never in git, never printed)
`PAYLOAD_SECRET`, `ORDER_LINK_SECRET`, `ENCRYPTION_KEY` (64 hex; **losing it makes saved email/storage/payment secrets unreadable: back it up in a password manager**), `CRON_SECRET`, `DATABASE_URI` (app role), `MIGRATION_DATABASE_URI` (owner, direct), `STRIPE_*`, optional `R2_*`, `NEXT_PUBLIC_SITE_URL`, `APP_URL` (cron). Rotate by: set the new value → redeploy → (for `CRON_SECRET`, change web and cron together). Rotating `PAYLOAD_SECRET` signs everyone out. Rotating `ENCRYPTION_KEY` requires re-entering the email, storage and payment secrets (DRAFT: no re-encryption tool exists).

## 3. First-time provisioning (in this order) — all ⚠ (paid services, real data)
1. Neon project, region near Render; create database. Decide pooled vs direct: **app = pooled URL, migrations = direct URL** (DRAFT; session-level features such as `FOR UPDATE` inside a transaction work through a transaction-mode pooler, but this was only tested on a direct connection).
2. Apply the baseline as the owner: `DATABASE_URI=<direct owner url> npx payload migrate` (TESTED on empty PostgreSQL 16; Neon not tried).
3. Run `docs/b04c/db-roles.sql` as owner after setting a real password for `satsuki_app` (TESTED: app boots and runs checkout/stock/audit paths as that role; DDL, TRUNCATE and audit UPDATE/DELETE are denied).
4. Create the first Super Administrator through Payload's first-user screen (no other creation path exists), or the emergency account with `npm run rbac:provision-emergency` (see `docs/rbac`).
5. Data from the old SQLite database, only if needed: `docs/b04c/data-copy-rehearsal.md` (TESTED on a copy of the dev database; rehearse the production copy first).
6. R2 buckets + token, then Admin → File storage (see `R2-and-scheduler-setup.md`). Move old files with `npm run files:migrate-r2`.
7. Render: create the blueprint from `render.yaml`; set the secrets; `autoDeploy` stays off.
8. Stripe test keys + webhook endpoint `https://<domain>/store/webhook`; confirm in test mode before anything live.
9. DNS: point the domain at Render; TLS is issued by Render. Set `NEXT_PUBLIC_SITE_URL` to the final https URL **before** go-live (links in emails, same-origin checks and cookies depend on it).

## 4. Deploying a change
1. On a branch, run: `npx tsc --noEmit`, `npm run build`, the SQLite suite (`for f in tests/*.test.mts …` or `npm run test:all`) and the PostgreSQL run with `TEST_DATABASE_URI=postgres://…/…test…` (TESTED procedure; see §9).
2. If the change adds a migration: it must exist for BOTH databases (`src/migrations` for SQLite dev, `src/migrations-pg` for Postgres), be additive where possible, and be reviewed. Never use Payload `push` in production (disabled for Postgres). Never run a down migration on real data.
3. ⚠ Take a backup (§6), then deploy. Render runs `preDeployCommand` (migrations as owner) before starting the new version.
4. Verify (§5). Merge/push/deploy decisions are the owner's.

## 5. Post-deploy checklist
- `GET /store/health` → `{"ok":true}`.
- Render cron job last runs succeeded; admin dashboard shows no "scheduler stalled" banner.
- Sign in as Super Administrator; open Orders, Role editor, File storage.
- Place a **Stripe test** order: webhook marks it paid, receipt email enqueued, stock reduced once. Place a UPI test order: it stays unpaid until a staff member confirms by hand.
- Upload an image in the CMS: URL `/api/media/file/…` loads; a payment screenshot opens for staff with payments.read and gives 403 when signed out.

## 6. Backups
- **Neon**: point-in-time restore is the primary safety net; the retention window depends on the plan (⚠ check and record it; DRAFT). Create a named branch before risky releases.
- **Logical dump** before every release and weekly: `pg_dump -Fc "$MIGRATION_DATABASE_URI" -f satsuki-YYYYMMDD.dump` using a client of the **same major version as the server** (the local client here was older/newer than the server and printed a warning: use the matching one). Store it off the host (e.g. a private R2 bucket). DRAFT: not automated.
- **Files**: R2 object versioning/lifecycle is not configured here (DRAFT, owner decision); payment screenshots are evidence: keep them as long as your retention policy says.
- **Secrets**: `ENCRYPTION_KEY` and the Stripe/R2/email credentials must exist outside Render too.

## 7. Restore and rollback
- **App rollback** (code only, no migration in the release): Render → Deploys → redeploy the previous version. Safe at any time.
- **Release with a migration**: migrations are additive, so the previous code keeps running on the new schema; roll back the code first. Do **not** run `migrate:down`.
- **Data problem / bad migration**: restore, never reverse in place. Neon: restore to a point in time into a NEW branch, verify, then repoint `DATABASE_URI` (⚠). Dump: `createdb` a new database, `pg_restore --no-owner -d <new> backup.dump`, run `db-roles.sql`, verify, repoint.
- **Restore drill — TESTED on 2026-12-17 on the rehearsal database**: `pg_dump -Fc` → `pg_restore` into a fresh database → row counts identical (orders 4/4, products 4/4, users 1/1, audit_log 11/11, media 5/5, staff_sessions 12/12, migrations 2/2) and the audit append-only triggers came back. One warning (`transaction_timeout`) came from a client/server version mismatch. Repeat the drill on Neon before launch and record the time it takes.
- After any restore: run the post-deploy checklist, check the scheduler, and review orders created near the restore point against Stripe's dashboard (a payment may have happened after the restore point).

## 8. Operating the money flows (reminders)
- A UPI reference or screenshot never marks an order paid. Staff confirm after checking the bank; the order amount stays the server-calculated one; mismatches go to review.
- Stripe is the only automatic payment confirmation (signature-verified, idempotent webhook).
- Never mark orders paid or edit payment fields through the database; the admin guard refuses non-finance staff and strips payment fields from staff requests.

## 9. Testing procedures that exist
- SQLite: `node --import tsx --test --test-force-exit tests/<file>.test.mts` (full run 431 tests at last check). `npm run test:rbac` is the RBAC subset.
- PostgreSQL: start a disposable server (Docker `postgres:16`), create a database whose name contains `test`, apply the baseline, then `TEST_DATABASE_URI=postgres://user:pass@localhost:PORT/name_test node --import tsx --test --test-force-exit tests/…`. The harness wipes that database. `tests/pg-concurrency.test.mts` only runs there and has a negative control (disable `lockRows` and it fails).
- Storage tests use an in-process S3 emulator; no network.

## 10. Incidents
| Situation | First actions |
|---|---|
| Customers report no emails | Admin banner / Email log: failures vs held. Held = provider not configured (retried 7 days). Fix settings; Super Admin can resend (max 3). Check `/store/cron/expire-orders` runs. |
| Scheduler stalled | Render cron job log; `CRON_SECRET` equal on both services; run the call by hand with curl; the app banner appears after 15 minutes of untouched due emails. |
| Stock looks wrong | Never edit stock rows by hand while orders are open. Check the order's `stockReserved`/status history; expiry and cancel release exactly once (tested under concurrency on Postgres). |
| Paid in Stripe, order not paid | Replay the event from the Stripe dashboard (idempotent) after confirming the webhook secret; otherwise staff confirm manually with the Stripe payment id in the note. |
| Suspected leaked key | Rotate that key (§2). Stripe/R2/email keys: revoke at the provider first. Review audit log (Super Admin) for the period. |
| Locked-out Super Administrator | `npm run rbac:provision-emergency` (needs server access; creates/uses the protected emergency account; audited). |
| Storage outage (R2) | Uploads fail with an error; switch Admin → File storage to "This server's disk" only as a short-term measure (disk is lost on redeploy). |
| Database restore needed | §7. Tell the owner before repointing anything. |

## 11. Known gaps before launch (not hidden)
1. Real Neon / Render / R2 / Stripe-live / real-email behaviour: **not exercised**. R2 only against an S3 emulator.
2. CSRF/origin allow-list for the Payload API/admin is **not configured**. An attempt (`csrf`/`cors` = the site URL) broke four existing tests that call the API without an Origin header and was reverted; it should be added deliberately with a browser test, and with the real domain (owner decision).
3. No external alert if the scheduler stops (only the in-admin banner and Render job failures).
4. Backups are manual; PITR window unverified; no automated restore test.
5. Non-production acceptance (R2–R5 in the master plan), browser checks of the B05/B07 screens, the 2-process (not just 2-connection) concurrency test, the STORE-01 definition, and PAY-01 permission gating are still open.
6. The new migrations (`…storage_settings`) are created but not yet applied to the owner's SQLite database.
