# How errors are logged (OBS-01)

Every unexpected failure in SATSUKI is recorded as a row in the **Errors** collection (Admin → Administration → Errors), and a copy
is sent to a Google Sheet. The collection is the source of truth; the sheet is only a copy for people who do not open the admin.

Code lives in `src/lib/obs/`. Setup of the Google side: `docs/obs01/SETUP.md`. Design notes: `docs/obs01/OBS-01-plan.md`.

## 1. The path an error takes

```
 failure in the app
        │
        ▼
 captureError()            src/lib/obs/capture.ts     redact, fingerprint, queue (never throws, never waits)
        │
        ▼
 error-events collection   src/lib/obs/store.ts       one row per distinct problem, counters for repeats
        │
        ▼  every minute, from the scheduler
 Google Sheet              src/lib/obs/worker.ts      batched append/update, retries, dead letter
```

Three guarantees hold everywhere:

- **Never breaks the caller.** `captureError()` returns immediately, never throws, and never waits for the database. An error raised
  while capturing is not captured again.
- **Never stores secrets.** Messages, stacks and context are redacted before anything is written (`redact.ts`): keys, tokens,
  passwords, card and email-address patterns, and any context field that is not on a short allow-list.
- **Never floods.** The same problem is one row. A repeat only raises `occurrences` and updates `lastSeenAt`.

## 2. What counts as an error

| Recorded | Not recorded |
|---|---|
| Unexpected exceptions and 5xx answers | 4xx answers (bad input, not found, forbidden, declined card): `isExpected()` |
| Failures inside collections, hooks and admin operations (`afterError` hook) | Anything an `info`-level caller chooses to skip |
| Failures in server rendering and routes (`instrumentation.ts`) | |
| Browser errors reported to `/store/client-error` | |
| Email send failures, missing configuration, failed internal steps (section 3) | |

## 3. Where capture happens

| Source | How | Category (examples) |
|---|---|---|
| Server request errors | `instrumentation.ts` `onRequestError` | by route: checkout, payment, upi, auth, order, system, cms_admin, api_server |
| Collection / hook / admin errors | `hooks.afterError` in `payload.config.ts` | cms_admin |
| Payload custom endpoints | wrapped centrally by `captureCollectionEndpoints` / `captureGlobalEndpoints` (`endpoints.ts`): a 5xx answer or an exception is recorded | by route |
| `/store/*` routes | `withCapture(module, handler, category)` (`route.ts`) around the exported handler | by route |
| Endpoints that catch and answer their own 500/503 | an explicit `captureError({ error })` in the `catch`, so the real cause is kept | per endpoint |
| Browser | `components/ErrorReporter.tsx` → `POST /store/client-error` (public, same-origin, rate limited, tiny fixed fields) | frontend |
| Email | one place: `sendEmail()` in `src/lib/email.ts`. Setup problems (no provider, rejected credentials, daily limit) are `error`; a bad mailbox or an outage is `warning`. The outbox adds one row when an email gives up (`failed` / `exhausted`). The recipient is never stored | email |
| Best-effort steps that must not break the caller | `.catch(swallow(category, module, operation))` (`capture.ts`): records a `warning` and returns a fallback | any |
| Missing or wrong configuration | `runConfigCheck()` (`config.ts`), see section 7 | system, email, payment |
| Internal workflow failures | explicit `captureError` next to the old `console.error`: payments, order events, expiry, UPI receipt, Stripe session id, resume lookups, password reset, account setup | order, payment, upi, checkout, auth |

Categories: `checkout`, `payment`, `upi`, `auth`, `order`, `email`, `inventory`, `cms_admin`, `api_server`, `frontend`, `system`.
Severities: `critical`, `error`, `warning`, `info`.

### Using it in new code

```ts
import { captureError, swallow } from '@/lib/obs/capture'

// 1. an explicit failure you handle but want to know about
captureError({ category: 'order', severity: 'error', module: 'order-flow', operation: 'expire-order', error, context: { orderId: order.id } })

// 2. a best-effort step: do not break the caller, but do not lose the failure
await releaseReceipt(payload, id).catch(swallow('order', 'order', 'releaseReceipt'))

// 3. a route handler
export const POST = withCapture('my-route', handle, 'checkout')
```

Rules of thumb: give every call a stable `module` and `operation` (they define the fingerprint); pass the `error` object rather than
a hand-built message; use `info` for things you want counted but not sent to the sheet; never use `critical` for tests.
Do not put customer data in `message` or `context`; the redactor is a safety net, not a licence.

## 4. One row per problem (fingerprint)

`fingerprintOf(category, module, operation, message, topStackFrame)` hashes the problem. In the message, numbers, long hex ids and
`[tags]` are normalised, so "Stock release failed for order 11" and "…order 12" are the same problem.

- **New fingerprint:** a row is created: `status: open`, `occurrences: 1`, `sheetState: pending` (or `skipped` for `info`).
- **Repeat:** the row is locked, `occurrences` goes up, `recent` keeps a sample of the last 20 occurrences (time and id), and the
  severity can only **escalate**. It is re-queued for the sheet at most every 5 minutes ("storm mode").
- **Resolved problem that happens again:** the row reopens (`status: open`), so a regression is visible.
- **Critical:** also raises an in-app notification and an email to Super Admins, at most once an hour per problem. Independent of the sheet.

Key fields on a row: `category`, `severity`, `module`, `operation`, `message`, `stack`, `entityRef` (for example `order:11`),
`firstSeenAt`, `lastSeenAt`, `occurrences`, `status` (`open` / `acknowledged` / `resolved`), and the sheet fields below.

## 5. Writing to the database

- **PostgreSQL (production):** the row is written at once, on its own connection, so even a rolled-back request still leaves its record.
- **SQLite (development):** there is one connection, shared with the request that failed, so a write could collide with that
  request's open transaction. Events therefore wait in memory (a backlog of up to 500) and are stored at a safe point: every run of
  the scheduler (`flushErrorBacklog`), or when the **Send test error** button is used.
  **Consequence in dev:** a new error does not appear in Errors until the scheduler endpoint runs. This needs `CRON_SECRET` in `.env`:

  ```bash
  curl -X POST http://localhost:3000/store/cron/expire-orders -H "Authorization: Bearer $CRON_SECRET"
  ```

- **If the database is down:** events wait in a bounded in-memory queue (200) and ring buffer, with one rate-limited console line
  (`[obs] could not store an error event; kept in memory`). They are moved back to the queue when the sink is available again.
- **Module state is shared on `globalThis`** (`capture.ts`, `store.ts`, `audit-store/guard.ts`) because the dev bundler can load a
  file once per bundle. Module-level variables would otherwise be separate copies in the server and the rendering bundles.

## 6. Delivery to the Google Sheet

Runs as one step of the scheduler (`POST /store/cron/expire-orders`, every minute). Without the scheduler nothing reaches the sheet.

1. **Claim.** Due rows (`sheetState: pending`, next attempt reached) are claimed with a lease (`FOR UPDATE SKIP LOCKED` on
   Postgres), so two instances never send the same row. A claim that is not finished within 5 minutes is released.
2. **Batch.** One append call per sheet tab and one update call per run, far below the Sheets write quota. Tabs: an overview plus one
   per category. A repeat updates its overview row in place instead of adding a row.
3. **Retry.** On failure the row goes back to `pending` with backoff 1, 2, 5, 15, then 60 minutes. A wrong key, an unshared sheet or
   a wrong link waits four times longer (it will not fix itself in minutes).
4. **Dead letter.** After 8 attempts the row is `dead`. A Super Admin can re-queue dead rows (`POST /api/error-events/requeue-dead`).
5. **No duplicates.** After an unclear failure (the append may have succeeded) the sheet is searched for the fingerprint before appending again.
6. **Watchdog.** If delivery has been failing or stalled for 30 minutes, an in-app alert and an email go to Super Admins (at most once an hour),
   and the outage is written into the sheet afterwards.
7. **Never touches business data**, and never throws into the scheduler.

`sheetState` values: `pending` (waiting), `processing` (claimed), `sent`, `dead`, `skipped` (`info`, never sent).
A new error normally reaches the sheet within about 3 minutes.

Setup: Admin → Observability settings → enable, paste the sheet link and the service-account key (stored encrypted, write-only), and
share the sheet with the service account as Editor.

## 7. Configuration errors

`runConfigCheck()` records missing or wrong configuration as errors under `module: config`, one row per problem. It runs once at
start-up and then at most once an hour from the scheduler, so an unchanged problem only counts up.

| Check | Severity |
|---|---|
| `ENCRYPTION_KEY` missing, or not 64 hex characters | error |
| `CRON_SECRET` missing (scheduler disabled: no email retries, nothing sent to the sheet) | error |
| `ORDER_LINK_SECRET` missing (falls back to `PAYLOAD_SECRET`) | warning |
| Production: `NEXT_PUBLIC_SITE_URL` missing, not https, or localhost | error |
| Production: `DATABASE_URI` is not PostgreSQL | error |
| Production: `TRUST_PROXY` is not `true` | warning |
| Email provider not set up | error |
| Production: file storage is the server disk | warning |
| Payment settings unreadable | error |
| Checkout unavailable to shoppers (master switch off or no method ready) | warning |
| Google Sheet switched on but the link or key is missing | warning |

## 8. Working with errors in the admin

- **Errors list:** columns for time, severity, category, module, occurrences, status and sheet state. Super Administrator only; no one can edit a row directly.
- **Status:** acknowledge, resolve or reopen from the row. Each change is audited (`system.error.status`) and queues the sheet row to refresh.
- **Send test error** (button above the list): records one harmless error through the real pipeline and shows what happened to it
  (stored, how many times, sheet state). Choose `info`, `warning` or `error`; `critical` is not offered because it would email Super Admins.
  Clicking again raises `occurrences` instead of adding a row. On SQLite it also flushes the backlog, so the row appears at once.
  Use `warning` or `error` to check the sheet as well; `info` is never sent.
- **Retention** (scheduler step): resolved errors older than 90 days and anything older than 180 days are deleted.

## 9. Checking that it works

1. Open Errors and press **Send test error** (`warning`). A row appears with `module: admin-test` and `sheetState: pending`.
2. Wait about 3 minutes with the scheduler running. The row should show `sheetState: sent` and a row appears in the sheet.
3. For the browser path:

   ```bash
   curl -i -X POST http://localhost:3000/store/client-error \
     -H 'Content-Type: application/json' -H 'Origin: http://localhost:3000' \
     -d '{"where":"manual-test","path":"/test","message":"obs verification 1"}'
   ```

   It always answers `204`, even when ignored, so look at the Errors collection, not the response.
4. Automated: `node --import tsx --test --test-force-exit tests/obs.test.mts` (capture, redaction, fingerprints, endpoints, email,
   configuration, delivery with a fake Google server, retries, dead letters, alerts, retention).

## 10. When errors do not show up

| Symptom | Likely cause |
|---|---|
| Nothing appears in dev | SQLite backlog: run the scheduler call (section 5), or use the test button. `CRON_SECRET` must be set and on its own line in `.env` |
| `POST /api/error-events/test` returns 500 | the `code` in the answer says why: `NOT_CAPTURED`, `NOT_STORED` or `FAILED`; the failure itself is recorded too (`module: error-events`) |
| Row exists but not in the sheet | Observability not enabled; sheet not shared with the service account; scheduler not running; check `sheetState` and `sheetLastError` |
| `sheetState: dead` | 8 failed attempts: fix the cause, then re-queue dead rows |
| An error you expected is missing | it was a 4xx (`isExpected`), an `info`, or a handler that swallows it without calling `captureError` / `swallow` |
| Capturing is turned off | `OBS_DISABLE=1` is set |
| "Audit is not available" or startup crash | Payload failed to start, so nothing was installed: read the first error in the server log |

## 11. Known limits

- A failure inside the error pipeline itself may not reach the collection; it is kept in memory and noted once in the server log.
- Many `.catch(() => null)` lookups are deliberately silent ("not found" and "database error" look the same to the caller).
- An exception thrown inside a custom endpoint can produce two rows (the endpoint wrapper and Payload's own hook); they have different fingerprints.
- Server actions that catch and swallow their own errors are only recorded where this document says so.
