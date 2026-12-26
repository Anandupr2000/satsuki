# Deploying SATSUKI to Render (Neon PostgreSQL + Cloudflare R2)

A step-by-step checklist for the first production deploy and for later releases. It follows `render.yaml` and
`docs/b04c/` (RUNBOOK, R2-and-scheduler-setup, db-roles.sql, data-copy-rehearsal). Where they disagree with this file, the code wins: tell the
owner and fix the doc.

**Status:** nothing here has been run against the real Neon, Render, R2, live Stripe or real email. The pieces were tested locally (PostgreSQL 16,
an S3 emulator). Treat the first deploy as a rehearsal: use Stripe **test** keys and a throwaway domain first.

## Free plan (no paid Render services)

The blueprint in `render.yaml` uses a paid web plan and a paid Render cron job. To pay nothing on Render, use this variant instead (not tested against real Render or GitHub; treat the first deploy as a rehearsal):

1. **Web service:** use `render.free.yaml` as the reference (`plan: free`, no cron job, no pre-deploy command). Render may still ask for a payment method to use a Blueprint at all; if it does, create the service by hand (New → Web Service) with the same build command, start command, health check path (`/store/health`) and environment variables as sections 4.2 and 4.4. Free instances sleep after idle time, so the first visit after a quiet period is slow.
2. **Migrations (no pre-deploy command on the free plan):** run them yourself, before every release that changes the schema, with the direct owner URL:
   ```bash
   DATABASE_URI="<direct owner url>" npx payload migrate
   ```
   Skip `MIGRATION_DATABASE_URI` on Render; it is only needed for the pre-deploy command.
3. **Scheduler:** `.github/workflows/scheduler.yml` replaces the Render cron job. Add two repository secrets (Settings → Secrets and variables → Actions): `APP_URL` (`https://your-domain`, no trailing slash) and `CRON_SECRET` (exactly the web service's value). It runs every 5 minutes (GitHub's minimum; runs can start a few minutes late). Use **Actions → scheduler → Run workflow** to test it; the log ends with `scheduler ok`. A 401 means the two `CRON_SECRET` values differ; a 503 means the web service has no `CRON_SECRET`. Calling every 5 minutes also keeps the free instance from sleeping, within Render's monthly free hours. Anything that can send the same POST works instead (for example cron-job.org, which allows every minute).
4. Everywhere below that says "cron job", read "the GitHub Actions scheduler".

A free web service is fine for a rehearsal. For a store taking live payments, consider moving the web service to a paid plan while keeping the free scheduler.

## 0. What runs where

| Part | Service | Notes |
|---|---|---|
| Storefront + CMS admin | Render **web service** `satsuki` | health check `GET /store/health` |
| Scheduler | Render **cron job** `satsuki-scheduler`, every minute (blueprint deploys). **Current production (manual Node deploy): a cron-job.org job**, every minute, see 4.6 | `POST $APP_URL/store/cron/expire-orders` |
| Database | **Neon** PostgreSQL | app role `satsuki_app` (pooled URL), owner role for migrations (direct URL) |
| Files | **Cloudflare R2**, two private buckets | the app streams files itself; no public bucket access |
| Payments | Stripe (INR) + manual UPI confirmation | |

The cron job is not optional. One call each minute runs order expiry, the email outbox (retries), the receipt safety net, and
**delivery of errors to the Google Sheet**. Without it, emails are not retried and the sheet stays empty.

## 1. Before you start

- [ ] GitHub repo connected to Render. `autoDeploy` is **off** in `render.yaml`, so every deploy is a manual click.
- [ ] `npx tsc --noEmit`, `npm run build` and `npm run test:all` pass on the commit you are deploying.
- [ ] Every schema change exists as a migration for **both** databases: `src/migrations` (SQLite dev) and `src/migrations-pg` (Postgres, what production runs). 
  heck the newest pair, e.g. `20261218_021642_custom_css_pg.ts`. Production never uses Payload `push` (it is off for Postgres).
- [ ] A domain you control, and a Stripe account (test mode is enough for now).
- [ ] A password manager entry for each secret below. **Losing** `ENCRYPTION_KEY` **makes every saved email, storage and payment secret unreadable.**

Generate the secrets once:

```bash
openssl rand -base64 48   # PAYLOAD_SECRET
openssl rand -base64 48   # ORDER_LINK_SECRET
openssl rand -hex 32      # ENCRYPTION_KEY (exactly 64 hex characters)
openssl rand -hex 32      # CRON_SECRET
```

## 2. Neon (database)

1. Create a project. Pick a region close to Render's (the blueprint uses `singapore`). Create the database.
2. Copy two connection strings from the Neon dashboard:
   - **Direct** (non-pooled) URL for the owner role: used only for migrations. This is `MIGRATION_DATABASE_URI`.
   - **Pooled** URL, used by the running app. This is `DATABASE_URI`, but with the `satsuki_app` role (next steps), not the owner.
     Both need `?sslmode=require`.

   **How to get the direct owner URL:** Neon dashboard → project → branch → **Connect** → choose the owner role (created with the project, e.g. `neondb_owner`, not `satsuki_app`) and your database → turn **Connection pooling off**. If the host still contains `-pooler`, the toggle is still on. The direct host looks like `ep-xxx.region.aws.neon.tech`; the pooled one like `ep-xxx-pooler.region.aws.neon.tech`. To keep the password out of shell history, export it once and use `"$OWNER_URL"` wherever this file says `<direct owner url>`:
   ```bash
   export OWNER_URL='postgres://neondb_owner:<password>@ep-xxx.region.aws.neon.tech/<db>?sslmode=require'
   ```

   **Why it matters:**
   - *Direct, not pooled.* The pooler (PgBouncer) works per transaction, so a session can move between Postgres connections. Migrations (advisory locks, session settings), `pg_dump`/`pg_restore` and the SQLite copy script (one long all-or-nothing transaction) need one connection for the whole session. On the pooled URL they can fail partway, leaving a half-applied migration.
   - *Owner, not `satsuki_app`.* Creating tables, triggers and grants needs ownership rights. The app role deliberately lacks them, so a bug or compromise in the app cannot drop tables or remove the append-only triggers on `audit_log`. Owner + direct URL for anything that changes the schema or bulk-loads data; `satsuki_app` + pooled URL for the running app. Using them the other way round gives permission errors (see section 10).
3. Apply the schema as the owner (from your machine, or Render's shell):
   ```bash
     DATABASE_URI="<direct owner url>" npx payload migrate
   ```
4. Create the least-privilege app role. Edit `docs/b04c/db-roles.sql` locally to set a real password (do **not** commit it), then run it as the owner:
   ```bash
     psql "<direct owner url>" -f docs/b04c/db-roles.sql
   ```

     This is **required**, not optional hardening: it also installs the append-only triggers on `audit_log` and `role_config_versions`. The app's boot
     check only verifies they exist, because the `satsuki_app` role cannot create them.
5. Build the app's URL from the new role: `postgres://satsuki_app:<password>@<pooled-host>/<db>?sslmode=require`.

> Order matters on a first deploy: migrate (step 3) and roles (step 4) **before** the first web start. If the web service boots against an empty
> database, or as `satsuki_app` before the grants exist, it will fail to start.

## 3. Cloudflare R2 (files)

1. Create two buckets, e.g. `satsuki-media` and `satsuki-proofs`. Keep **both private**: no `r2.dev` URL, no public custom domain, no CORS needed.

   (One bucket also works; set only `R2_BUCKET` and media and proofs are separated by prefix.)
2. R2 → Manage API tokens → Create Account API token with **Object Read & Write**, limited to those two buckets.
3. Note the Access Key ID, the Secret, and the S3 endpoint `https://<account-id>.r2.cloudflarestorage.com` (no bucket name on the end).
4. If you have existing local files (`media/`, `payment-proofs/`): `npm run files:migrate-r2` is a dry run; add `-- --apply` to copy. It never deletes

   or overwrites. Keep the local folders until the site is verified.

Render's disk is wiped on every deploy, so production must not run on local disk. After the first deploy, confirm in **Admin → Content → File storage**
that the provider is R2 (or "Automatic" with all four `R2_*` variables set). Saving that screen writes and deletes a test object in each bucket, so it
is also your connectivity check.

## 4. Render

### 4.1 Create the services

Render dashboard → **New → Blueprint** → select the repo. It reads `render.yaml` and creates the web service and the cron job. Fill in the secrets
it asks for (they are `sync: false`, so they are never stored in git).

### 4.2 Environment variables: web service `satsuki`

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (already in the blueprint) |
| `NODE_VERSION` | `22` (already in `render.yaml`; the repo needs Node ≥ 20.9; pin it so Render does not drift) |
| `NEXT_PUBLIC_SITE_URL` | final `https://your-domain`, no trailing slash. Set it **before** go-live; email links, same-origin checks and cookies use it |
| `DATABASE_URI` | Neon **pooled** URL, role `satsuki_app` |
| `MIGRATION_DATABASE_URI` | Neon **direct** URL, owner role |
| `DB_POOL_MAX` | `5` |
| `PAYLOAD_SECRET`, `ORDER_LINK_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` | generated in section 1 |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | test keys first |
| `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BUCKET_PROOFS` | from section 3 |
| `TRUST_PROXY` | `true` (already in `render.yaml`). Render sits behind a proxy, and without it every visitor looks like the same IP, so IP rate limits (login, password reset, client-error reports) apply to everyone at once |

Optional: `ALERT_EMAILS` (comma separated; who gets the emergency email when the database is down, see section 6), plus `ALERT_FROM_EMAIL` with `RESEND_API_KEY`, or `EMAIL_USER` with `EMAIL_APP_PASSWORD` (the emergency email sender; it cannot read Email settings from a database that is down), `EMERGENCY_DIR` (local emergency files, default `.emergency` in the app folder), `EMERGENCY_SNAPSHOT_MAX_DAYS` (default `7`, see section 6), `DB_HEALTH_SLOW_MS` (default `1500`) and `DB_HEALTH_TIMEOUT_MS` (default `8000`) tune the database health probe described in section 6. `APP_ENV` (a label stored on error rows, defaults to `NODE_ENV`), and `EMAIL_USER` / `EMAIL_APP_PASSWORD` / `RESEND_API_KEY` as fallbacks. Email
is normally configured in Admin → Email settings.

Do **not** set `DB_PUSH` (it only affects SQLite). Do **not** set `RBAC_DEV_RELAXED_PASSWORDS`; it relaxes the staff password policy and is for development only.

### 4.3 Environment variables: cron job `satsuki-scheduler`

| Variable | Value |
|---|---|
| `APP_URL` | same as `NEXT_PUBLIC_SITE_URL` |
| `CRON_SECRET` | **exactly** the web service's value |

### 4.4 Build and release commands (already in the blueprint)

- Build: `npm ci && npm run build`
- Pre-deploy: `DATABASE_URI="$MIGRATION_DATABASE_URI" npx payload migrate`. Runs migrations as the owner before the new version starts. If it fails, the deploy stops and the old version keeps serving.
- Start: `npm run start`

### 4.5 First deploy

1. Click **Manual Deploy** on the web service.
2. Watch the pre-deploy log (migrations) and then the start log. Look for a Payload init error: that means a wrong URL, missing grants, or missing triggers.
3. `GET https://<service>.onrender.com/store/health` returns `{"ok":true}`.
4. Cron job → **Trigger run**. The log should end with `scheduler ok`. If it says 401, the two `CRON_SECRET` values differ. If 503, the web service has no `CRON_SECRET`.

### 4.6 Manual deploy (no blueprint): the scheduler and keeping the site awake

If the web service was created by hand (New → Web Service) instead of from `render.yaml`, nothing creates the scheduler for you. Without it, unpaid orders never expire, back-in-stock drafts are never created or sent, failed emails are not retried and error reports are not delivered (see section 0). Set it up yourself. **Current production uses the cron-job.org option below** (job calling `POST https://satsuki-304l.onrender.com/store/cron/expire-orders` every minute with the `Authorization: Bearer` header); if it ever stops, check that job's history and the `CRON_SECRET` on the web service first.

1. **Secret.** Generate one (`openssl rand -hex 32`) and add it to the web service as `CRON_SECRET`. Render redeploys.
2. **Check the endpoint** once the service is back up:
   ```bash
   curl -i -X POST https://YOUR-DOMAIN/store/cron/expire-orders -H "Authorization: Bearer YOUR_SECRET"
   ```
   `200` = working (the JSON includes `"db": {"ok": true, ...}`). `401` = the secret differs. `503` = the web service has no `CRON_SECRET`.
3. **Call it every minute** with one of:
   - **Render Cron Job (paid).** New → Cron Job, same repo, runtime Docker, Dockerfile `./render-cron.Dockerfile`, schedule `* * * * *`. Environment: `APP_URL` = `https://YOUR-DOMAIN` (no trailing slash) and `CRON_SECRET` = the web service's value. **Trigger run**; the log ends with `scheduler ok`. Switch on Render's cron-failure notifications.
   - **cron-job.org (free).** New cronjob: URL `https://YOUR-DOMAIN/store/cron/expire-orders`, every 1 minute, method `POST`, header `Authorization: Bearer YOUR_SECRET`, timeout 55 s, failure notifications on. Use **Test run** (expect 200).
   - The GitHub Actions scheduler only runs every 5 minutes and can start late, so prefer one of the above on a live shop.
4. **Health check.** Set the service's **Health Check Path** to `/store/health` (Settings), and, if you also use an uptime monitor (for example UptimeRobot), point it at `/store/health` too. That endpoint runs a real database query, so it is a database liveness check as well as a web one.

The storefront also caches some CMS reads in memory (see [docs/seo-and-performance.md](docs/seo-and-performance.md)); each deploy or restart starts with an empty cache, and the first visits after it are a little slower. The migration `20261221_074156_twitter_handle` (SEO handle field) ships in both migration folders and must run on deploy like any other.

Why this matters for sleeping: Neon (free plan) suspends the database after about 5 minutes with no queries, and the first query after that is slow. A scheduler that calls the app every minute keeps the database awake as a side effect. An uptime monitor on a 5-minute interval alone sits right on that limit, so some pings land after the database has suspended. If you rely on a monitor only, add a second monitor offset by 2-3 minutes.

The back-in-stock feature adds three migrations, in both folders: `restock_requests`, `restock_form_text` and `restock_email_template` (dated 2026-12-26). They must run before the new version serves traffic. The scheduler endpoint above also does the restock pass, so no extra job is needed.

### 4.7 Parking the site while it is not in use (current state, 25 December 2026)

The client is not using the site yet, so the **cron-job.org scheduler and the UptimeRobot monitor are both switched off** until the client confirms.

While parked:
- On Render's free plan the service sleeps after about 15 minutes without visitors, and Neon suspends too. Anyone opening the link (a crawler or a PageSpeed run included) wakes it, with a slow first load.
- It is **not** offline. To stop it answering at all, or to stop charges on a paid plan, use **Suspend** in the service's Render settings.
- Nothing runs in the background: unpaid orders do not expire, back-in-stock drafts are not created or sent, failed emails are not retried and error reports are not delivered. Do not take orders in this state.

To bring it back:
1. Resume the service, if it was suspended.
2. Turn the cron-job.org job on and use **Test run** (expect 200).
3. Turn the UptimeRobot monitor on (`/store/health`).
4. After a few minutes, run PageSpeed, so a cold start does not skew the score.

## 5. First-time setup in the app

1. Open `/admin`. The first-user screen creates the first **Super Administrator**. This is the only way to create one, so do it yourself, immediately after the first deploy.
2. Optionally create the protected emergency account (it is emailed an invitation link, so email must work first):
   ```bash
     EMERGENCY_SA_EMAIL=emergency@example.org INVITED_BY_EMAIL=you@example.org npm run rbac:provision-emergency -- --apply
   ```
3. **Admin → Email settings**: choose the provider and send a test. Until this is done, emails are *held* and retried for 7 days.
4. **Admin → Content → File storage**: confirm R2 and save (runs the bucket test).
5. **Admin → Payments**: enter Stripe credentials (stored encrypted with `ENCRYPTION_KEY`).
6. **Admin → Observability**: see section 6.
7. Invite the rest of the staff from the Users page.

### Stripe

Create a webhook endpoint `https://<domain>/store/webhook`, copy its signing secret into `STRIPE_WEBHOOK_SECRET`, and redeploy. Use test mode until the owner
approves going live. Live keys are a separate, deliberate change.

### Moving existing data into Neon

Decide first whether you need to. Your development database probably holds **test data** (for example the `test.*@satsuki.test` staff accounts and test orders). If
nothing in it is real, skip this section: start Neon empty (section 2), create the first Super Administrator (above) and enter products in the CMS.

If the data is real, there are two possible sources. Neon must be **migrated first and still empty of business data** (section 2, step 3 done, no app traffic yet). Run
every step below against a **copy**, rehearse on a throwaway Neon branch or database first, and keep the source untouched as your rollback.

**Before either route**

- Use the **same** `ENCRYPTION_KEY` as the source, or plan to re-enter the secrets. Email, storage, payment and observability secrets stored in the database are encrypted with it. A different key
leaves them unreadable. Recommended: use a new production key and re-enter those secrets in the admin screens after the copy.
-
- Stop the source app (or at least stop writes) while you take the copy.
- Files are separate from the database: run `npm run files:migrate-r2` (section 3) for `media/` and `payment-proofs/`.
- Staff sessions need not be copied. Everyone simply signs in again.

#### A. From SQLite (`satsuki.db`) to Neon

```bash
# 1. consistent copy of the live file (never point the script at the live file)
sqlite3 satsuki.db ".backup 'satsuki-copy.db'"

# 2. Neon is migrated (section 2, step 3) but has no business data. Dry-run on a throwaway Neon branch first.
node --import tsx src/scripts/sqlite-to-postgres.ts satsuki-copy.db "<direct owner url>" --report copy-report.json
```

The script opens the copy read-only, refuses a target that already holds business data (exit 3), runs in **one transaction** (all or nothing), converts booleans, dates and JSON, fixes id
sequences and compares row counts per table. It never prints row contents. Read `copy-report.json`: every populated table must have equal source and target counts, and any column
listed as "dropped" must be understood.

**Target already has data, or the schema moved on since the last copy? Add `--sync`** (`npm run db:copy-from-sqlite -- satsuki-copy.db "<direct owner url>" --sync --report copy-report.json`):

1. It runs `payload migrate` on the target first.
2. It adds any column the source has and the target lacks (nullable, never drops or alters; booleans arrive as integers).
3. It upserts rows by `id`: new rows are inserted, rows with the same `id` are overwritten, target-only rows are kept.
4. Tables guarded by a trigger (`audit_log` is append-only) are updated too. The trigger is switched off for that table inside the transaction and back on before COMMIT, so this needs the **direct owner** URL.

Source-only tables are only reported; add a `_pg` migration for them. Without `--sync` nothing changes: empty target required. Then:

```bash
# 3. grants and append-only triggers (section 2, step 4), if not already done
psql "<direct owner url>" -f docs/b04c/db-roles.sql
# 4. confirm all migrations are recorded
DATABASE_URI="<direct owner url>" npx payload migrate:status
```

The script skips Payload's own migration record, so Neon keeps the one written by `payload migrate`. Full background and the rehearsal result: `docs/b04c/data-copy-rehearsal.md`.

#### B. From a local PostgreSQL instance to Neon

The script above is SQLite-only. For Postgres use a dump and restore (best for an **empty** Neon database). To **merge into a Neon database that already has data**, use the Postgres-to-Postgres copy instead:

```bash
npm run db:copy-from-postgres -- "<source direct url>" "<target direct owner url>" --sync --report copy-report.json
```

`--sync` behaves as in A (migrate the target, add missing columns, upsert by `id`, trigger-guarded tables updated). The source is read in one read-only snapshot; the target changes in one transaction. Without `--sync` the target must be empty. Rehearse on a Neon branch first.

Dump and restore: The local database must have been built with the `migrations-pg` chain (not Payload push), so its schema matches Neon's.

```bash
# 1. dump with a client of the SAME MAJOR VERSION as the Neon server (check the Neon dashboard)
pg_dump -Fc --no-owner --no-acl "<local url>" -f satsuki-local.dump

# 2. restore into an EMPTY Neon database (create a new empty database/branch; do not run `payload migrate` on it first)
pg_restore --no-owner --no-acl --exit-on-error -d "<direct owner url>" satsuki-local.dump

# 3. grants and append-only triggers (the dump's own copies are replaced; the script is safe to re-run)
psql "<direct owner url>" -f docs/b04c/db-roles.sql

# 4. the restored migration record must match the code
DATABASE_URI="<direct owner url>" npx payload migrate:status
DATABASE_URI="<direct owner url>" npx payload migrate        # applies anything newer than the local database had
```

Use the **direct** (non-pooled) URL for both restore and migrations. The restore brings the schema, data and the `payload_migrations` table in together, so step 4 only adds migrations that are newer than your local database.

**Check either way (do not skip):** compare row counts for the main tables on source and Neon (orders, products, users, customers, media), then load the app against Neon as `satsuki_app` and open Orders,
Users and the Audit log. For stock or order data, also compare a few orders against Stripe. **Rollback:** nothing was changed at the source, so point everything back at it and drop the Neon database or branch.

## 6. Error logging and the Google Sheet

On Postgres, errors are written to the **Errors** collection immediately (SQLite only buffers them until the cron runs). The sheet copy is sent by the
scheduler, so the cron job must be healthy.

1. Create a Google Cloud service account and download its JSON key. Enable the Google Sheets API for that project.
2. Create a Google Sheet and **share it with the service account's email as Editor**.
3. **Admin → Observability settings**: enable it, paste the sheet URL and the service-account JSON (stored encrypted, write-only).
4. Verify: fire a test error (see below), wait about 3 minutes, and check that the Errors row shows `sheetState: sent` and a row appears in the sheet.

```bash
curl -i -X POST https://<domain>/store/client-error \
  -H 'Content-Type: application/json' -H 'Origin: https://<domain>' \
  -d '{"where":"deploy-check","path":"/deploy","message":"deploy verification 1"}'
```

(It always answers 204, even when ignored, so look at the Errors collection, not the response.)

### Database health monitoring

Each scheduler run (every minute) first probes the database with a cheap query (`src/lib/dbHealth.ts`). It does this even when nobody visits the site, and it also keeps a Neon compute from idling into suspension.

- A failed probe is retried once after 2 seconds (a suspended Neon compute wakes within a few seconds). If it still fails, a **critical** error `module: dbHealth, operation: ping` is stored in Errors and sent to the sheet.
- A probe slower than `DB_HEALTH_SLOW_MS` is stored as a **warning** (`operation: slow-query`). A cold start after a suspend shows up here.
- Repeated identical problems share one Errors row with a growing counter, so a long outage is not one row per minute.
- The scheduler's JSON response includes `"db": {"ok": true, "ms": 42, "slow": false}`, visible in the cron job's log.
- If the database is down, `/store/health` also returns 503 and Render's health check fails.

### When the database is down: local emergency files

The general pattern, steps and drill are in `docs/emergency-workflow.md`; this section is the SATSUKI operating summary.

Nothing can be written to a database that is down, so the app keeps a few small files on its own disk (`EMERGENCY_DIR`, default `.emergency/`, git-ignored, owner-only permissions). They hold no passwords, hashes, tokens or card data.

| Function | What happens during an outage |
|---|---|
| Outage log | Each failed probe is appended to `outage.jsonl`. When the database answers again, the log becomes **one critical error** ("database outage: N failed health probes between X and Y"), which is stored, sent to the sheet, and raises the normal Super Admin in-app notice and email. The log is then deleted. |
| Emergency email | From the second failed probe in a row (about 2 minutes), one email per outage goes to `ALERT_EMAILS` plus the Super Admin emails the scheduler last copied to disk. It uses only environment credentials: `RESEND_API_KEY` + `ALERT_FROM_EMAIL`, or `EMAIL_USER` + `EMAIL_APP_PASSWORD`. **Set these on the web service**, or no email goes out. |
| Read-only storefront | Home, shop, collections, product pages and site settings are remembered after each successful read (at most once a minute per page) and served from disk if the database fails. Checkout, accounts and the admin still need the database. |
| Snapshot age and clean-up | A snapshot older than 7 days is never served. About every 4 hours the scheduler deletes snapshots older than that and the snapshots of products that are no longer published. Before deleting, the **newest** of the snapshots being deleted is uploaded to the cloud bucket (R2) as `emergency/latest-deleted-snapshot-YYYY-MM.json`, if File storage uses R2: one small object per month, replaced within the month. Every 2 months, monthly objects **older than 6 months** are merged into `emergency/snapshots-consolidated.json` (newest 12 entries kept; the time of the last merge is read from that file, so restarts do not reset the 2-month interval), and only after that file is saved are the merged monthly objects deleted. The bucket therefore holds about 7 monthly objects plus one consolidated file. With local-disk storage nothing is uploaded. A failed upload or consolidation is reported in Errors (`module: emergency`) and never stops the local deletion. **Status in the admin:** Admin → Error reporting (Google Sheets) → *Emergency files* shows, read-only, the last clean-up, how many snapshots it deleted, the last cloud upload, the last merge check and any problem (Super Administrator only; stored in the database, so every instance shares it). The time of the last merge check is also kept as a small marker object, `emergency/last-consolidation-check.json`, in the bucket: it is what the 2-month interval falls back to while the database is down, and the newer of the two times wins. Both survive restarts. This needs migration `emergency_status` (SQLite) / `emergency_status_pg` (Postgres), which the pre-deploy step applies; rehearse it as in section 8. |
| Emergency admin login | **Not provided**, on purpose. Every admin screen reads the database, so a local login would open nothing, and it would mean keeping password hashes outside Neon. Use the emergency Super Administrator account (section 5) once the database is back. |

Limits to know:
- Render's disk is wiped on every deploy and restart. Pages are only covered after they have been visited once since the last deploy, and recipients after the first scheduler run.
- If the app is restarted while the database is down, it cannot start its database client, so pages that were never snapshotted fail. The scheduler still records the outage and sends the emergency email once a process is running.
- Images are served from R2 through the app. If that route reads the database for file details, images may fail during an outage even though pages load.
- Prices and stock on a snapshot page can be out of date. Orders cannot be placed, so nothing is oversold.

## 7. Go-live checklist

- [ ] `/store/health` is OK; the cron job's last runs are green.
- [ ] Sign in as Super Administrator; open Orders, Role editor, File storage, Errors, Audit log. All load.
- [ ] Upload an image in the CMS: it appears in the R2 media bucket and its URL `/api/media/file/<name>` loads on your domain.
- [ ] **Stripe test order**: the webhook marks it paid, the receipt email is queued and sent, stock drops once.
- [ ] **UPI test order**: stays unpaid until staff confirm by hand. The uploaded screenshot appears in the proofs bucket, opens for staff with `payments.read`, and returns 403 when signed out.
- [ ] Password reset email for a staff user arrives. If not, check Errors for `module: staffService`, `operation: requestPasswordReset`.
- [ ] A test error reaches the Errors collection and the sheet.
- [ ] DNS points at Render, TLS is issued, and `NEXT_PUBLIC_SITE_URL` is the final URL.
- [ ] Render cron-failure notifications are switched on (the only external alert if the scheduler stops).
- [ ] A backup was taken and the restore steps were read (section 9).

## 8. Deploying a later change

1. On a branch: `npx tsc --noEmit`, `npm run build`, `npm run test:all`. For anything touching orders or stock also run the Postgres suite with `TEST_DATABASE_URI=postgres://…/<name containing "test">` (that database is wiped).
2. If there is a migration: it must exist in **both** migration folders, be additive where possible, and be reviewed. Commands are in "Migration commands" below.
3. Take a backup first (section 9).
4. Manual Deploy. Pre-deploy migrates, then the new version starts.
5. Run the go-live checklist items that apply.

### Migration commands

Run from the repo root. The adapter is chosen from `DATABASE_URI`: unset or `file:` uses SQLite and `src/migrations`; a `postgres://` URL uses `src/migrations-pg`.

| What | Command |
|---|---|
| Create a **SQLite** migration after changing a collection or field | `npx payload migrate:create <name>` (with `DATABASE_URI` unset) |
| Create the matching **Postgres** migration | `DATABASE_URI="postgres://…local-or-disposable…" npx payload migrate:create <name>_pg`, then check the file landed in `src/migrations-pg` and is registered in `src/migrations-pg/index.ts` |
| See what has and has not been applied | `DATABASE_URI="<url>" npx payload migrate:status` |
| Apply pending migrations (Neon: **direct owner** URL) | `DATABASE_URI="<direct owner url>" npx payload migrate` |
| What Render runs before each deploy | `DATABASE_URI="$MIGRATION_DATABASE_URI" npx payload migrate` (already the `preDeployCommand`) |

**Test the Postgres chain on a disposable database before touching Neon** (do this at least once before the first deploy, and whenever you add a `_pg` migration):

```bash
docker run -d --name satsuki-pg-test -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:16
DATABASE_URI="postgres://postgres:test@localhost:5433/postgres" npx payload migrate
DATABASE_URI="postgres://postgres:test@localhost:5433/postgres" npx payload migrate:status   # every migration listed as applied
docker rm -f satsuki-pg-test
```

If any step errors, fix the `_pg` migration, not Neon. Match the Postgres major version to the one Neon runs.

**Rules:** keep migrations additive where possible; every change needs a SQLite file **and** a `_pg` file; review the generated SQL before committing.
Do **not** run `migrate:down`, `migrate:reset` or `migrate:fresh` against Neon or any database with real data. They undo or wipe the schema.
After a bad migration, restore from backup (section 9) instead.

### Releasing with real data (no data loss)

Once production holds real orders and customers, every release that touches the schema follows this routine. The aim: a mistake can always be undone from a restore point, and old code keeps working on the new schema.

**1. Write migrations that cannot destroy data**

- Prefer **additive** changes: new tables and new columns. Make a new column nullable or give it a default so existing rows stay valid.
- **Never rename or drop in one step.** A rename reads as "drop + add" to the generator and deletes the data. Use three releases instead:
  1. *Expand:* add the new column; the code writes to both old and new; copy old data across with a one-off script.
  2. *Switch:* once the data is verified, the code reads only the new column.
  3. *Contract:* weeks later, drop the old column.
- Read the generated SQL before committing. Stop and rethink on any `DROP`, `TRUNCATE`, `DELETE`, or `ALTER ... TYPE`. Changing a column type rewrites the whole table; add a new column and backfill instead.
- Large tables: run backfills as a **separate batched script**, not inside a migration (a long update can lock the table or time out the pre-deploy step). `CREATE INDEX` blocks writes on a big table; `CREATE INDEX CONCURRENTLY` avoids that but cannot run inside a transaction, so handle it on its own.
- `audit_log` and `role_config_versions` are append-only by trigger. A migration that updates or deletes rows there fails, which is intended. Never work around it.

**2. Rehearse on a copy of the real data.** A Neon branch is a copy-on-write copy of production, created in seconds whatever the size.

- Neon dashboard → Branches → **Create branch** from the production branch, named for the release (e.g. `rehearse-2026-12-20`). Copy its **direct** connection string. (The `neonctl` CLI can do the same; check `neonctl branches --help` for the exact flags in your version.)
- Run the new migrations against the branch and note how long they take:
  ```bash
  DATABASE_URI="<branch direct owner url>" npx payload migrate:status
  time DATABASE_URI="<branch direct owner url>" npx payload migrate
  ```
- Compare row counts before and after for the main tables (orders, products, users, customers, media). They must not drop:
  ```bash
  psql "<branch direct owner url>" -c "select 'orders' t, count(*) from orders union all select 'products', count(*) from products union all select 'users', count(*) from users union all select 'customers', count(*) from customers union all select 'media', count(*) from media"
  ```
- Optionally point a local app at the branch (`DATABASE_URI` as the `satsuki_app` role) and open Orders, Users and the Audit log. Delete the branch afterwards.

**3. Take a restore point right before the deploy**

- Neon: create a named branch from production (e.g. `before-2026-12-20`). It is your instant point-in-time copy.
- Also a logical dump, using a client of the same major version as the Neon server (section 9), stored off the host:
  ```bash
  pg_dump -Fc "$MIGRATION_DATABASE_URI" -f satsuki-$(date +%Y%m%d-%H%M).dump
  ```
- Note the counts of orders and the newest order number so you can compare after the deploy.

**4. Deploy**

- Manual Deploy. The pre-deploy step runs the migrations as the owner; if it fails, **the old version keeps serving** and nothing half-applied goes live. Read the log before doing anything else.
- Do not retry a failed migration blindly: find out whether it partly ran (`migrate:status`) and fix the migration file first.

**5. Verify, then keep the restore point**

- Run the checklist in section 7 and compare the counts from step 3. Compare any orders created during the deploy against the Stripe dashboard.
- Keep the restore branch and dump for several days before deleting them.

**If something is wrong after the deploy**

- *Code problem, no data problem:* redeploy the previous version (it still works on the additive schema).
- *Data problem:* do **not** edit rows by hand or run `migrate:down`. Restore into a **new** Neon branch from the restore point, verify it, then repoint `DATABASE_URI` (tell the owner first). Orders placed after the restore point exist only in Stripe and the live database, so reconcile them before switching.
- Files in R2 are never touched by migrations; do not delete bucket objects as part of a rollback.

#### Functional check list (on the migrated copy)

Do this on the Neon branch **after** the new migrations ran on it (step 2 above), with a local or staging app pointed at the branch. Tick every line, and add a line whenever a release changes a feature.

**Safety first:** a copy of production holds real customer addresses. Before starting the app against it, switch email to a test provider or a sink inbox in Admin → Email settings, and use Stripe **test** keys. Otherwise rehearsal clicks can email real customers or touch live payments.

- [ ] The app starts with no schema, trigger or audit errors in the log.
- [ ] Sign in as a Super Administrator and as one other staff role; the role editor and Users list load.
- [ ] Open the Orders list and several old orders (paid, unpaid, cancelled, with files): fields, totals, status history and attached proofs look right.
- [ ] Products and collections list and open; images load from R2.
- [ ] Customers: open an account page; the order history is complete.
- [ ] Place a Stripe **test** order end to end: stock reserved once, webhook marks it paid, receipt email lands in the test inbox.
- [ ] Place a UPI test order: stays unpaid until staff confirm; the screenshot opens for staff with `payments.read`.
- [ ] Staff password reset and invitation emails are produced (check Errors for `module: staffService` if not).
- [ ] The Audit log and Errors pages load; the **Send test error** button stores a row.
- [ ] Run the scheduler call once by hand and confirm it succeeds:
  ```bash
  curl -X POST http://localhost:3000/store/cron/expire-orders -H "Authorization: Bearer $CRON_SECRET"
  ```
- [ ] Anything the release changed: exercise it with old data (rows created before the change), not only new data.
- [ ] Row counts still match the production counts you noted before migrating.

#### A smaller copy for local testing (only when a full copy is not appropriate)

Use this when you want to test on your own machine and production holds personal customer data you don't want there, or the full copy is too big to handle. The branch rehearsal above remains the only test of how the migration behaves at real size, so keep doing that as well.

1. **Take a consistent sample, not random rows.** Orders point to customers, products, media and payment records. Pick a set of orders (for example the last 200, plus any odd ones you care about) and include everything they reference. A random sample leaves dangling references, and then a real bug cannot be told from a sampling artifact.
2. **Mask personal data** in the copy: customer and staff emails, names, phone numbers and addresses on orders. For example, set emails to `user<id>@example.test`. Check the columns of every table you copy; do not assume the list above is complete. Never copy encrypted secrets that point at live services (payment, email, storage), or re-enter test values after loading.
3. **Load it into the old schema, then migrate.** Restore the sample into a database at production's *current* schema, and run the new migrations on it. Loading it straight into a database that already has the latest schema skips the migration and hides the very bug (data loss in a migration) you are testing for.
4. **Then run the functional check list above.**
5. Delete the copy when finished and keep it off shared machines and out of git.

## 9. Backups, rollback, restore

- **Neon**: point-in-time restore is the main safety net. Check and record the retention window for your plan. Create a named branch before risky releases.
- **Logical dump** before every release and weekly, using a client of the **same major version** as the server:
  ```bash
  pg_dump -Fc "$MIGRATION_DATABASE_URI" -f satsuki-$(date +%Y%m%d).dump
  ```

  Store it off the host. This is manual; nothing automates it.
- **Files**: R2 versioning is not configured. Payment screenshots are evidence: keep them per your retention policy.
- **Secrets**: keep `ENCRYPTION_KEY` and the Stripe, R2 and email credentials outside Render as well.
- **Code rollback** (no migration in the release): Render → Deploys → redeploy the previous version.
- **Release with a migration**: migrations are additive, so the previous code keeps working on the new schema. Roll back the code. Do **not** run a down migration on real data.
- **Data problem**: restore, don't reverse in place. Restore to a new Neon branch (or `pg_restore --no-owner` into a new database), rerun `db-roles.sql`, verify, then repoint `DATABASE_URI`. After any restore, check orders created near the restore point against Stripe's dashboard.

## 10. When something goes wrong

| Symptom | Check |
|---|---|
| Deploy fails in pre-deploy | `MIGRATION_DATABASE_URI` is the direct owner URL; the migration exists in `src/migrations-pg`. |
| App won't start, "audit"/trigger error | `db-roles.sql` was not run, or ran before the migration. |
| Migration or copy script fails midway, or `pg_dump` errors | The URL is the pooled one (host contains `-pooler`). Use the direct owner URL (section 2). |
| App can't write to the DB | `DATABASE_URI` still uses the owner, or the grants are missing. Re-run `db-roles.sql`. |
| Cron says 401 / 503 | `CRON_SECRET` mismatch / missing on the web service. |
| No emails | Admin → Email settings; Email log; held = provider not configured. Confirm the cron runs. |
| No rows in the sheet | Observability enabled; sheet shared with the service account; cron healthy; check the row's `sheetState` and `sheetLastError`. |
| Uploads fail | File storage provider and R2 keys; bucket names; token scope. |
| Everyone gets rate-limited together | `TRUST_PROXY=true` is missing. |
| Locked out of admin | `npm run rbac:provision-emergency` (needs server access). |

## 11. Known gaps (decide before launch)

1. Real Neon, Render, R2, live Stripe and real email behaviour has not been exercised. R2 was only tested against an emulator.
2. The CSRF/origin allow-list for the Payload API and admin is **not configured**. It broke existing tests when tried and was reverted; add it deliberately, with the real domain and a browser test.
3. There is no external alert if the scheduler stops, only the in-admin banner and Render job-failure notifications.
4. Backups are manual and the restore window is unverified.
