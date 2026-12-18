# PAY-01 integration guide

Status: **code complete, NOT compiled, NOT run.** The authoring sandbox had no network, so `tsc`, `payload generate:*`, the tests and `next build` have never been executed against this change. Only a Node syntax check of the new/changed `.ts/.mts` files was done (`.tsx` files and `importMap.js` were reviewed by eye only).

## 1. Apply
1. Back up the database (copy the SQLite file). This change adds 2 collections, 1 global and 3 order fields.
2. Unzip over the repo root (paths are relative to it). Files overwritten are listed in `CHANGED_FILES.txt`.
3. `npm install` (no new dependencies; `package-lock.json` is untouched).
4. `npm run generate:types && npm run generate:importmap` — regenerates `payload-types.ts` and `importMap.js` (the shipped `importMap.js` has one hand-added entry for `PaymentPanel`; regeneration should produce the same entry).
5. Schema: the repo has no `migrations/` folder and relies on Payload's SQLite schema push, so starting the app (`npm run dev`) applies the new tables/columns. If you adopt migrations, run `npx payload migrate:create pay-01` and review the SQL. I did not hand-write SQL migrations because I could not generate or verify them offline.

## 2. Validate (run in order, report any output)
```sh
npx tsc --noEmit
node --import tsx --test tests/payments-model.test.mts
node --import tsx --test tests/payments.test.mts
npm run test:orders            # existing suite (orders.test.mts)
node --import tsx --test tests/manual-confirm.test.mts tests/pending-orders.test.mts tests/confirm-dialog-rule.test.mts tests/resume-order.test.mts tests/account-setup.test.mts tests/order-closed-view.test.mts
npm run build
```
Tests need `public/satsuki-logo.png` (missing from the original zip) as noted in the previous handoff.

## 3. Cut over an existing Stripe deployment (controlled)
Until you cut over, **nothing changes for shoppers**: new checkouts keep using `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` (CMS migration switch "legacyEnvCheckout" is ON by default). Master switch defaults ON.
1. Keep ENV vars in place. Open Admin → Payments → Payment settings.
2. Either enter keys in Stripe → test/live credentials, or run `npm run payments:import-env` (imports the ENV pair into the matching mode, idempotent, never overwrites, never prints secrets).
3. `npm run payments:import-env -- --backfill` maps older Stripe orders to the imported credentials only where `cs_test_`/`cs_live_` proves the mode; others are flagged for review.
4. Admin → Status and tests → run "Test Stripe <mode>". Send a test webhook from the Stripe dashboard to the URL shown.
5. Untick "TEMPORARY: use the old STRIPE_* environment variables" (or `npm run payments:import-env -- --cutover`). Do a Stripe **test** checkout, resume, Back, expiry.
6. Going live: save live credentials while mode is Test, run the live connection test, then switch mode to Live and type `GO LIVE`.
7. After all legacy orders are resolved you may remove the STRIPE_* ENV vars. Keep `ENCRYPTION_KEY`: losing it makes saved credentials unreadable (checkout then fails closed).

## 4. Rollback
- Soft: turn the migration switch back ON (ENV keys serve new checkouts again) or turn the master switch OFF (shutdown).
- Code: restore the overwritten files from your backup/git, restore the DB copy if you want the new tables gone. Orders keep working: the three new order fields are optional and ignored by old code; old code uses ENV keys only, so do not roll back code after taking live payments with CMS-only keys unless the same keys are still in ENV.

## 5. Known limits / decisions
- Amount/currency mismatch on a signed event keeps the existing behaviour (order marked paid and flagged for review, stock kept) because test 14 of the existing suite asserts it and rejecting would drop money already taken. Wrong signature, mode (livemode), account/revision scope are rejected with 400.
- Razorpay and Direct UPI QR are configuration/preview only; they are never "ready", can never be the active gateway while payments are on, and create no orders. The uploaded QR image lives in the public Media collection (its file URL is fetchable if guessed); the app never links it publicly, but do not upload a live payable QR until the UPI workflow exists.
- Webhook candidates are the 8 newest non-retired Stripe revisions plus the legacy ENV secret. Retire old revisions (admin panel) once nothing depends on them.
- Connection tests are read-only (Stripe `balance.retrieve` + `accounts.retrieve`; Razorpay `GET /v1/payments?count=1`). They do not prove webhook delivery.
- The admin endpoints `/store/admin/payments` (status, test, retire) require an admin session, a same-origin `Origin` on POST, and are rate-limited per process (in-memory; use an edge limiter for multi-instance).

## 6. UPI-01: Direct UPI QR (added after PAY-01 was reported verified)
Status: code complete, **not compiled or run** (same sandbox limits).
1. `npm install` first: adds `qrcode` and `@types/qrcode` to package.json (lockfile updates on install; review the diff).
2. Admin → Payment settings → Methods → configure "Direct UPI QR": payee name, UPI ID, enable, show at checkout, hold hours after a reference is sent. Wording for the payment page is on the Checkout tab ("UPI payment page wording").
3. Validate: `npx tsc --noEmit`, `npm run test:payments`, `npm run build`, then by hand: choose UPI in the bag, fill details, confirm the QR opens your UPI app with the right amount and order number, pay a small real amount, submit the UTR, open the order in the admin, set Status to Paid (the dialog shows the UTR), check the receipt email, check the stock stays reserved, and let one unreferenced order expire.
4. Operating rule: before setting Paid, find the exact UTR and amount in the bank statement. The store cannot verify a UPI payment itself.
5. Limits: if the shopper clears cookies they lose the QR page (the private tracking link still works); two orders with one UTR are refused; the bag is not cleared when the UPI page opens (same as Stripe until payment).
