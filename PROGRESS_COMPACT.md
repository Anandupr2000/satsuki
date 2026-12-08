# SATSUKI — AI agent handoff
Updated 2026-12-09 | Latest delivered: T20 | Next: T21 (owner confirms incomplete)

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

## Next: T21, then verify T22
- **T21 incomplete per owner.** Older log says T10a covered it; inspect `src/lib/orderView.ts`, `src/lib/accountText.ts`, account/private tracking pages and expiry flow before changing anything. Ensure automatic expiry displays Cancelled with appropriate reason and contact link, no misleading paid/processing state; stock released once and resume unavailable. Preserve CMS wording and privacy. Test guest and account views, expiry and regression. Do not proceed until validated.
- T22 historically covered by T10a; verify rather than rebuild: Order placed → Order processed → Shipped → Delivered; Packed maps to Order processed. Staff sets Delivered. Fix only missing behaviour.

## T23–T32 — approved, not started
Explicit opt-in (unchecked by default; separate from marketing). Create new account only with consent after successful online payment or UPI proof submission (future gateway hooks). No account on abandoned/failed checkout; no duplicate customer or existing-password overwrite. Password required before access. Email setup proof 24h; browser proof 30min; inline thank-you password form. Before email verification, current purchase only; historical guest orders linked only after mailbox verification. Browser setup never verifies email. Private tracking retained exclusively for guests, including consenting guests until activation; revoke when order becomes account-accessible. Existing accounts use login; never auto-login/reset from return URL. Tracking, email setup, browser setup and pending-order proofs must be purpose-isolated; setup tokens hashed, single-use, atomically consumed; bind customer/order, reject expiry/replay. Do not let an unverified signup take over an existing account.

Execution order (inspect paths first):
- T23: secure email setup token infrastructure + customer setup flags (`orderToken.ts`, `Customers.ts`; separate storage if needed).
- T24: consent-aware customer creation/current order linking (`order.ts`, `customer.ts`).
- T25: password setup page/action (`account/`, `actions/account.ts`).
- T26: receipt `{accountLink}` and guest tracking/account login links (`emailTemplates.ts`).
- T28: CMS-editable bag opt-in (`CartView.tsx`, `site.ts`, `SiteSettings.ts`).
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
