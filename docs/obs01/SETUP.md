# OBS-01 setup: error reporting to Google Sheets

Errors are ALWAYS stored in the database (Admin → Administration → Errors, Super Administrator only). The Google Sheet is an optional copy for easy viewing and is never read back by the app.

## One-time Google setup (about 10 minutes, owner action)
1. In Google Cloud (any project), enable the **Google Sheets API**.
2. Create a **service account** (no project roles). Create a JSON key for it and keep the file safe.
3. Create a Google Sheet (any name). Click Share and add the service account's email (shown as `client_email` in the key, ends `iam.gserviceaccount.com`) as **Editor**. Also share it as **Viewer** with your sending email account / the people who should read it. Nobody else needs access.
4. In the admin: **Error reporting (Google Sheets)** → paste the **sheet link**, paste the **whole JSON key**, tick **Send a copy**, Save. The key is encrypted and never shown again; the screen shows the service-account email to share with. Only a Super Administrator can see or change this page.
5. Within about 3 minutes the 13 tabs appear and new errors flow in. Check "Last successful delivery" on the settings page.

## What is sent
Redacted summaries only: time (UTC), event/correlation id, module, category, severity, environment, message, stack frames (no source or absolute paths), operation, safe entity reference (e.g. `order:42`), fingerprint, first/last seen, count, status. Never passwords, tokens, cookies, auth headers, payment credentials, UTR/reference values, proof URLs, request bodies or customer personal data (see `src/lib/obs/redact.ts` and `tests/obs.test.mts`). `ERROR_OVERVIEW` has one row per distinct problem (updated in place); category tabs get a row the first time a problem appears; `SHEETS_DELIVERY_ERRORS` records outages of the delivery itself.

## Behaviour and limits
- Delivery runs inside the existing 1-minute scheduler call; target: a new error is in the sheet within about 3 minutes (p95 while the scheduler runs every minute). Not instantaneous.
- Repeats of the same problem only raise the count; the sheet row is refreshed at most every 5 minutes. A flood of identical errors stays one row.
- Failures retry after 1, 2, 5, 15, 60 minutes (4x longer for key/permission problems), up to 8 times, then the row is dead-lettered; a Super Administrator can re-queue dead rows (`POST /api/error-events/requeue-dead`) after fixing the cause.
- Independent alerts (not through Sheets): a critical error (once per hour per problem) and stuck/dead delivery send an in-app notification and an email to Super Administrators. They never contain error text.
- Retention: resolved errors 90 days, others 180 days after last seen (cron). The spreadsheet itself is not trimmed automatically: delete old rows from the tabs yourself (a Google Sheet holds at most 10 million cells).
- Acknowledge / resolve from the Errors list endpoints (`/api/error-events/:id/status`, audited). A resolved problem that occurs again becomes open again.
- Environment: every row has an `environment` column. Use one sheet per environment if you prefer (set a different link in each environment's admin).

## Development note
On SQLite (local development) one database connection is shared with the failing request, so errors wait in memory and are stored at the next scheduler run. On PostgreSQL (production) they are written immediately on their own connection, so even a rolled-back request leaves its record.

## Not verified
Real Google was never contacted: delivery is tested against a local fake of the Google token and Sheets APIs (signature-verified JWT, quota/outage/duplicate/dead-letter cases). Verify with the real sheet after step 4 (owner-pending).
