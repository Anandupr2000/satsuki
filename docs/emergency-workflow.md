# Emergency and backup workflow: keeping a site useful when its database is down

A reusable playbook. The pattern is standard for any web app with one primary database (graceful degradation, health
monitoring, out-of-band alerting, stale-while-error caching, retention). SATSUKI implements it in `src/lib/emergency/` and
`src/lib/dbHealth.ts`; section 12 maps each step to the code so this document can be copied to another project.

**What this is not:** a database backup. Backups and restores (Neon point-in-time restore, `pg_dump`) are in `deploy.md`
section 9. This workflow covers the time *before* you restore: what visitors see, who gets told, and what is recorded.

## 1. Principles (decide these first)

1. **The database is the source of truth; local copies are disposable.** Emergency data is overwritten from the database
   whenever it answers, and is never read while it works. Never two writable copies.
2. **Fail soft, only for public read-only data.** Serve a saved copy of published catalogue/content. Never serve or cache
   anything personal (accounts, orders, carts, payment data) and never accept writes (checkout, sign-up) while the database is down.
3. **The alert path must not depend on the thing that failed.** An alert that reads recipients or email settings from the
   database cannot fire when the database is down.
4. **Every emergency function swallows its own errors.** A full disk, a bad credential or a failed upload must never break a
   page or the scheduler.
5. **No secrets or personal data in emergency files** (no passwords, hashes, tokens, card data). Recipient email addresses are
   the only personal data, kept with owner-only permissions.
6. **Bounded everything.** Every file, log and cloud object has an age limit or a fixed key, so nothing piles up.
7. **Say what it cannot do.** Document the limits (section 10) so nobody assumes more protection than exists.

## 2. What to build, in order

| # | Step | Result |
|---|---|---|
| 1 | One scheduler (cron) that runs routine jobs | A heartbeat that also keeps a scale-to-zero database awake |
| 2 | Database health probe in the scheduler | Detects outages and slow wake-ups even with no visitors |
| 3 | Local outage log | A record that survives restarts and a down database |
| 4 | Emergency alert email that does not use the database | You hear about an outage while it is happening |
| 5 | Replay the outage into the normal error store on recovery | The outage appears in your error list, sheet and admin alerts afterwards |
| 6 | Read-only snapshots of public pages | Browsing keeps working during an outage |
| 7 | Age limit and pruning of snapshots | No stale or removed content, no unbounded disk use |
| 8 | Cloud archive with a fixed or monthly key, then consolidation | Nothing piles up in the bucket, old data is merged, not lost |
| 9 | Status in the admin panel plus a marker outside the database | Operators can see it; the schedule survives restarts and outages |
| 10 | Tests, then a real outage drill | Proof it works |

## 3. Scheduler (step 1)

- One scheduled job (every minute) calling one authenticated endpoint that runs every background task in sequence.
- Wrap each task so one failure never stops the others.
- Protect the endpoint with a shared secret compared in constant time; return 503 when the secret is not configured.
- Turn on the host's "cron job failed" notification. It is the only external alert if the scheduler itself stops.
- Throttle heavy or rare tasks **inside** the job (prune every 4 hours, consolidate every 2 months) instead of adding more cron jobs.
  In-memory throttles reset on restart, so any interval longer than a few hours needs a persisted last-run time (section 9).

## 4. Health probe (step 2)

- Run a cheap query (a count on a small table) on every scheduler run; time it.
- Give each attempt a timeout (8 s) and retry once after about 2 s: a suspended Neon compute wakes within a few seconds, so a
  blip must not alert anyone.
- Record a slow probe (over about 1.5 s) as a *warning*, so cold starts are visible.
- Also record a failure to even start the database client (unreachable at boot).
- Keep the public `/health` endpoint minimal: ok / not ok only, 503 when the database fails, so the host's health check reacts.

## 5. Outage log and emergency alert (steps 3-5)

1. **On each failed probe**, append a line to a local `outage.jsonl` (time, duration, short message). Cap the file's size.
2. **From the second failed probe in a row** (about 2 minutes), send one email per outage using only environment credentials
   (Resend API key plus a verified sender, or an SMTP/Google app password) to `ALERT_EMAILS` plus a local copy of the admin
   emails that the scheduler refreshes while the database is healthy. Remember the last send so a flapping database cannot spam.
3. **On recovery**, turn the log into one critical error ("outage: N failed probes between X and Y"), store it in the normal
   error store (which also raises the in-app notice and the normal email), delete the log and clear the "already alerted" mark.
4. Replay anything the error logger kept in memory while the database was down.

Do not add an emergency *login* that works without the database: every admin screen needs the database, so it would open
nothing, and it would mean keeping password hashes outside the database.

## 6. Read-only snapshots (step 6)

- Wrap each public read in `snap(key, load)`: run the normal read, save the result to a local file (at most once a minute per
  key), and if the read fails return the last saved result.
- Wrap only public, published data: catalogue lists, product pages, collections, site settings.
- Never save "not found" results, so a missing item is not remembered.
- Write files atomically (write to a temporary name, then rename) with owner-only permissions.
- Checkout, accounts and the admin are deliberately not wrapped: they fail as before, and nothing can be oversold.

## 7. Age limit and pruning (step 7)

- Never serve a snapshot older than the limit (7 days). Enforce this when reading, not only when pruning.
- The scheduler deletes expired snapshots (every few hours), and deletes the snapshot of anything no longer published, so a
  removed item cannot reappear during an outage.
- Re-check the age limit whenever the content changes often; shorten it for fast-moving catalogues.

## 8. Cloud archive and consolidation (step 8)

- Before pruning deletes anything, upload the newest snapshot being deleted to the cloud bucket, only if cloud storage is
  configured. Use a key stamped with the month (`emergency/latest-deleted-snapshot-YYYY-MM.json`) and overwrite within the
  month: one small object per month.
- Every 2 months, merge monthly objects older than 6 months into one consolidated file (keep the newest 12 entries). Save the
  consolidated file first, and only then delete the merged monthly objects. If saving fails, delete nothing and retry the next day.
- Result: about 7 monthly objects plus one consolidated file plus one marker; nothing grows without limit.
- Optional extra layer: a bucket lifecycle rule that expires the `emergency/` prefix after a long period, in case the
  application stops running.
- A failed upload is reported as a warning and never blocks the local deletion.

## 9. Status and persisted schedule (step 9)

- Keep the last run time of each housekeeping job in **two** places: a read-only record in the database (shown to admins,
  shared by every app instance) and a small marker object in the cloud bucket (works while the database is down).
- On the first run after a start, take the newest of the two as the last-run time. A restart then never re-triggers a
  2-month job, and a database outage does not lose the schedule.
- Show in the admin: last clean-up, number of snapshots deleted, last cloud upload, last merge check, marker saved, last problem.
- Adding the record needs a migration for every database dialect you run (here SQLite and Postgres). Generate it with the
  framework, never by hand, and rehearse the whole chain on a database that matches production.

## 10. Known limits (write these down in every project)

- **Ephemeral disks.** On hosts that wipe the disk on every deploy or restart (Render), snapshots exist only for pages visited
  since the last deploy. Cloud archives and the database record are what survive.
- **Cold start during an outage.** If the app restarts while the database is down, it cannot start its database client, so
  pages that were never saved fail.
- **Files served through the database.** If images or downloads are looked up in the database, they can fail while pages load.
- **Stale prices and stock.** A snapshot can be up to the age limit old. Acceptable because ordering is off.
- **The alert needs the scheduler.** If the scheduler host is down too, only an external uptime monitor will tell you.
- **Single instance assumption for in-memory throttles.** Several instances each keep their own; the persisted times in
  section 9 keep long intervals correct, short ones may run once per instance.

## 11. Verification checklist

Automated:
- [ ] File store: write, read, append, remove, bounded growth.
- [ ] Snapshot returns the last good value when the read fails, rethrows when none was saved or it is too old, never saves null.
- [ ] Pruning removes expired and unpublished snapshots and keeps live ones.
- [ ] Monthly consolidation: month cut-off (a boundary month is kept), merge saved before delete, second run does nothing.
- [ ] Last-run time is read from the marker and the consolidated file, newest wins.
- [ ] Alert skips cleanly without recipients or credentials.

Manual drill (on a rehearsal environment, never production data):
- [ ] Point the database URL at a bad host while the app runs. The health check returns 503 and the log appears.
- [ ] After about 2 minutes the emergency email arrives (needs the env credentials and `ALERT_EMAILS`).
- [ ] Visited pages still load from snapshots; checkout and the admin fail with their normal errors.
- [ ] Restore the URL. Within a minute there is one critical outage error, the log is gone, and the admin shows the status.
- [ ] Restart the app and confirm the 2-month job does not run again.

## 12. Where each step lives in SATSUKI

| Step | Code |
|---|---|
| Scheduler | `render.yaml` (cron job), `src/app/store/cron/expire-orders/route.ts` |
| Health probe, outage log, recovery | `src/lib/dbHealth.ts` |
| Local store (atomic JSON, JSONL) | `src/lib/emergency/store.ts` |
| Emergency email without the database | `src/lib/emergency/alert.ts` |
| Snapshots (`snap`) | `src/lib/emergency/snapshot.ts`; used in `src/lib/site.ts`, `src/lib/collections.ts`, the home, shop and product pages |
| Pruning, cloud archive, consolidation | `src/lib/emergency/prune.ts` |
| Status record | `src/lib/emergency/status.ts`, group `emergency` in `src/globals/ObservabilitySettings.ts`, migrations `*_emergency_status` and `*_emergency_status_pg` |
| Tests | `tests/emergency.test.mts` |
| Operating notes and environment variables | `deploy.md`, sections 4.2 and 6 |

Environment variables: `ALERT_EMAILS`, `ALERT_FROM_EMAIL` with `RESEND_API_KEY` (or `EMAIL_USER` with `EMAIL_APP_PASSWORD`),
`EMERGENCY_DIR`, `EMERGENCY_SNAPSHOT_MAX_DAYS`, `DB_HEALTH_SLOW_MS`, `DB_HEALTH_TIMEOUT_MS`.

## 13. Adapting to another project

1. Decide what counts as public read-only data and wrap only that in `snap`.
2. Decide who is alerted and set the environment credentials for the emergency email.
3. Pick the intervals (probe 1 min, alert after 2 failures, prune 4 h, merge 2 months, age limit 7 days) to match how fast your content changes.
4. Choose where the persisted status lives (admin-visible record plus a bucket marker) and write the migrations.
5. Document the limits that apply to your host (does the disk survive restarts? does the scheduler run on the same host?).
6. Run the drill in section 11 before relying on it.
