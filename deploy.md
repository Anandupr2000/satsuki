# Deploying SATSUKI to Render (Neon PostgreSQL + Cloudflare R2)

A step-by-step checklist for the first production deploy and for later releases. It follows `render.yaml` and
`docs/b04c/` (RUNBOOK, R2-and-scheduler-setup, db-roles.sql, data-copy-rehearsal). Where they disagree with this file, the code wins: tell the
owner and fix the doc.

**Status:** nothing here has been run against the real Neon, Render, R2, live Stripe or real email. The pieces were tested locally (PostgreSQL 16,
an S3 emulator). Treat the first deploy as a rehearsal: use Stripe **test** keys and a throwaway domain first.

## 0. What runs where

| Part | Service | Notes |
|---|---|---|
| Storefront + CMS admin | Render **web service** `satsuki` | health check `GET /store/health` |
| Scheduler | Render **cron job** `satsuki-scheduler`, every minute | `POST $APP_URL/store/cron/expire-orders` |
| Database | **Neon** PostgreSQL | app role `satsuki_app` (pooled URL), owner role for migrations (direct URL) |
| Files | **Cloudflare R2**, two private buckets | the app streams files itself; no public bucket access |
| Payments | Stripe (INR) + manual UPI confirmation | |

The cron job is not optional. One call each minute runs order expiry, the email outbox (retries), the receipt safety net, and
**delivery of errors to the Google Sheet**. Without it, emails are not retried and the sheet stays empty.

## 1. Before you start

- [ ] GitHub repo connected to Render. `autoDeploy` is **off** in `render.yaml`, so every deploy is a manual click.
- [ ] `npx tsc --noEmit`, `npm run build` and `npm run test:all` pass on the commit you are deploying.
- [ ] Every schema change exists as a migration for **both** databases: `src/migrations` (SQLite dev) and `src/migrations-pg` (Postgres, what production
      runs). Check the newest pair, e.g. `20261218_021642_custom_css_pg.ts`. Production never uses Payload `push` (it is off for Postgres).
- [ ] A domain you control, and a Stripe account (test mode is enough for now).
- [ ] A password manager entry for each secret below. **Losing `ENCRYPTION_KEY` makes every saved email, storage and payment secret unreadable.**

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
2. R2 → Manage API tokens → create a token with **Object Read & Write**, limited to those two buckets.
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

Optional: `APP_ENV` (a label stored on error rows, defaults to `NODE_ENV`), and `EMAIL_USER` / `EMAIL_APP_PASSWORD` / `RESEND_API_KEY` as fallbacks. Email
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

### Existing data
Only if you need to bring over the old SQLite data, follow `docs/b04c/data-copy-rehearsal.md`. The copy script refuses a non-empty target and runs in one transaction. **Rehearse on a copy first.** Staff would simply sign in again; sessions need not be copied.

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
2. If there is a migration: it must exist in **both** migration folders, be additive where possible, and be reviewed.
3. Take a backup first (section 9).
4. Manual Deploy. Pre-deploy migrates, then the new version starts.
5. Run the go-live checklist items that apply.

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
