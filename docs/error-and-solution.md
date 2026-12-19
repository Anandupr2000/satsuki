# Errors and solutions

A running log of real problems hit while building and running SATSUKI, with the root cause, the fix and an example from this project. Add new entries at the
bottom. Status values: **Fixed** (verified), **Fixed, not confirmed** (a fix was made for the most likely cause, the symptom was not re-checked afterwards),
**Open** (cause not found).

Entries 19–23 come from the staff invitation resend session of 2026-12-19. Entries 1–8 come from the session of 2026-12-18 to 2026-12-19; entries 12–14 from the staff onboarding and role session; entries 15–18 from the email redesign session of 2026-12-18.

## Quick index

| # | Symptom | Status |
|---|---|---|
| 1 | Invite buttons missing above the Users list | Fixed |
| 2 | `AuditError: The audit record could not be saved` (503, `AUDIT_WRITE_FAILED`) | Fixed, not confirmed |
| 3 | Errors collection stays empty in development | Fixed, not confirmed |
| 4 | `next dev` crashes: `index products_rels_order_idx already exists` | Fixed |
| 5 | `Audit is not available, so this action was stopped` (503, `AUDIT_UNAVAILABLE`) | Fixed (same cause as 4) |
| 6 | Staff password-reset email never arrives | Open (logging added) |
| 7 | `POST /api/error-events/test` returns 500 | Fixed, not confirmed |
| 8 | Failures swallowed by empty `catch` blocks | Fixed |
| 9 | `pg_dump` version too old for Neon | Open (environment) |
| 10 | Store Manager sees the same admin dashboard and menu as Super Admin | see entry |
| 11 | Forgot-password email never arrives (and the form still says "sent") | see entry |
| 12 | No redirect to sign-in after accepting a staff invitation | Fixed, not confirmed |
| 13 | Staff fields (e.g. Designation) look editable-by-admin but cannot be changed | Fixed, not confirmed |
| 14 | Role / status can never be changed: the service exists but nothing calls it | Fixed, not confirmed |
| 15 | `ERR_UNKNOWN_FILE_EXTENSION ".mts"` when running a single test | Fixed |
| 16 | `ReferenceError: Cannot access 'ACCOUNT_DEFAULTS' before initialization` in a pure email test | Fixed |
| 17 | Email templates could not be seen rendered anywhere (debugging by sending) | Fixed, not confirmed |
| 18 | Staff and alert emails were bare `<p>` text, unlike customer emails | Fixed |
| 19 | Invite popup: "Account created, but the email could not be sent" although email was configured | Cause found (settings), needs config |
| 20 | Popup says "Resend it from the staff record" but no resend existed | Fixed |
| 21 | `POST /api/users/7/resend-invite` returns 500 (`ValidationError: ... field is invalid: User`) | Fixed |
| 22 | Unexpected staff endpoint errors never reached the Errors collection | Fixed, not confirmed |
| 23 | `POST /api/users/7/resend-invite` returns 503 "The audit record could not be saved" | Fixed (restart) |

---

## 1. Invite buttons missing above the Users list

**Symptom:** The Users collection list showed no "Invite staff member" or "Emergency invite" buttons after they were grouped into one `UserActions` component.

**Root cause:** Payload passes `user`, `payload` and `initPageResult` only to the component registered in `admin.components.beforeList`. `UserActions` rendered its two children as
`<InviteStaffLink />` with no props. Those children read the user from props (`props.user ?? props.initPageResult?.req?.user`) and run a permission check, so with no user the check failed
and each returned `null`.

**Fix:** forward the props to the children.

```tsx
// src/components/admin/UserActions.tsx
export const UserActions = (props: any) => (
  <div className='flex gap-x-4'>
    <EmergencyInviteLink {...props} />
    <InviteStaffLink {...props} />
  </div>
)
```

**Example:** before the refactor each link was registered directly in `beforeList` (`src/collections/Users.ts`), so Payload gave each one the props. Grouping them into a wrapper
silently removed that.

**Lesson:** a wrapper around Payload server components must pass its props down.

---

## 2. `AuditError: The audit record could not be saved, so this action was stopped`

**Symptom:** Opening `/admin/collections/audit-log` threw a 503 with code `AUDIT_WRITE_FAILED`. Stack: `sink.ts` → `recordAudit` → `recordRestrictedAccess` → `logCollectionRead` → `AuditLog.hooks.beforeOperation`.

**What it means:** viewing the audit log is itself recorded (`security.access.restricted`), and the app fails closed: if that record cannot be written, the page is refused. The sink hides the real
database error on purpose, so the stack only shows the generic wrapper.

**Root cause (most likely, not confirmed):** `src/lib/rbac/audit-store/guard.ts` kept its write-permission flags in module-level `AsyncLocalStorage` objects. In development Turbopack can load a
file once per bundle (the stack shows both `server` and `ssr` chunks). The sink then marked the write in one copy while the `AuditLog` hook (`inAuditWriteScope()`) checked another copy, so the hook
refused the sink's own write. A plain script that reads the audit log (one read, then three parallel reads) worked, so a plain concurrency collision was ruled out.

**Fix:**
1. `guard.ts`: keep both stores on `globalThis` so every bundle shares one.
2. `sink.ts`: when the write fails, call `captureError` with the real error (category `system`, severity `critical`, module `audit`) before throwing the generic error. The redactor still runs, so nothing raw leaks, and the
   real cause is now findable in the Errors collection.

```ts
// src/lib/rbac/audit-store/guard.ts
const g = globalThis as typeof globalThis & { __auditGuard?: { writer: AsyncLocalStorage<true>; internalRead: AsyncLocalStorage<true> } }
const { writer, internalRead } = (g.__auditGuard ??= { writer: new AsyncLocalStorage<true>(), internalRead: new AsyncLocalStorage<true>() })
```

**Status:** the page worked after restarting with both this change and the `.env` fix from entry 4, so which of the two cured it is unknown. If it returns, look in Errors for `module: audit`, `operation: append`.

**Lesson:** any module-level state that must be shared across the whole server (flags, queues, caches, `AsyncLocalStorage`) belongs on `globalThis` in this project (`capture.ts` already did this).

---

## 3. Errors collection stays empty in development

**Symptom:** errors were captured (the console showed it) but the Errors collection had no rows.

**Root cause (two parts):**
1. On SQLite, events wait in an in-memory backlog and are written only when the scheduler route `/store/cron/expire-orders` runs (`flushErrorBacklog`). SQLite has one shared connection, so writing during a failing request could collide with that request's transaction. PostgreSQL writes immediately.
2. That route returns **503 "Scheduler disabled"** when `CRON_SECRET` is not set, so in development nothing ever flushed the backlog.
3. The backlog array in `src/lib/obs/store.ts` was also module-level, so the cron route and the sink could hold different copies (same duplicate-bundle problem as entry 2).

**Fix:**
- Set `CRON_SECRET` in `.env` and flush by hand:
  ```bash
  curl -X POST http://localhost:3000/store/cron/expire-orders -H "Authorization: Bearer $CRON_SECRET"
  ```
- `store.ts`: `backlog` and the write queue now live on `globalThis`.

**Example:** after the fix the **Send test error** button (entry 7) stores a row immediately, because it flushes the backlog itself.

---

## 4. `next dev` crashes: `index products_rels_order_idx already exists`

**Symptom:** startup failed with `Failed query: CREATE INDEX products_rels_order_idx ON products_rels (order)` and `SQLITE_ERROR: index … already exists`. A different `*_rels_order_idx` failed on each retry.
Pages returned 500, for example `GET /admin/collections/customers 500`.

**Root cause:** a malformed `.env`. When `CRON_SECRET` was added (entry 3), it was appended without a newline:

```
DB_PUSH=falseCRON_SECRET=<secret>      ← one line
```

That made `DB_PUSH` equal to `falseCRON_SECRET=<secret>`, which is not `"false"`. `payload.config.ts` uses `push: process.env.DB_PUSH !== 'false'`, so Drizzle's dev **schema push** switched back on. Push mis-detects the existing indexes on the `order`
column (a reserved word) as missing and tries to create them again, which crashes Payload's start. `CRON_SECRET` was never set either.

**How it was found:** the failure reproduced on a *copy* of the database, which ruled out a one-off race. Starting the same copy with `DB_PUSH=false` worked, and `sed -n 17,21p .env` showed the merged line.

**Fix:** put them on separate lines.

```
DB_PUSH=false
CRON_SECRET=<value>
```

**Lesson:** use `echo "KEY=value" >> .env` only after checking the file ends with a newline. When a value looks wrong, print the file. `DB_PUSH=false` is the project's normal development setting: the database is migration-managed.

---

## 5. `Audit is not available, so this action was stopped` (`AUDIT_UNAVAILABLE`)

**Symptom:** the audit-log page threw a 503 with this message at the same time as entry 4.

**Root cause:** not an audit bug. Payload crashed during startup (entry 4), so `installAuditStore` never ran and `g.__satsukiAuditSink` stayed empty. `recordAudit` (`src/lib/rbac/audit.ts:124`) throws when there is no sink, by design.

**Fix:** fix the startup failure (entry 4). Nothing to change in the audit code.

**Lesson:** when two errors appear together, read the **first** one in the log. Later errors were often a consequence.

---

## 6. Staff password-reset email never arrives

**Symptom:** `/admin/forgot` showed "Email Sent", but no email arrived.

**What was checked (SQLite dev database):**
- `email_log` had no row for that address for the request (the last row for it was the invite from 2026-12-18).
- `staff_tokens` had **no** `staff_reset` token for any user, but the code creates the token *before* sending, so the request stopped earlier.
- The account (user id 7) was `active`, `onboarding_state = complete`, `must_change_password = 0`, so it qualified.
- The throttle table showed two reset attempts under the hourly limit of 5.

**Why it is hard to see:** `requestPasswordReset` (`src/lib/rbac/staffService.ts`) returns the same `{ ok: true }` for every outcome so attackers cannot discover which addresses exist. That also hides real failures from you.

**Likely causes (unverified):** the address typed did not exactly match a user, or the dev server used a different database from the one inspected.

**Fix (diagnostic):** every early exit now records the reason in the Errors collection, without the address:

| Situation | Severity |
|---|---|
| not a valid address | info |
| rate limit (email or IP) | warning |
| no account with that email | info |
| account inactive / not onboarded / must change password | info |
| the mail provider refused (the sender returns `false`) | warning |

The last row was a real gap: `defaultDeliver` returns a boolean, and the old code ignored it, so a provider refusal looked like success.

**Status:** open until the next request is reproduced and the Errors row is read.

---

## 7. `POST /api/error-events/test` returns 500

**Symptom:** the new **Send test error** button answered `500` in `next dev`.

**Root cause (most likely, not confirmed):** the same duplicate-module problem as entries 2 and 3. The endpoint calls `flushErrorBacklog`, but its copy of `store.ts` had an empty backlog while the sink (installed at startup) had filled another, so the row was not found (`NOT_STORED`).

**Fix:** shared state on `globalThis` (entry 3). The UI also shows the response code (`NOT_CAPTURED`, `NOT_STORED` or `FAILED`) so the next failure says which step broke.

**Status:** the tests pass, but they load one copy of the module and cannot show this problem. Confirm by restarting `next dev` and clicking the button.

---

## 8. Failures swallowed by empty `catch` blocks

**Symptom (found by audit):** 69 `catch {}` or `.catch(() => null)` blocks. About 13 hid failures that matter: the failed email left no trace, a revoked session stayed alive, a stuck stock reservation was not reported.

**Root cause:** best-effort steps were written to not throw, but nothing recorded that they had failed. Examples:
- `checkout/route.ts`: `releaseOrderStock(...).catch(() => undefined)` after a failed Stripe session. If the release fails, stock stays reserved.
- `rbac/sessions.ts`: `revokeStaffSessions(...).catch(() => undefined)`. A session that should die stays alive.
- `rbac/staffService.ts`: the reset email in `try { … } catch { /* */ }`.

**Fix:** a helper in `src/lib/obs/capture.ts`:

```ts
await releaseReceipt(payload, id, code, attempt).catch(swallow('order', 'order', 'releaseReceipt'))
```

It returns the same fallback as before (so behaviour is unchanged), records a `warning` through `captureError`, and skips 4xx errors. It was applied to 13 places. `notify/payloadStore.ts` (a duplicate-key insert that is expected) was left as is.

**Test:** `tests/obs.test.mts` → "swallow: a swallowed failure resolves to the fallback and still lands in the errors collection".

**Lesson:** a comment like `/* best effort */` is a reason not to throw, not a reason not to record.

---

## 9. `pg_dump` is too old for Neon

**Symptom (found while writing `deploy.md`):** `pg_dump --version` on the development machine prints 11.22.

**Why it matters:** `pg_dump` should be the same major version as the server it dumps. Dumping a current Neon server with version 11 can fail or produce an unusable dump. The existing runbook records the same warning from a version mismatch (`transaction_timeout`).

**Fix:** install a matching `postgresql-client` before taking backups or copying data (see `deploy.md`, sections 5 and 9). Check Neon's major version in its dashboard.

---

## 10. Store Manager sees the same admin dashboard and menu as Super Admin

**Symptom:** signed in as a Store Manager, the admin dashboard lists every card the Super Admin sees: Users, Staff sessions, Sign-in limits, Approval requests, Errors, Error reporting, Payment settings, Payment credential revisions, Email settings, Email Logs, Email Outboxes and File storage.

**Root cause:** two things together.
1. `src/components/admin/Dashboard.tsx` filtered cards only by Payload's `permissions.collections[slug].read`. Most collections use `staffOnly` access (`src/lib/access.ts`), so every active staff member "can read" them and every card passed.
2. It skipped only entries with `admin.hidden === true`. A function such as the one in `AuditLog.ts` (`hidden: ({ user }) => scopeFor(user).kind === 'none'`) was ignored, so it never hid anything on the dashboard. The side menu honours functions; the dashboard did not.

**Fix:**
- New `src/lib/rbac/navAccess.ts`: a map from collection or global slug to the RBAC permission needed to see it, plus `navVisible(user, slug)`. Super Admin holds every permission, so it sees all. Slugs not listed keep their old behaviour.
- `src/lib/secure.ts`: `withNav` wraps each listed collection and global with an `admin.hidden` function. An existing `hidden` rule is kept.
- `Dashboard.tsx`: calls `navVisible` for collections and globals, and shows "Pending accounts" only when `customers.read` is granted.

**Example:**

```ts
// navAccess.ts
users: 'staff.read',                 // Super Admin only
'email-settings': 'email.transport.manage',
orders: 'orders.read',
```

Store Manager defaults (`registry.ts`) include `orders.read` but not `staff.read` or `email.transport.manage`, so Orders stays and Users and Email settings disappear.

**Status:** Fixed, type-check passes, not yet confirmed in the browser as Store Manager.

**Limit:** this hides entries only. Data access is still decided by each collection's `access` rules, so a direct URL can still open a page where that access is open to all staff (for example `email-log`). Tighten those `access` rules separately.

**Lesson:** a menu filter is not an access rule. Hide the entry and lock the data, and make every list that builds navigation honour `admin.hidden` functions.

---

## 11. Forgot-password email never arrives (and the form still says "sent")
**Symptom:** `POST /account/forgot-password 200` with `forgotAction(null, {})`, the page shows "sent", but no email arrives for `21mp1820@rit.ac.in`.
**Root cause:** the address belongs to a **staff user** (`users` id 7), not a customer. The storefront form (`forgotAction`, `src/app/actions/account.ts`) only searches `customers`. When nothing matches it returns the same "sent" message on purpose, so addresses cannot be discovered. It also does the same for an invalid address and for a rate limit (5 per hour per email, `src/lib/customerLimits.ts`). Proved by checking the database:
- `select * from customers where email like '%21mp1820%'` returned nothing.
- `select * from users where email like '%21mp1820%'` returned id 7.
- `email_log` had no `password-reset` row, so no send was ever attempted. Email setup itself was fine (provider `google`, `staff-security` mails marked `sent`).
- `auth_throttle` for `cust-forgot-email` showed count 3, under the limit of 5.
An earlier theory, that the customer account was missing from `satsuki.db`, was wrong for this email: the only customer is `test.customer@satsuki.test`.
**Fix:** no code change. Use the right flow for each account type:
- Staff: the staff login "Forgot password" link, or `POST /api/users/forgot-password` (`src/lib/rbac/staffEndpoints.ts:87`).
- Customer: register a customer with a different address, then use `/account/forgot-password`.
**Example:**
```sql
select id,email from customers;   -- 1 | test.customer@satsuki.test
select id,email from users where email like '%21mp1820%';   -- 7 | 21mp1820@rit.ac.in
select kind,status from email_log order by id desc limit 3;   -- no 'password-reset'
```
**Status:** Explained, no change made. A dev-only log line for the "no customer found" case is optional.
**Lesson:** when a flow hides its outcome on purpose, check the data (which table holds the address, the email log, the throttle row) before suspecting the mail provider. Staff and customer accounts are separate collections with separate reset flows.

---

## 12. No redirect to sign-in after accepting a staff invitation

**Symptom:** On `/staff/accept?token=...` the form showed "Your account is ready. You can sign in now." and stayed there. Only a small "Go to sign in" link was offered.

**Root cause:** `StaffAuthForm` only set a success message. It had no navigation step, for any mode (accept, reset, temporary password).

**Fix:** after success, count down 5 seconds with a visible box (number, text, draining bar, "Go now" link) and then `router.push('/admin/login')`. The forgot-password mode is excluded because the user must open an email first.

```tsx
// src/components/StaffAuthForm.tsx
if (mode !== 'forgot') setLeft(REDIRECT_SECONDS)   // REDIRECT_SECONDS = 5
useEffect(() => {
  if (left === null) return
  if (left <= 0) { router.push('/admin/login'); return }
  const t = setTimeout(() => setLeft(left - 1), 1000)
  return () => clearTimeout(t)
}, [left, router])
```

**Example:** invitation for `21mp1820@rit.ac.in` (users id 7): after "Save password and finish" the page now counts 5 to 0 and lands on `/admin/login`.
**Status:** Fixed, not confirmed (type-checked only; not viewed in a browser). The styles use Tailwind 4 opacity syntax (`border-current/20`), check they render.
**Lesson:** a success state that needs a next step should lead the user to it. Resubmitting is safe: invitation tokens are single use (`consumeStaffTokenIn`), so a second submit returns `invalid` and changes nothing.

---

## 13. Staff fields (e.g. Designation) cannot be edited by an admin

**Symptom:** On a Users record (`/admin/collections/users/7`) the sidebar fields Role, Designation, Status, Onboarding State, Must Change Password, Protected emergency account and Permission Version were greyed out.

**Root cause:** by design, these fields have `access: { update: never }` in `src/collections/Users.ts`, and a `beforeChange` hook (`SERVICE_ONLY`) puts the stored value back on any save that does not come from the staff service. Role and status changes are meant to need a reason, history and a permission-version bump. For Designation (just a job title) the lock was too strict. Two layers blocked it, so removing only one would have looked editable but silently not saved.

**Fix:** make Designation admin-editable in both places.

```ts
// field access
{ name: 'designation', type: 'text', access: { update: ({ req }) => isAdminUser(req.user) }, ... }
// hook list: 'designation' removed from SERVICE_ONLY
```

**Example:** users id 7 has Designation `test`; an admin can now change it. A non-admin staff member editing their own record still cannot.
**Status:** Fixed, not confirmed (type-checked only). Designation edits are not audit-logged.
**Lesson:** in this collection a field can be blocked by field access AND by the `SERVICE_ONLY` strip hook. Check both when a field will not save.

---

## 14. Role and status can never be changed: nothing calls the staff service

**Symptom:** Role is read-only ("Changed only through the staff role action (needs a reason)") but no such action existed. Role History only ever showed "Account created".

**Root cause:** `assignStaffRole`, `setStaffStatus` and `adminTriggerReset` in `src/lib/rbac/staffService.ts` were written, but no endpoint, button or script called them (`grep` found no callers).

**Fix:** added `POST /api/users/:id/role` and `POST /api/users/:id/status` in `src/lib/rbac/staffEndpoints.ts`, and a `StaffAccessActions` admin component ("Change role", "Deactivate/Reactivate") with a required reason, registered as a `ui` field on Users. The server keeps all rules (no self-change, emergency account protected, last active Super Admin protected, Super Admin needs confirmation).
`adminTriggerReset` was left unexposed on purpose as a break-glass option, documented in `docs/rbac/EMERGENCY_ADMIN_PASSWORD_RESET.md`.

**Example:** changing users id 7 from Store Manager to Order Manager with reason "Moved teams" appends `{ role, at, by, reason }` to Role History and bumps `permissionVersion`.
**Status:** Fixed, not confirmed (type-checked only; buttons not clicked in the browser).
**Lesson:** when a field says "changed only through X", confirm X is reachable. A service function with no caller is a dead end for users.

---

## 15. `ERR_UNKNOWN_FILE_EXTENSION ".mts"` when running tests

**Symptom:** `node --test tests/staff-setup-resend.test.mts` failed for every file with `TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".mts"`.

**Root cause:** plain Node cannot load TypeScript. The project's test scripts pass the `tsx` loader (`node --import tsx --test ...`); I ran `node --test` without it.

**Fix:** use the loader, and `--test-force-exit` for suites that open database handles.

```bash
node --import tsx --test --test-force-exit tests/email-layout.test.mts tests/setup-email.test.mts
```

**Example:** `package.json` → `test:accounts` and `test:notifications` already do this. Copy the flags from there.

**Status:** Fixed. **Lesson:** take test commands from `package.json` scripts, do not guess.

---

## 16. `ReferenceError: Cannot access 'ACCOUNT_DEFAULTS' before initialization`

**Symptom:** the new `tests/email-layout.test.mts` imported `renderTemplate` from `src/lib/email.ts` and crashed at import, in `src/globals/AccountSettings.ts:20`.

**Root cause:** a circular import. `email.ts` imports `accountText.ts` and `site.ts`, which reach the Payload globals, and `AccountSettings.ts` reads `ACCOUNT_DEFAULTS` while that module is still being evaluated. The pure rendering function was trapped behind that import chain. Importing `accountText.ts` first did not help.

**Fix:** move the pure HTML rendering into a module with no project imports and re-export it from `email.ts`, so callers are unchanged.

```ts
// src/lib/emailRender.ts  (imports only ./emailLayout)
export function renderTemplate(...) { ... }
// src/lib/email.ts
import { renderTemplate } from './emailRender'
export { renderTemplate }
```

**Example:** `tests/email-layout.test.mts` now imports `../src/lib/emailRender.ts` directly and runs without a database or Payload.

**Status:** Fixed (105 email/staff tests pass). **Lesson:** keep pure formatting code out of modules that import Payload config.

---

## 17. Email templates could not be seen rendered anywhere

**Symptom:** the only way to check how an email looked was to trigger a real send (an order, a reset), which also hides render errors behind the provider.

**Root cause:** Email settings → Templates only had text fields; there was no preview, and the HTML was built only at send time.

**Fix:** an admin-only endpoint renders any email with sample data through the same code path as real sends, and an admin panel shows it in a sandboxed iframe with a plain-text toggle. Render errors come back as a message.

```
GET /store/email-preview            -> list of emails
GET /store/email-preview?t=order-guest -> { subject, text, html }
```

**Example:** `src/lib/emailPreview.ts` (sample order `SK-1042`), `src/app/store/email-preview/route.ts`, `src/components/admin/EmailPreview.tsx`, registered in `src/globals/EmailSettings.ts` (Templates tab) and the import map via `npm run generate:importmap`.

**Status:** Fixed, not confirmed in the browser (typecheck only). **Lesson:** anything that renders at send time needs a send-free preview.

---

## 18. Staff and alert emails were bare `<p>` text

**Symptom:** after the customer emails were restyled, the staff invitation, staff reset and security alert emails still looked like plain text (`'<p>' + text... + '</p>'` in `src/lib/rbac/alerts.ts`).

**Root cause:** those emails bypass `renderTemplate`. They are sent through the `Deliver` callback `(to, subject, text)`, which had no way to carry HTML.

**Fix:** `Deliver` takes an optional fourth `html` argument (old three-argument callers and test doubles still work); `defaultDeliver` uses it or wraps the text in the card. Builders live in `src/lib/rbac/staffMail.ts`.

```ts
export type Deliver = (to: string, subject: string, text: string, html?: string) => Promise<boolean>
```

**Example:** `sendInvite` in `src/lib/rbac/staffService.ts` now passes `inviteHtml(url, { role })`, which renders the "Staff Invite" card with Assigned role, Workspace and Link validity.

**Status:** Fixed (staff tests pass). **Lesson:** when a restyle touches one send path, grep for every `sendEmail` caller.

---

## 19. Invite popup: "email could not be sent" although email was configured

**Symptom:** After "Create and send" in the Invite staff popup: "Account created, but the email could not be sent. Resend it from the staff record." The user believed email was already set up.

**Root cause:** The send path is correct (`createStaff` -> `sendInvite` -> `defaultDeliver` -> `sendEmail`, which reads the `email-settings` global). The saved setting was **Provider = none**, so `sendEmail`
returns `Email is not set up yet (Email settings -> Provider)` without trying any provider. Proved by reading the log and settings tables:

```bash
sqlite3 satsuki.db "select created_at,kind,provider,status,error from email_log order by id desc limit 3; select provider from email_settings;"
# 2026-12-18T19:20:36Z | staff-security | none | failed | Email is not set up yet (Email settings -> Provider).
```

**Fix:** Configuration, not code: Admin -> Email settings -> set Provider to Google or Resend, check the sender and credentials, save. Then resend (entry 20).

**Example:** user id 7 (`storeManager`, `onboarding_state = pending`) was created at 19:20:36Z and the `staff-security` email_log row for the same second is `failed`.

**Status:** Cause confirmed; the provider still has to be chosen in Email settings.

**Lesson:** "configured" credentials do nothing until a provider is selected. A failed send is always explained in `email_log.error`; read it before touching code.

---

## 20. "Resend it from the staff record" but there was no resend

**Symptom:** The popup text promised a resend on the staff record. The Users edit page had no such button.

**Root cause:** The service `reissueOnboarding` (src/lib/rbac/staffService.ts) existed but nothing called it: no endpoint, no UI.

**Fix:** Three small pieces.
- Endpoint in src/lib/rbac/staffEndpoints.ts: `{ path: '/:id/resend-invite', method: 'post', handler: ... reissueOnboarding(...) }` (same-origin and signed-in checks via `mutate`; `reissueOnboarding` itself requires `staff.manage`).
- Button src/components/admin/ResendInviteButton.tsx, shown only when `onboardingState === 'pending'`, with a confirm because the old invitation stops working.
- A `ui` field `resendInvite` in src/collections/Users.ts; `npm run generate:importmap`.

A temporary-password account gets a new password shown once instead of an email.

**Example:** user 7 (`21mp1820@rit.ac.in`, pending) now has a Resend invitation button; users 1-6 (`complete`) do not.

**Status:** Fixed (works after the entries below).

**Lesson:** when UI text points to an action, check that the action exists. A service with no caller is not a feature.

---

## 21. Resend returns 500: `ValidationError: The following field is invalid: User`

**Symptom:** `POST /api/users/7/resend-invite 500`. The client only saw `FAILED`. Nothing in the dev log and nothing in the Errors collection.

**Root cause:** The route parameter arrives as the **string** `"7"`. `issueStaffToken` creates a `staff-tokens` row whose `user` relationship needs the numeric id, so Payload validation rejected it
(`createOperation -> beforeChange`, status 400, no `code`). The handler treated it as an unknown error and returned 500. Proved by calling the service directly with the string, then with the number:

```ts
await reissueOnboarding(payload, actor, '7')  // ValidationError: The following field is invalid: User
await reissueOnboarding(payload, actor, 7)    // { userId: 7, mode: 'invite', emailed: false }
```

**Fix:** convert numeric route ids before calling the service (src/lib/rbac/staffEndpoints.ts):

```ts
reissueOnboarding(req.payload, u, /^\d+$/.test(String(req.routeParams?.id)) ? Number(req.routeParams?.id) : String(req.routeParams?.id))
```

**Example:** user id 7. SQLite ids are numbers, but anything coming from a URL is a string.

**Status:** Fixed (service verified directly; later confirmed in the browser).

**Lesson:** convert ids from `routeParams` at the edge. A 500 with `FAILED` hides the real error, so reproduce through the service from a script (`npx payload run src/scripts/x.ts`) to see it.

---

## 22. Unexpected staff endpoint errors never reached the Errors collection

**Symptom:** Entry 21 returned 500 twice and `error_events` still had 0 rows.

**Root cause:** `guarded()` and the `/invite` handler in src/lib/rbac/staffEndpoints.ts caught every exception and returned a generic JSON 500 without calling `captureError` or logging. Next.js only reports
errors that escape the handler, so its `instrumentation` hook never saw them. Related to entry 3.

**Fix:** capture the unknown ones (known 4xx `code` + `status` errors stay quiet):

```ts
if (!known) captureError({ category: 'auth', severity: 'error', module: 'staff-endpoints', operation: 'staff.mutation', error: e })
```

**Example:** `select count(*) from error_events;` was `0` after two 500s.

**Status:** Fixed, not confirmed: the call is in place, but after the fix the failing case no longer occurred, so I never saw a row appear. If Errors stays empty for a real unexpected error, check the sink (entry 3).

**Lesson:** any `catch` that turns an exception into a response must also report it. Grep for `catch` blocks that return `json(..., 500)`.

---

## 23. Resend returns 503: "The audit record could not be saved, so this action was stopped"

**Symptom:** After entry 21 was fixed, three clicks gave `POST /api/users/7/resend-invite 503` (`AUDIT_WRITE_FAILED`). The same code run from a script (user 7, actor user 1) succeeded and wrote audit row 19.

**Root cause:** Most likely a stale audit sink in the dev server. The sink is installed once at boot and kept on `globalThis.__satsukiAuditSink`, so hot reload does not replace it. The sink swallows the real
error on purpose (`throw auditWriteFailed()`), and my debug line inside `catch` in src/lib/rbac/audit-store/sink.ts never ran, which fits an old closure still being used after several hot reloads. After
restarting `next dev` the same click worked. The original underlying error was not captured, so this is an inference from evidence, not a proof.

**Fix:** restart the dev server (Ctrl+C, then `npm run dev`). The temporary debug line was reverted.

**Example:** `audit_log` ids 18 (`staff.create`) and 19 (`staff.credentials.change`, from the script); no row appeared for the failed clicks.

**Status:** Fixed (confirmed by the user after the restart: "worked").

**Lesson:** after many hot reloads, or when an audit or auth error contradicts a direct script run, restart `next dev` before debugging further. Same family as entries 2, 4 and 5.

---

## Template for new entries

```
## N. <short title>
**Symptom:** what you saw, with the exact message and URL.
**Root cause:** why it happened, and how it was proved (a repro, a query, a log line).
**Fix:** the change, with a snippet and the file path.
**Example:** a concrete case from this project (file, id, table).
**Status:** Fixed / Fixed, not confirmed / Open.
**Lesson:** the rule to keep.
```
