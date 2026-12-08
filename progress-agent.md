# progress-agent.md: handoff for the next AI agent

*Short brief, 8 December 2026. The detail lives in `PROGRESS.md` (about 190 KB, do not read it all). Where this file and the code disagree, trust the code, then fix both files.*

## 1. The project
SATSUKI is an online store for a live Instagram brand (@satsuki.co, embroidered unstitched salwar suit sets, Kerala). Stack: **Payload CMS 3.91 + Next.js 16.5**, SQLite for now, Stripe Checkout in INR (test mode only), shopper accounts, private order links, CMS-editable wording. **Not ready for real sales yet.**

## 2. Read first, in this order
1. `PROGRESS.md` → "AI agent rules" and "Working rules" at the top.
2. `PROGRESS.md` → **Part Y** (current roadmap and guest-account design), **Part AA** (what still needs coding), **Part AB** (latest change).
3. Only if needed: Part E (payment, UPI, email ideas), Parts M to O (owner decisions on order steps and reminders), Part G (technical reference).

## 3. Rules from the owner (short form)
- Analysis or planning request → give a **plan, no code**. Code only when the owner asks or approves a named task. Features marked "on hold" stay unbuilt until a go-ahead is recorded.
- Work in **small tasks, one at a time**; list them first, wait for the go-ahead, run `tsc --noEmit` after each.
- **Append to `PROGRESS.md`** after every request (new part plus a change-log row). Never rewrite or delete earlier text; mark it superseded.
- Say exactly **what was run and what was not**. Mark nothing done that was not run.
- Deliver **only changed files**, with full paths from the project root (watch the several `page.tsx` and `route.ts`).
- **Ask before assuming** owner decisions; no secrets in the repo or in the notes.
- Shopper-facing wording must be **editable in the CMS** (add to the defaults and to the settings together). Keep a **live-store tone**: no "coming soon" or "notify me".
- Staff-only rules must test the user's **collection** (`isStaff` or `staffOnly` from `src/lib/access.ts`), never just `Boolean(req.user)`, because shoppers can log in.

## 4. Run and test
| Command | Purpose |
| --- | --- |
| `npm run dev` | Store and admin (`/admin`); owner uses port 3001 |
| `npm run build` | Production build |
| `npm run generate:types`, `npm run generate:importmap` | After changing collections, globals or admin components |
| `npm run test:orders` | The 20-test suite (stock, permissions, labels, cron, legacy SQLite upgrade) |
| `npm run orders:expire` | Releases abandoned stock holds (also `/store/cron/expire-orders` with `CRON_SECRET`) |
| `npm run seed`, `npm run seed:variants` | Test data (four pieces with colours) |
Tests ran on Node 24. If the `tsx` CLI fails, use `node --import tsx`. Scripts run with `payload run` need top-level `await` and an explicit `process.exit()`.

Env (`.env`): `PAYLOAD_SECRET`, `DATABASE_URI`, `NEXT_PUBLIC_SITE_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `CRON_SECRET`, optional `ORDER_HOLD_MINUTES` (default 35, allowed 31 to 1440), `ENCRYPTION_KEY` and `ORDER_LINK_SECRET` (accounts and email settings), optional `EMAIL_*`.

## 5. State today
**Done (local checks only):** T1 to T13: colour variants, order-first checkout with stock holds and expiry, four Stripe events, shopper accounts, guest checkout with a private order link (masked personal details), account order pages, email settings (Google account or Resend, encrypted secrets, test box), staff-only rules, SQLite repair script, 20 passing tests, types and build.
**Partly done:** T14. Browser checks passed locally with a simulated payment. **Not run by anyone:** a hosted Stripe test payment, real webhook delivery, a real email arriving, the expiry job on a real schedule, the real hero photo. Use `tests/STAGE-2A.md` and `tests/verify-stripe.mjs`.
**Latest change:** `src/collections/Subscribers.ts` now staff-only (Part AB).

## 6. What to do next
1. **Fix:** the admin "Send test email" button posts to `/store/admin/test-email` but the route is `src/app/store/test-email/route.ts`. Align the paths; check an admin can send and everyone else is refused.
2. Owner finishes T14 (hosted Stripe test, inbox) and switches on a scheduler for `orders:expire`.
3. **Awaiting the owner's approval, do not start unasked:**
   - Stage 2B, T15a to T15c: manual payment confirmation ("Confirmed by" record, staff change to Paid runs the same steps, tests). Open question N4: per-gateway automatic-confirmation switch.
   - Stage 2C, T16 to T20: "finish your order" reminder and Stripe resume.
   - T23 to T32: automatic guest accounts (plus a staff "resend link" action and a filter for accounts never set up). **Seven owner decisions in Part Y must be answered first** (trigger for UPI QR, whether the first email click logs in, fate of old private links, notice wording, link lifetimes, thank-you page button or password box, what a shopper can access before confirming email).
   - Larger modules, not yet split into tasks: the store's own checkout form with delivery fees (Kerala free, fee elsewhere set in the CMS), the admin Payments section (one gateway at a time, method order, encrypted keys), Razorpay, UPI QR with proof and bank-statement matching, status emails with the bell and bulk send, courier links, rate limits.

## 7. Decisions already made (do not reopen)
- Shopper steps: **Order placed, Order processed, Shipped, Delivered** (Packed shows as Order processed). Delivered is set by hand.
- Card payments confirm automatically from Stripe; manual confirm exists as a backup.
- Stock is held at checkout (35 min default) and released when abandoned. **A paid order is never put back automatically.**
- No promised verification time is shown to shoppers; wording never says "pending", "finance" or "verification".
- One online gateway at a time (Stripe or Razorpay); UPI QR listed first by default; keys stored encrypted, write-only, admin only.
- Email through a Google account (App Password) now, Resend optional later. Finance role cannot see email or payment-key settings.
- Courier link list is deferred; courier name, tracking number and optional link are typed on the order.

## 8. Code map and contracts (confirm in the code)
- `src/lib/orderView.ts`: the **only** place an order becomes shopper-visible data; both the account page and the private link page use it. Never read an order record directly in a shopper page.
- `src/lib/secure.ts`: wraps every collection with staff-only rules; `src/lib/access.ts`: `staffOnly`, `adminOnly`, `isStaff`, `isAdmin`, `staffField`.
- `src/lib/inventory.ts`, `src/lib/orderFlow.ts`, `src/lib/order.ts`: stock holds, payment confirmation, expiry, and what happens after an order is created. Checkout is `src/app/store/checkout/route.ts`, webhook `src/app/store/webhook/route.ts`.
- `src/lib/accountText.ts` (account and tracking wording) and `src/lib/site.ts` (site wording) hold the CMS defaults; the settings screens are generated from them.
- Private order link: `/track/<orderNumber>?t=<signed code>`; shopper pages under `/account`; thank-you page `/order-complete?session_id=…`.
- Cart key `${productId}:${variantId}`, storage `satsuki-cart-v2`; colour in the address is `?v=<variantId>`.

## 9. Gotchas
- Staff and shoppers share one cookie (`payload-token`): logging in as one signs out the other in the same browser. Test in a private window.
- Secrets are blanked by an `afterRead` hook; server code reads them with `context: { readSecrets: true }`. Client components must not import `src/lib/site.ts` (it pulls in Payload).
- Existing SQLite databases need the repair script (Parts S to V). Never delete the database or re-seed once real orders exist.
- The current database holds **test data** (four pieces, four colours each); real products, prices, stock and sharp photos (about 1800 px wide) are still to be added.
- The sandbox cannot reach Google Fonts or Stripe; font warnings in the dev log are expected.

## 10. Before you finish any task
Type-check, run `npm run test:orders` if orders or stock were touched, deliver only the changed files, and append the result (what ran, what did not) to `PROGRESS.md`.
