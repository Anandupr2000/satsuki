# R2 storage and scheduler — what to do when the account is ready

## Choosing the storage in the admin panel (Super Administrator)
Admin → Content → **File storage**. Provider: *Automatic* (uses the R2_* environment variables when all set, else this server's disk), *This server's disk*, or *Cloudflare R2 / S3-compatible* (enter endpoint, region `auto`, media bucket, optional private proofs bucket, access key ID, secret). On Save the app writes, reads and deletes a small test file in each bucket; if that fails nothing is saved. Keys are stored encrypted and never shown again (leave blank to keep). The change applies to new uploads at once on that instance and within ~20 seconds on others; files stored earlier stay readable from wherever they are. Every change is audited (`system.storage.change`, no keys). Any signed-in staff member can upload through the normal CMS media screens and automatically uses this setting; so do product images and UPI payment screenshots.
The environment variables below are optional now: they are only the "Automatic" default.

## Cloudflare R2 (about 10 minutes)
1. Create two buckets, e.g. `satsuki-media` and `satsuki-proofs`. Leave BOTH private: no r2.dev URL, no custom public domain. (One bucket also works: set only `R2_BUCKET`; media and proofs are then separated by prefix.)
2. R2 → Manage API tokens → Create token: permission **Object Read & Write**, scoped to those two buckets only. Copy the Access Key ID, Secret, and the S3 endpoint `https://<account-id>.r2.cloudflarestorage.com` (without the bucket name).
3. Set on Render (and in a local `.env` to try it): `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_BUCKET_PROOFS`. With all of the first four set the app uses R2 automatically; with any missing it keeps using local disk.
4. Move the existing files (only if you have any): `npm run files:migrate-r2` (dry run), then `npm run files:migrate-r2 -- --apply`. It never overwrites or deletes anything; keep the local folders until the site is checked.
5. Check: upload an image in the CMS → it appears in the bucket under `media/`; the image URL is `/api/media/file/<name>` on your domain. Submit a UPI screenshot → object appears in the proofs bucket under `payment-proofs/`; opening it in the admin works for staff with payments.read and shows up in the audit log; the same URL while signed out gives 403.
No CORS, bucket policy or public access is needed: the app streams files itself.

## How private proofs stay private
The app is the only reader. `/api/payment-proofs/file/<name>` requires a signed-in staff member with `payments.read`, audits each person's opens, and streams the object; there is no long-lived or public URL.

## Scheduler (Render cron job)
`render.yaml` defines `satsuki-scheduler`, run every minute by `render-cron.Dockerfile`: `POST $APP_URL/store/cron/expire-orders` with `Authorization: Bearer $CRON_SECRET` (same secret as the web service). One call runs: order expiry (releases stock once), email outbox (retries, holds, dead letters), receipt/setup-email safety net, setup-code purge, notification retention. Overlapping or repeated calls are safe (database-level claims; tested on PostgreSQL with 3 simultaneous runs → one email, stock restored once). A non-2xx answer fails the Render job (visible in the dashboard); the app also raises its in-admin "scheduler stalled" banner when due emails sit untouched for 15 minutes. Health probe: `GET /store/health` → `{ok:true}`.
Not built: an external alert channel for a stalled scheduler (Render job-failure notifications can be switched on in the dashboard).
