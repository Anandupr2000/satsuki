# SATSUKI — AI agent handoff
Updated 2026-12-16 (Group 3 T36–T38 added, see end) | Completed: T23–T25, T28, B04 | Next: T26

## Working rules
- Repo is authoritative for code; this file is authoritative for latest owner decisions. Inspect existing files, git status, schema and tests before editing. Do not overwrite newer code with old patches. Work one task at a time; validate and update this file before advancing.
- Next.js 16.5, React 19.2, Payload 3.91.0, SQLite, Stripe, Sharp, Lexical. Admin `/admin`. Preserve CMS overrides, customer privacy and existing data. Back up DB before schema changes; never delete/reseed real orders. Never expose secrets or trust browser prices/stock.

## Current baseline (delivered, not independently repo-verified)
- Storefront home/shop/product/bag/confirmation; CMS site/home/account/email text, colours, SEO, newsletter. Colour variants **Build A only**: `?v=<variantId>`, `satsuki-cart-v2`, line key `${productId}:${variantId}`; per-colour stock/photos, main-photo fallback, swatches/lightbox/stepper. Build B incompatible. Test catalogue not production-ready.
- Separate staff Users and Customers; email/password, verification/reset, guest checkout, masked private tracking, own-order access only. Staff checks in `access.ts`, `secure.ts`; subscriber signup via `src/app/actions/Subscribe.ts` (old API removed).
- Email CMS: None/Google App Password/Resend, templates, limits/logs, encrypted write-only secrets (AES-256-GCM, `ENCRYPTION_KEY`). Test route `/store/test-email`.
- T1–T11: order-first Stripe flow, transactional stock holds/release, idempotent confirmation/expiry, review flags, safe order views. Unpaid ownership `startedByCustomer` is separate from paid `customer` linking. Never dispatch unpaid orders.
- T12–T14: permanent tests, type/import-map generation, baseline build/browser checks. T15a–d: staff manual confirmation, audit (`confirmedVia`, `confirmedBy`, `confirmedAt`), paid time/amount, stock reacquisition once, shortage/provider review flags; server enforcement, admin dialog. Manual receipt/account linking deferred.
- T16–T20: signed `satsuki-pending` HttpOnly/SameSite=Lax cookie (HTTPS secure, newest five proofs), guest same-browser/account cross-device ownership; only active unpaid holds. `/store/pending-order` no-store safe summary; `/store/resume?order=...` reopens same Stripe session after ownership/provider checks. Toast on all storefront pages except thank-you; per-order countdown, multiple orders, refresh on navigation/focus/expiry, no background polling. Stripe Back `/cart?payment=cancelled`; notices `cancelled`, `ended`, `retry`; completed payment goes to thank-you. Stripe only.

## Delivered this round: T21–T24 (sandbox-validated, real Stripe/email still unverified)
- **Baseline fixes found while inspecting:** `payload.config.ts` lacked `transactionOptions: {}` (SQLite has no transactions without it, so all stock code threw) — added. `Orders.ts` release hook checked only current status, so cancelling a paid order twice put stock back — now uses `wasPaid()`. `orderView.ts` showed an unknown status as paid — now "Order placed, processing". `tests/fixture/` was imported as `tests/fixtures/` — copy added. Repo zip had no `public/` (tests need `public/satsuki-logo.png`) and no test scripts in package.json.
- **T21:** closed orders (expired/failed/cancelled) read Cancelled with reason (`cancelledReasonExpired/Failed`) plus a contact link (`general.contactLabel/contactUrl`, new CMS text `tracking.cancelledContactText`) on order, account and thank-you pages (`components/ContactLink.tsx`, `view.contactPrompt`). Expiry releases stock once, resume returns "ended". An awaiting-payment order past its hold but not yet expired by the job still reads "processing" until the job/webhook runs.
- **T22:** verified: Order placed → Order processed → Shipped → Delivered, Packed = Order processed, staff sets Delivered. Fixed: a skipped step takes the next step's date.
- **T23:** collection `account-setup-tokens` (admin-read only, no API writes), `lib/setupTokens.ts` (`issueSetupToken`, `checkSetupToken`, `consumeSetupToken`, `revokeSetupTokens`, `purgeSetupTokens`), `hashSetupToken` in `orderToken.ts`. Hash-only storage, purpose in the hash, bound to customer+order, email 24h / browser 30min, single-use in a transaction behind `withStockLock` (single-server; use a conditional UPDATE on Postgres). Customer flags `passwordSet` (default true), `accountOrigin`, `setupCompletedAt`. Login refuses `passwordSet=false`; a password reset sets it true (does not verify email).
- **T24:** order fields `accountOptIn/At/HandledAt`; checkout stores consent only for body `createAccount === true` and a logged-out shopper; `ensureConsentAccount` (`lib/customer.ts`) runs from `notifyPaid` after payment only: new account = random hidden password, unverified, `passwordSet=false`; only the current order gets `customer` (customerType stays `guest`); existing email (any state) = no create/link/overwrite; once-only via `accountOptInHandledAt`. Receipt stays the guest one. `hasActiveAccount()` (`orderLinks.ts`) drives guest vs account UI on thank-you/track pages. UPI: reached via the `Orders` afterChange hook on manual confirmation only (UTR/screenshot never marks paid).
- **Not covered by automated tests:** the checkout route's consent parsing (needs Stripe), `loginAction` guard and `resetAction` flag (Next server actions). Back up the DB before this schema change (new collection, customer and order fields).

## Reconciled status (14 Dec 2026; source read, nothing executed: archive has no node_modules or .git)
- **Completed, do not recreate:** T25 setup page/action (owner-reported; source and 11 tests present), T28 cart opt-in (owner-reported; source and 8 tests present), B04 migration (applied and verified by the owner; registered after the baseline; never rerun). UPI manual-verification regression tests: owner-reported completed.
- **T26 partially implemented:** `issueSetupToken` exists and is tested but has no production caller. Receipt (`lib/order.ts` `notifyPaid`) has no setup-link placeholder; the guest receipt links `/account/register` (refuses existing emails, including the new password-less account). Stripe webhook and UPI manual-confirm hook (`Orders` afterChange) both already reach `notifyPaid`.
- **T27, T30, T31, T32 not implemented.** `browser_setup` exists only in the helper and its tests. **T29 partially covered** by T23–T25 tests; gaps: email issuance, browser proof, UPI manual-confirm hook with an opted-in order, mistyped addresses.
- No task is blocked by an owner decision.
- T26 cautions: issue only on the send that goes out (a new token revokes the previous one); key it to `orderReceivedEmailAt` empty and `passwordSet === false`, not to "account just created"; a new CMS template field is a schema change (back up, migration workflow); never log or store raw tokens; no auto-login; UPI stays manual-confirm only.
- Unresolved UPI report (admin status change to paid showing a "submitting" toast) is pasted at the end of `PROGRESS.md`; not reproduced here.

## Next: T26, then T30, T27, T31, T29, T32
Dependencies for T26 (T23, T24, T25, T28) are in place. T25 already consumes `email_setup` (password first, no sign-in, `emailVerified=true` from email proof only). T31 must not verify email.

## T26–T32 — approved (T23–T25 and T28 done; see reconciled status)
Explicit opt-in (unchecked by default; separate from marketing). Create new account only with consent after successful online payment or UPI proof submission (future gateway hooks). No account on abandoned/failed checkout; no duplicate customer or existing-password overwrite. Password required before access. Email setup proof 24h; browser proof 30min; inline thank-you password form. Before email verification, current purchase only; historical guest orders linked only after mailbox verification. Browser setup never verifies email. Private tracking retained exclusively for guests, including consenting guests until activation; revoke when order becomes account-accessible. Existing accounts use login; never auto-login/reset from return URL. Tracking, email setup, browser setup and pending-order proofs must be purpose-isolated; setup tokens hashed, single-use, atomically consumed; bind customer/order, reject expiry/replay. Do not let an unverified signup take over an existing account.

Execution order (inspect paths first):
- T25 (done): password setup page/action.
- T26: receipt `{accountLink}` and guest tracking/account login links (`emailTemplates.ts`).
- T28 (done): CMS-editable bag opt-in.
- T30: order-bound browser proof (`checkout/route.ts`, token helper).
- T27: inline thank-you setup, masked email/fallback (`order-complete/page.tsx`, `accountText.ts`).
- T31: secure browser activation, restricted access and tracking revocation.
- T29/T32: duplicate events, consent, existing accounts, expiry/replay/concurrency, mismatched browser/order, current vs historical access, guest tracking transitions and API isolation. Staff resend/dormant account filter planned, unnumbered.

## File map (under src/ unless noted)
- `collections/{Products,Orders,Customers,Subscribers,EmailLog}.ts`, `payload.config.ts`, `globals/{SiteSettings,HomePage,AccountSettings,EmailSettings}.ts`.
- `lib/{inventory,orderFlow,order,manualConfirmRule,pendingOrders,resumeOrder}.ts` (singular order.ts); `app/store/{checkout,webhook,pending-order,resume}/route.ts`.
- `lib/{customer,orderToken,orderLinks,orderView,accountText,access,secure,crypto,email,emailTemplates}.ts`; `app/actions/account.ts`; `app/(frontend)/{account,track,order-complete}/`.
- `components/admin/ConfirmPaidDialog.tsx`, `components/UnfinishedOrderToast.tsx` + `.module.css`; `patches/reminder-wiring.patch` adds reminder defaults/group label to `accountText.ts` and mounts toast before `</CartProvider>` in frontend `layout.tsx`. Verify already applied; do not duplicate.
- `lib/{variants,site,format}.ts`, `components/{ProductCard,ProductView,Swatches,Lightbox,AddToCart,CartProvider,CartView}.tsx`, `components/admin/ColourField.tsx`.

## Validation
Earlier baseline 20/20; T15–T20 sandbox 32/32, type checks and Chromium passed (fake Stripe). Owner marked validation checklist complete in chat, but no command outputs supplied; do not claim independent verification. Real Stripe/email, scheduler and latest integrated build were not verified in source log. Check actual repo/test evidence.
```sh
npm run generate:types
npm run generate:importmap
npx tsc --noEmit
npm run test:orders
node --import tsx --test tests/manual-confirm.test.mts tests/pending-orders.test.mts tests/confirm-dialog-rule.test.mts tests/resume-order.test.mts
npm run build
```
Verify real Stripe test checkout/resume/Back/expiry/webhook/stock, email and recurring `npm run orders:expire` or cron with `CRON_SECRET`. Sandbox cron stand-ins not delivered. Use DB copy for schema upgrades. Private tracking uses `ORDER_LINK_SECRET` (fallback `PAYLOAD_SECRET`) and link version; preserve existing security contracts.

## Later roadmap (not authorized for immediate build)
Store-owned address form, delivery rules (Kerala free toggle/rest-of-India fee/threshold/state overrides awaiting approval), CMS encrypted gateway credentials, one active Stripe/Razorpay plus optional UPI QR first by default; UTR/private proof and bank CSV/Excel reconciliation (screenshot alone never confirms payment); manual/bulk status emails, courier templates, rate limits, production Postgres/cloud media, GST and real catalogue. No promised verification time. No live Stripe account confirmed. Do not start these while completing T21–T32.

Source: original detailed log through Part AF/row 121; latest owner decisions supersede older plans. Keep original separately for historical details; no repo inspection or code changes performed in preparing this handoff.

## Group 3 (T36–T38), 16 Dec 2026: code written, only the pure logic was run
- Shared email **outbox** (`email-outbox`, `lib/delivery/*`): idempotent, bounded retries, failure classes, no body/token stored; run by the existing cron endpoint (`CRON_SECRET`, call every 1–2 min) or `npm run outbox:run`. Single-server claim (SQLite); needs a conditional UPDATE on Postgres. Not exactly-once.
- T37: Orders afterChange hook records events only; emails for shipped/delivered/cancelled(after paid)/refunded; UPI needs staff-manual confirmation; templates in `EMAIL_DEFAULTS.orderStatus` (not CMS-editable). Receipt/setup/reset emails NOT moved onto the outbox yet.
- T38: `staff-notifications` + per-user `staff-notification-reads`, endpoints `/api/staff-notifications/*`, list-view component, 90-day retention; permissions reuse `payments.read` / `orders.read`.
- Flood control added (2 h grouping, cause grouping, UPI individual + summary above 5, cap 200). Email setup errors now HOLD emails (re-checked every 15 min, up to 7 days, no retries used); Super Admin resend (max 3, duplicate-risk confirm); stalled-scheduler banner (overdue > 15 min). Tests: `npm run test:notifications` → 57/57 (pure). Still to do on a real checkout: generate types + importmap, migration (new tables; back up, DB copy first), tsc, build, existing suites, browser check of the notification list. Details: PROGRESS.md Part AH.

## 2026-12-17 baseline (master prompt)
- tsc: 1 error (`lib/delivery/payloadStore.ts` missing get/adminUpdate/overdue). test:rbac: script lists 2 missing files; 4 suites pass all tests but never exit (hang). B05 source present, unintegrated. Next: fix these, then B05 audit. Details: PROGRESS.md Part AI.
- 2026-12-17: tsc clean; test:rbac 116/116 (script fixed, force-exit). B05 first-pass audit done, MyPermissions fixed; PG/browser evidence outstanding. Next: B06 (needs STORE-01 spec + payments.settings.manage approval), B07, B08, B04C. See PROGRESS.md Part AJ.
- 2026-12-17 B07: blocked — no staff invitation screen/endpoint exists (only `createStaff()` service + tests). Needs owner decision to build it. PROGRESS.md Part AK.
- 2026-12-17 B07 built: /admin/staff-invite + /api/users/invite + create redirect; rbac 117/117, tsc ok; browser check pending. 4 pre-existing failures in order-payment-permission.test.mts (B06). PROGRESS.md Part AL.
- 2026-12-17 B06 slice: order payment guard in secure.ts; order-payment-permission 8/8. 1 pre-existing failure: receipt-reliability R1B rollback test. PROGRESS.md Part AM.
- 2026-12-17: R1B orphan-account regression (from 90108b1) fixed by restoring atomic ensureConsentAccount; 102/102 on related suites. PROGRESS.md Part AN.
- 2026-12-17 B04C started: adapter switch + docs/b04c/B04C-plan.md; no Postgres server available yet. PROGRESS.md Part AO.
- 2026-12-17 B04C: PG baseline generated+applied on disposable docker PG; rbac-role-config 18/18 on PG; PG append-only triggers added; receipt-reliability/payments need adapter-neutral tests. PROGRESS.md Part AP.
- 2026-12-17 B04C: fixed receiptClaim.ts (SQLite-only run) + PG test helpers; ~all suites pass on PG; open: setup-email test 15 hang, account-lifecycle T32 on PG. PROGRESS.md Part AQ.
- 2026-12-17 B04C: fixed PG-only lost UPI receipt (hook ran pre-commit; retry on not_paid). account-lifecycle 12/12, setup-email 17/17 on PG. PROGRESS.md Part AR.
- 2026-12-17 B04C: locks replaced with DB row locks/SKIP LOCKED on PG; pg-concurrency 5/5 (+negative control); 2 real races fixed; SQLite all pass. PROGRESS.md Part AS.
- 2026-12-17 B04C: least-privilege role tested; SQLite->PG copy script rehearsed on a copy (counts + app-level hashes equal). Open: R2, scheduler, Neon/Render, backups. PROGRESS.md Part AT.
- 2026-12-17 B04C: R2 storage (env-gated, tested on S3 emulator) + scheduler (receipt sweep added, health, render.yaml) done; build ok. Awaiting real R2 creds to verify. PROGRESS.md Part AU.
- 2026-12-17 B04C: storage provider switchable in admin (Super Admin 'File storage' global, runtime adapter, tested SQLite+PG). New migrations created, NOT applied to owner DB: owner must back up and run payload migrate. PROGRESS.md Part AV.
- 2026-12-17 B04C: runbook written (docs/b04c/RUNBOOK.md), restore drill done on PG; CSRF origin allow-list left as open item. PROGRESS.md Part AW.
- 2026-12-18 B08: shared approvals + staff email change implemented and tested (SQLite+PG). Open: owner confirms 7-day review window and workflow permissions; migrations not applied to owner DB; browser check pending. PROGRESS.md Part AX.
- 2026-12-18 B08: owner confirmed 7-day review window and Super-Admin-only approvers (staff.manage).
- 2026-12-18 OBS-01: planning proposal written (docs/obs01/OBS-01-plan.md); stopped at owner-approval gate, nothing built.
- 2026-12-18 OBS-01: capture+redaction+durable store+Sheets delivery (fake Google tested, SQLite+PG), settings global (Super Admin), alerts, retention. Owner pending: Google service account + sheet + key (docs/obs01/SETUP.md); migrations not applied to owner DB. PROGRESS.md Part AY.
- 2026-12-18 storefront: hero lace sprigs + mobile card banner + newsletter blossom card (Decor.tsx, globals.css). Dev DB backed up (backups/satsuki-20261218-010605.db) and migrated (storage, approvals, obs).
- 2026-12-18 collections: many-to-many collections, /collections index + page, home featured sections w/ link, permissions reuse (taxonomy.manage / content.site.edit). Dev DB migrated+seeded (backup taken). PROGRESS.md Part AZ.
