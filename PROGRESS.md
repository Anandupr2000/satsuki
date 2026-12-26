# SATSUKI store: progress log

> **Current handoff · 7 December 2026**  
> T1–T13 are implemented. All 20 regression tests passed locally. T14 still needs a hosted Stripe test payment, genuine webhook forwarding and inbox verification. The owner confirmed the SQLite repair works.  
> [Current roadmap](#current-roadmap) · [Open findings](#open-findings) · [Guest account flow](#guest-account-flow) · [Tasks T23–T32](#guest-account-tasks) · [Owner decisions](#owner-decisions) · [Merge record](#merge-record)
>
> Parts Q–X document delivery and verification. Part Y reconciles the separate planning record with those results. Earlier snapshots remain for traceability. Use Part Y for current priorities and the latest guest-account design.

## AI agent rules (read before doing anything)

These rules come from the owner and apply to every AI agent working on this repository. They sit above everything else in this file.

1. **Analyse before acting.** Read this file and the relevant code first. Trust the code where the two disagree, then correct this file.
2. **Generate code only when it is needed.** If a request is about analysis, requirements, decisions or planning, answer with a plan and write no code. Write or change code only when the owner asks for it or gives a go-ahead for a named module. Features marked "on hold" stay unbuilt until a go-ahead is recorded here.
3. **Keep this file (**`PROGRESS.md`**) up to date on every request, by appending.** Add a new row to the change log and a new dated section for any analysis, plan, decision or build, with every detail that matters: what was checked, what was found, what was decided, what was changed, what was run and what was not. Never rewrite or delete earlier content; mark it superseded and add the correction below it.
4. **Record exactly what was tested.** Say what was run (commands and results) and what was not. Do not mark anything done that was not run.
5. **Deliver only the changed files**, with full paths from the project root, never the whole project.
6. **Ask before assuming.** Where a decision belongs to the owner, list it as an open question and wait.
7. **Code generation rule: break the work into small, individual tasks.** Never build a large module in one go. Split every build into small tasks that each change one thing (one file or one behaviour where possible), list the tasks first, do them one at a time, run the type-check after each, and log each task in the change log with what was run. Wait for the owner's go-ahead on the task list before writing code.

The longer working rules below (numbered 1 to 8 in the next section) still apply as well.

Payload CMS 3 + Next.js 16 store for a live Instagram-based clothing brand (@satsuki.co). Stripe Checkout in INR, SQLite for now.

Status key: ✅ done and confirmed · 🟡 delivered but not yet run or tested · ⬜ not started

---

## Working rules for every agent and contributor

This project is worked on by more than one agent, so these rules keep the work consistent.

1. **Read this file first, update it last.** Update it after every request: add a row to the change log and revise any section that changed. Never delete other people's entries; mark them superseded instead.
2. **The repository is the source of truth.** If this file and the code disagree, trust the code, then fix this file (see Part F for known disagreements).
3. **Deliver only the files that changed**, never the whole project as a zip. Name each file with its full path relative to the project root (the folder that contains `package.json`). Where two files share a name (`page.tsx`, `route.ts`), say which folder each belongs in.
4. **Say what was tested.** Mark work 🟡 until it has been type-checked and run. Write down exactly what was run (Part F) so the next agent does not repeat it or assume more than was proven.
5. **Never put secrets in the repository or in this file.** Keys live in `.env` (or, once built, encrypted in the CMS).
6. **Keep the live-store tone** in every customer-facing string: the store is trading, so no "coming soon", "launching" or "notify me" wording. (Superseded for sold-out pieces on 2026-12-26: the back-in-stock form has a "Notify me" button. See the last part of this file.)
7. **Everything a shopper reads should be editable in the CMS** (Site settings or Home page globals). Add new labels to `SITE_DEFAULTS` in `src/lib/site.ts` and to `SiteSettings.ts` together.
8. **Staff-only checks must test the user's collection, never just that someone is logged in.** From the moment a `customers` login collection exists, `Boolean(req.user)` is also true for shoppers. Use one shared helper (for example `isStaff(req)` that checks `req.user?.collection === 'users'`) in every access rule. See the customer-accounts requirement in Part E.

---

## Part A. Work completed before colour variants

### Step 1. Initial build ✅

- Payload admin at `/admin` for products, orders and subscribers.
- Storefront: home, shop, product page, bag, order-confirmation page.
- Stripe Checkout in rupees, Indian shipping address and phone collected. Prices and stock are read from the database, never from the browser.
- Stripe webhook creates the order and reduces stock; repeat deliveries of the same event are ignored.
- "Join the list" form saves emails to a Subscribers collection.
- Seed script creates the four pieces (Dusty Rose, Mint Green, Powder Blue, Soft Peach) using the photos from the original site. Seed prices (₹2,499) and stock (10) are placeholders.
- Stack: Payload 3 (admin and API in the same Next.js app), SQLite through `@payloadcms/db-sqlite`, `sharp` for image sizes, `stripe` for payments, Lexical rich text.

### Step 2. Dependency conflict ✅

- `npm install` failed (ERESOLVE): Payload 3.91 does not accept Next 15.5.x. Its accepted Next ranges are 15.2.9–15.3.x, 15.3.9–15.4.x, 15.4.11–15.5.0 (exclusive) and 16.3.3 or newer (below 17).
- Moved to Next 16 (`next ^16.3.3`, React `^19.2.0`), with Payload packages pinned to `3.91.0` (`payload`, `@payloadcms/next`, `@payloadcms/db-sqlite`, `@payloadcms/richtext-lexical`). npm resolved Next to 16.5.0 when checked.
- Fallback if a Turbopack error ever appears: `next dev --webpack` / `next build --webpack`. Early Next 16 releases had a known conflict between Payload's webpack setting and Turbopack; it was not reproduced on these versions.
- If `npm install` fails again, delete `node_modules` and `package-lock.json` first.

### Step 3. Seed script bug ✅

- `payload run` exits as soon as a script finishes loading, so the seed did nothing.
- Fixed with top-level `await` in `src/seed.ts`; it now prints a clear error if something fails. Tested: with a local test image all four products were created.
- Rule for every future script run with `payload run`: use top-level `await` and finish with `process.exit(0)`.

### Step 4. Stripe local setup ✅

- Installed the Stripe CLI on Ubuntu (it is a separate program, not an npm package).
- Newer CLI versions need explicit events:
`stripe listen --events checkout.session.completed --forward-to localhost:3001/store/webhook`
- Copy the `whsec_…` secret into `STRIPE_WEBHOOK_SECRET` in `.env`.
- Running on port 3001, so `NEXT_PUBLIC_SITE_URL=http://localhost:3001` (otherwise Stripe sends shoppers back to the wrong address).
- Test card `4242 4242 4242 4242`, any future expiry, any CVC. Declined card: `4000 0000 0000 0002`. Test keys (`sk_test_…`) never move real money.
- Test purchases create real rows in the local database and reduce stock; delete or reset them afterwards.

### Step 5. Redesign to match the original SATSUKI site ✅

- Warm cream and brown palette, Cormorant Garamond for headings, Karla for body text.
- Full-width hero that fades into the page colour, outlined header button, beige email band, logo saved to `public/satsuki-logo.png`.
- Logo download command: `mkdir -p public && curl -o public/satsuki-logo.png "https://satsuki.lovable.app/__l5e/assets-v1/c4e4d5e1-6000-40f1-a65b-f7a7b99d6136/satsuki-logo.png"`
- Source of the original design: `https://satsuki.lovable.app/`.

### Step 6. "Already live" wording pass ✅

- The store is real and trading (it sells through Instagram), so all "coming soon" and "notify me" language was removed.
- Header button became an Instagram link (`https://www.instagram.com/satsuki.co`), hero and footer copy reworded, email section now "New pieces and restocks".
- Hero image switched to the full-resolution upload to fix blurriness (the hero had been stretching an 800px crop). `imageOf(media, 'full')` returns the original file; `'card'` and `'thumb'` return the cropped sizes.
- Footer link style added to the end of `globals.css`: `.footer-link { font-size: 0.95rem; color: var(--brand); text-decoration: underline; text-underline-offset: 4px; }` and `.footer-link:hover { color: var(--brand-dark); }`.
- Instagram cannot be read by automated tools; only the handle `@satsuki.co` is known. No brand copy was taken from it.

### Step 7. Server action for the email form ✅

- `SubscribeForm` posts to a server action at `src/app/actions/Subscribe.ts` (confirmed in the repo) instead of an API route.
- Delete `src/app/store/subscribe/route.ts`; nothing uses it any more.
- The Stripe webhook stays an API route, because Stripe calls it from outside.
- An earlier delivery used `src/actions/subscribe.ts`; the repo uses the path above, so use that one. `SubscribeForm.tsx` must import from the same path.

### Step 8. Everything editable from the CMS ✅

- New globals under a "Content" group: **Site settings** and **Home page**.
- Site settings tabs: Brand (name, logo), SEO, Header (nav links, Bag label, outlined button), Footer (tagline, links), Colours (five theme colours), Store text (shop, product page, bag, after-payment, email sign-up messages).
- Home page tabs: Hero (image, eyebrow, heading, subheading, button), Products section (heading, count, limit, hand-picked products), Email sign-up (show or hide, heading, body, placeholder, button).
- `src/lib/site.ts` merges CMS values with defaults (`SITE_DEFAULTS`, `HOME_DEFAULTS`), so the site never shows blanks. Arrays fall back to the default when empty (the "Shop" nav link and the Instagram footer link come back if all are deleted); the Bag link always shows.
- Theme colours are applied as CSS variables from `layout.tsx` (`--paper`, `--band`, `--ink`, `--muted`, `--brand`). `--field`, `--line` and `--brand-dark` are derived in CSS with `color-mix`, and `.hero-fade` uses `color-mix(in srgb, var(--paper) 85%, transparent)`.
- Fixed in code (not editable): fonts and the order of home-page sections.
- Pages that read CMS data set `export const dynamic = 'force-dynamic'`, so edits show immediately.
- Tested: a global read returned defaults, and an edit to the home page global came back merged correctly.

---

## Part B. Colour variants (this update) 🟡

**Requirement:** each product can have colour variants. Every card shows a round swatch per colour; clicking one swaps the card image. An enlarge icon appears at the card's top right on hover.

### Step 9. Review the existing code ✅

Read the collections, pages, cart, checkout, webhook and CSS to see what depended on a product being a single colour. Findings:

- A product had one `images` list and one `stock` number.
- The cart was keyed by product id only.
- Checkout and webhook assumed one stock number per product.
- Cards were a single `<Link>`, so swatch buttons could not sit inside them.

### Step 10. Data model 🟡

- `Products.ts`: new optional `variants` array. Each row has colour name, swatch hex (validated), its own stock, and its own photos.
- Top-level `images` is no longer required when variants exist. Top-level `stock` hides once variants exist.
- Products without variants behave exactly as before, so the four seeded products keep working.
- `Orders.ts`: each order line now records the colour name.

### Step 11. Shared helper 🟡

`src/lib/variants.ts` turns any product into a list of colour variants (a product with none becomes a single "base" variant). Every page and component uses it, so old and new products are handled the same way. It also falls back to the product's main photos when a variant has none.

**Photo fallback rule (confirmed):** a variant uses its own photos when it has any. If it has none, it uses the product's main photos. This applies to the card image, the enlarge viewer, the product gallery, the bag thumbnail and the Stripe checkout image. The product's main photos are only required when the product has no variants.

### Step 12. UI components 🟡

- `Swatches.tsx`: round buttons, 28px tap target, selected ring, diagonal slash for sold-out colours, plain dot when there is only one colour.
- `ProductCard.tsx`: swaps the card image on click, preloads images on hover, shows the colour name, links to `?v=<variantId>`, and has the hover-reveal enlarge button.
- `Lightbox.tsx`: native `<dialog>` (Esc closes, focus stays inside), prev/next arrows and arrow keys when a colour has several photos.
- `ProductView.tsx`: colour picker, gallery follows the chosen colour, URL updates so a colour can be shared, per-colour stock message.

### Step 13. Pages 🟡

Home, shop and product pages now render these components. The home hero fallback was updated for variants. The product page reads the `?v=` parameter.

### Step 14. Cart, checkout and webhook 🟡

- Cart lines are keyed by product + colour. The storage key is now `satsuki-cart-v2`, so old bags reset once.
- Checkout merges duplicate lines, checks stock for the chosen colour only, and names the Stripe line "Title (Colour)".
- Webhook reads the colour from session metadata (`productId:variantId:quantity`), writes it onto the order, and reduces only that colour's stock. All changes to one product are written in a single update so two colours cannot overwrite each other.

### Step 15. CMS text and CSS 🟡

New editable labels: Colour, Enlarge image, Close, Previous photo, Next photo (Site settings → Store text → Product page). Styles for swatches, enlarge button and lightbox are in `globals.append.css`.

### Step 16. Checks run

- Syntax check of every TypeScript file: passed.
- Full type-check and a browser run of this version: **still to do** (dependencies were not installed where the code was written). This is the main reason the status is 🟡.
- A second, separately built version of the same feature was fully type-checked and runtime-tested; see Part F for what it covered and how it differs.

### Step 17. Variant seed script for UAT 🟡

- New `src/seed-variants.ts`, run with `npm run seed:variants` (add `"seed:variants": "payload run src/seed-variants.ts"` to `package.json` scripts).
- Default mode gives every product one variant per colour in the catalogue (Dusty Rose, Mint Green, Powder Blue, Soft Peach), each using that colour's existing photo and stock. This makes swatch switching, enlarge and per-colour bag lines testable without new uploads.
- `npm run seed:variants -- --own` gives each product only its own colour and photo.
- Known colours use preset hex values; any other colour is sampled from its photo with `sharp`.
- Safe to re-run: products that already have variants are skipped and nothing is deleted.
- `seed.ts` is unchanged, so a fresh `npm run seed` still creates products without variants; run `seed:variants` after it.

### Step 18. Colour picker in the admin 🟡

- New `src/components/admin/ColourField.tsx`: round picker (browser eyedropper where available) plus a hex box, kept in sync. Stored value is still a plain `#rrggbb`, so the storefront, seeds and validation are unchanged.
- Typing a code without `#` is accepted.
- Applied to the variant swatch colour in `Products.ts` and to all five theme colours in `SiteSettings.ts` (page background, section band, main text, secondary text, buttons and accents).
- After placing the files, run `npm run generate:importmap` so Payload can find the new component, then restart `npm run dev`.

### Step 19. In-bag stepper on the product page 🟡

- Problem: after clicking "Add to bag" the button only showed "Added to bag" for a moment, with no way to see or change the quantity.
- `AddToCart.tsx` now reads the bag. Not in bag: the "Add to bag" button. In bag: a − / count / + stepper and a trash icon to remove it.
- It is per colour: switching swatches shows that colour's own state (button or stepper). "+" stops at that colour's stock; "−" at 1 removes the line.
- The remove icon's label reuses the editable "Remove" text from Site settings. The old "Button after adding" text is no longer used.
- Styles are in `globals.in-bag.css`.

### Step 20. Bag link under the add button 🟡

- A link to the bag page ("View bag and checkout (n)") now sits under the add button or the stepper on the product page. It appears whenever the bag has anything in it, including items other than the one being viewed, and `n` is the total item count.
- The label is editable: Site settings → Store text → Product page → "Bag link under the add button".
- Files: `AddToCart.tsx` (replace), `site.ts` and `SiteSettings.ts` (replace; they still include the colour picker and variants labels), and `globals.bag-link.css` (append to the end of `globals.css`).
- The bag page already holds the Checkout button, so this link takes shoppers one click from payment.

---

## Part C. Where to put each file

Paths are relative to the project root, the folder that contains `package.json`.

### C1. Colour variants: new files (create them)

| File | Put it at |
| --- | --- |
| variants.ts | `src/lib/variants.ts` |
| ProductCard.tsx | `src/components/ProductCard.tsx` |
| ProductView.tsx | `src/components/ProductView.tsx` |
| Swatches.tsx | `src/components/Swatches.tsx` |
| Lightbox.tsx | `src/components/Lightbox.tsx` |
| seed-variants.ts | `src/seed-variants.ts` |
| ColourField.tsx | `src/components/admin/ColourField.tsx` |

### C1. Colour variants: replace existing files

| File | Put it at |
| --- | --- |
| Products.ts (includes colour picker) | `src/collections/Products.ts` |
| Orders.ts | `src/collections/Orders.ts` |
| SiteSettings.ts (includes colour picker) | `src/globals/SiteSettings.ts` |
| site.ts | `src/lib/site.ts` |
| AddToCart.tsx (in-bag stepper version) | `src/components/AddToCart.tsx` |
| CartProvider.tsx | `src/components/CartProvider.tsx` |
| CartView.tsx | `src/components/CartView.tsx` |
| page.tsx (home) | `src/app/(frontend)/page.tsx` |
| page.tsx (shop) | `src/app/(frontend)/shop/page.tsx` |
| page.tsx (product) | `src/app/(frontend)/product/[slug]/page.tsx` |
| route.ts (checkout) | `src/app/store/checkout/route.ts` |
| route.ts (webhook) | `src/app/store/webhook/route.ts` |

There are three files called `page.tsx` and two called `route.ts`. Go by the folder, not the file name.

### C2. Files from earlier steps (CMS-editable storefront)

| File | Put it at |
| --- | --- |
| SiteSettings.ts, HomePage.ts | `src/globals/` (new folder) |
| payload.config.ts (registers both globals) | `src/payload.config.ts` |
| site.ts (getSite, getHome, defaults) | `src/lib/site.ts` |
| format.ts (`inr`, `imageOf`, `fill`, `INSTAGRAM_URL`) | `src/lib/format.ts` |
| SiteProvider.tsx, SmartLink.tsx | `src/components/` |
| Header.tsx, SubscribeForm.tsx, AddToCart.tsx, CartView.tsx | `src/components/` |
| Subscribe.ts (server action, path confirmed in the repo) | `src/app/actions/Subscribe.ts` |
| layout.tsx | `src/app/(frontend)/layout.tsx` |
| page.tsx (cart) | `src/app/(frontend)/cart/page.tsx` |
| page.tsx (order complete) | `src/app/(frontend)/order-complete/page.tsx` |
| Delete (replaced by the server action) | `src/app/store/subscribe/route.ts` |
| Logo | `public/satsuki-logo.png` |

`globals.css` edits for CMS colours: replace the `--field`, `--line` and `--brand-dark` lines in `:root` with the `color-mix` versions and change the hard-coded `rgba(248, 240, 231, 0.85)` in `.hero-fade` to `color-mix(in srgb, var(--paper) 85%, transparent)`.

### Troubleshooting: "Can't resolve '../../../components/admin/ColourField'"

The generated import map looks for the file at exactly `src/components/admin/ColourField.tsx`. This error means nothing is there: the `admin` folder is missing, the file was placed one level up in `src/components/`, or the name differs in case (Linux is case-sensitive). Check with `ls src/components/admin/`, move the file if needed, then run `npm run generate:importmap` and restart `npm run dev`.

### Manual edits (in-bag stepper)

Also append `globals.in-bag.css` to the end of `globals.css`, and replace `src/components/AddToCart.tsx` with the new version.

### Manual edits

Open `src/app/(frontend)/globals.css` and paste the contents of `globals.append.css` at the very end. Do not replace the whole file.

In `package.json`, add `"seed:variants": "payload run src/seed-variants.ts"` to `scripts`.

---

## Part D. Run and test checklist

1. Place the files as above.
2. `npm run generate:types` and `npm run generate:importmap`
3. `npm run dev`
4. If the admin errors on the new fields while still on test data: stop the server, delete `satsuki.db`, run `npm run seed`, then `npm run dev` again. Do not do this once real orders exist.
5. Fastest route for UAT: `npm run seed:variants` (see Step 17). Or in `/admin` → Products, add rows under **Colour variants** (name, swatch colour from the picker, stock, photos).
6. Check:
   - [ ] Home and shop cards show one round swatch per colour.
       [ ] Clicking a swatch swaps the card image.
       [ ] The enlarge icon appears at the top right on hover and opens the viewer.
       [ ] On a phone the enlarge icon is always visible.
       [ ] The card link opens the product page with that colour selected.
       [ ] The product page gallery follows the selected colour.
       [ ] Two colours of one product are separate lines in the bag.
       [ ] The "View bag and checkout" link appears under the button or stepper once the bag has an item, and opens the bag page.
       [ ] After clicking Add to bag, the product page shows a − / count / + stepper and a trash icon; the trash icon removes it and the button returns.
       [ ] A test purchase (card 4242…) creates an order showing the colour, and reduces only that colour's stock.
       [ ] Ordering more than a colour's stock is refused.
       [ ] The swatch colour field shows a round picker and hex box, and both stay in sync.
       [ ] Changing a theme colour in Site settings → Colours with the picker updates the storefront.
       [ ] The hero photo is sharp (upload a photo at least 1800px wide in Home page → Hero → Image).
       [ ] The email sign-up form saves an address under Subscribers and shows the CMS success message.

---

## Part E. Known limits and next steps

### Open decisions before building the payment, delivery and email modules

1. ~~Card gateway: Stripe or Razorpay~~ Decided: exactly one online gateway is active at a time, chosen in the CMS (Stripe or Razorpay); Stripe has only been tested in sandbox mode and has no live account, Razorpay is added because it includes UPI, cards and net banking in one payment window. The UPI QR method is listed first by default, and the order of all methods is set in the CMS.
2. ~~Delivery outside Kerala~~ Decided: the delivery fee is entered in the CMS (see "Delivery fee settings" below). The exact model is proposed there and still needs a yes before it is built.
3. ~~Email service and sender address~~ Decided: a Google account will be used (see "Email through a Google account" below). Still needed: whether it is a free Gmail address or a Google Workspace address on the store's own domain, and the sender address.
4. ~~Bank statement sample~~ Deferred by the owner: the sample will be supplied after each module is implemented. The statement-matching module (build phase 3) is built with a CMS column mapping and finalised when the sample arrives; earlier phases do not depend on it.
5. ~~Verification promise time shown to shoppers~~ Decided: no promised time is shown, because it creates friction. Shoppers are told the order state instead, following the financial state as described in the bullets below.
6. Go-ahead to build, and Razorpay test keys when the Razorpay phase starts. **Status: the owner answered "Not yet" to building phase 1 with the proposed delivery model. Nothing in the payment, delivery or email modules is to be built until a go-ahead is recorded here.** Update: the owner later said "yes you can proceed to build" after the accounts, order tracking and email-settings requirements were recorded. That go-ahead was applied to those three (row 41, Part H). Build phase 1 (order-first checkout, delivery fees, payment-method settings, Razorpay) and the UPI QR modules are still on hold until the owner says otherwise.
7. ~~Guest checkout or account required to buy~~ Decided by the owner: guest checkout is allowed. Guest details are recorded on the order, and the order emails carry both a private progress link and a link to create an account (see 'Guest checkout and private progress link' in this section).
8. ~~Login method for customers~~ Decided by the owner: email and password, with a forgot-password flow (a reset link is sent to the shopper's email address). Phone number with a one-time code is out of scope for now.
9. ~~Couriers used for dispatch~~ Deferred by the owner to the next phase, once the existing requirements are completed. The courier list and tracking-link templates are planned then. The UPI QR module does not depend on gateway keys.

- Delivery fee settings from the CMS (decided; model proposed, awaiting a yes): a 'Delivery' section in Site settings (or a Payments and delivery global) with: free delivery in Kerala (on or off); the fee for the rest of India (an amount in ₹, edited in the CMS); an optional 'free delivery above this order value' amount (empty means never free); and an optional per-state fee list that overrides the single amount. The shopper's state comes from the address on the order-first checkout form, so the fee is calculated on the server from the saved order and shown in the order summary before payment; the checkout never trusts a fee sent by the browser. The fee is added as its own line on Stripe and Razorpay and stored on the order (`deliveryFee`). Shopper-facing labels ('Delivery', 'Free delivery in Kerala') are CMS text. Because the state is needed, this fits in build phase 1 as soon as the order-first form exists ⬜
- Email through a Google account (decided; account details pending): order emails (Order received, Payment confirmed, Recheck needed, Rejected or expired, Dispatched, and the internal alert) are sent from a Google account through Payload's email adapter (Nodemailer). Findings (checked online, limits can change without notice): Google no longer allows password-only SMTP; use either an App Password (needs 2-Step Verification on the account) or OAuth2. A paid Google Workspace account can send up to 2,000 messages a day (Google's own help page); a free Gmail account is limited to about 500 recipients a day, and some third-party sources say about 100 a day over SMTP (not confirmed by Google). The Nodemailer guide notes that Gmail is quick to set up but not recommended for heavy production use. These limits are far above this store's order volume, but the bulk 'Send all pending alerts' action must send in small batches. A sender on the store's own domain (Workspace) gives better delivery and lets the domain be set up with the DNS records for signing mail; a plain `@gmail.com` sender works but is more likely to land in spam. Planned settings: `EMAIL_USER` and `EMAIL_APP_PASSWORD` in `.env` (or secrets stored encrypted in the CMS as described below), sender name 'SATSUKI', reply-to address, and a CMS switch per email. If the email setup is missing or fails, the order is still saved and the admin shows a failed-send flag; the WhatsApp link stays available. Needed from the owner: free Gmail or Workspace, and the sender address. The CMS settings, the optional Resend provider and the daily-limit safeguard are in the 'Email settings in the CMS' bullet below ⬜
- Bank statement timing (decided): the owner will provide a sample statement (personal data blanked) after each module is implemented. Until then the matching module uses a generic, CMS-editable column mapping and is not final ⬜
- Test data now gives every product all four colours (Step 17, confirmed in the repo). For real use, one product with its own colours is the intended model: create each real product with its colours in the admin. A merge script (four products into one) was written only in Build B and is not in the repo; build it against Build A if wanted ⬜
- Optional: one-click preset colour chips under the picker ⬜
- Stripe metadata allows 500 characters, about 15 colour lines per order ⬜
- Before real sales: set real prices and stock, move to Postgres and cloud image storage, add shipping charges, GST and order emails ⬜
- UPI-first checkout would mean switching to Razorpay. Compared in change-log row 12: card fees are about the same (about 2% plus GST); the deciding factors are UPI support, whether a live Stripe India account can be activated, and the rewrite of `checkout/route.ts` and `webhook/route.ts` (the bag, product pages and admin would not change). Decision pending ⬜
- Pricing and free delivery: because the Instagram/WhatsApp sales carry no gateway fee, online prices need to rise to keep the same take-home. Formula: online price = (target take-home + delivery cost per order) ÷ (1 − 0.0236), where 0.0236 is 2% plus 18% GST on the fee. Example: ₹2,499 take-home needs about ₹2,559 online. Free delivery is a promised feature, but the checkout currently accepts any address in India, so delivery area is an open decision ⬜
- Delivery scope clarified: Instagram sales are Kerala only (free delivery); the website sells across India. Options for outside Kerala: (a) free everywhere with the courier cost built into the price, (b) free in Kerala and a flat fee elsewhere, (c) free in Kerala and free elsewhere above an order value. Stripe's hosted page does not choose a shipping rate by state on its own, so (b) and (c) mean asking for state or pincode on the bag page first; Razorpay would let the store collect the address itself. This also feeds the Stripe vs Razorpay decision ⬜
- UPI QR option at checkout (proposal, not built): a direct UPI payment avoids the gateway's 2% plus GST, but since 15 Oct 2026 a 0.4% MDR (cap ₹300) applies to UPI merchant payments above ₹2,000 unless the merchant qualifies as a small P2PM merchant (up to ₹1 lakh a month through UPI QR). A static QR cannot confirm payment automatically, so orders would be 'awaiting verification' until the owner checks the bank. No public way to read a UPI ID's or QR's remaining limit: the standard ₹1 lakh a day, about 20 payments, applies to the payer. Proposed design: UPI IDs in the CMS with priority, on/off switch and an own daily cap, a per-order dynamic QR with amount and order number, automatic fallback to the next ID, and UTR entry by the customer. Pending a go-ahead ⬜
- Checkout flow with the UPI QR option (confirmed): the store's own checkout form collects name, phone, email and delivery address first (needed anyway, because a QR payment has no gateway page to collect them); the shopper then pays by QR and submits the UTR (optional screenshot as support only); the owner verifies in the bank or UPI app and marks the order paid. The QR option is switched on or off in the CMS and can sit beside the gateway option ⬜
- Order payment record (requirement): every order stores how it was paid and the proof. Common fields: payment method (card gateway or UPI QR), payment status (awaiting payment, awaiting verification, paid, rejected, expired, refunded), amount expected, amount received, currency, paid-at time. Gateway orders also store the gateway name, gateway order or session id, gateway payment id, the event id (to ignore repeat deliveries), and the full gateway response as read-only JSON visible only to admin users. UPI QR orders also store the UTR (unique), the UPI account used, the optional screenshot, and who verified it and when. No card numbers are ever stored. Needs a change to `Orders.ts`, the webhook route and the new checkout form ⬜
- UTR verification and screenshot rule (requirement): the site can only check a UTR's format (12 digits) and uniqueness by itself; confirming that the money arrived needs a match against the bank record. Rule: verified (UTR and exact amount found in the bank record) means the screenshot is optional; not verified means the screenshot becomes mandatory. Because verification happens after the shopper submits, the flow is: UTR submitted, status Awaiting verification; if there is no match within a set time or the owner presses 'Could not verify', status becomes Screenshot required and the shopper is asked to upload one from an order link (and notified by email or WhatsApp); the owner then rechecks the bank with the screenshot as a lead, and marks Paid or Rejected. A screenshot never marks an order paid on its own. Verification source to decide: manual by the owner, or a bank statement CSV import that matches UTR and amount automatically; a gateway QR with webhooks is the only fully automatic option and carries a fee ⬜
- Bank statement upload and late-credit handling (requirement): an admin-only 'Bank statements' upload (CSV or Excel first; PDF only if the bank's PDF is text-based). Each bank's column layout is mapped once in the CMS (date, narration, credit amount); the 12-digit UTR is read out of the narration. Only the credit lines are kept (date, amount, narration, UTR, matched order), and the raw file can be deleted after parsing because it holds sensitive data. Re-uploading overlapping statements must not create duplicates. Matching runs on every upload and whenever a shopper submits a UTR: UTR and exact amount match means Paid; UTR found with a different amount is flagged 'Amount mismatch'; amount match without a UTR match is listed as a 'Possible match' for the owner. Because UPI credits can arrive late, a missing match is not a failure: the order moves to 'More details requested' (shopper gives payer name or UPI ID as shown in their app, payment time and amount, and uploads a screenshot), then 'Under review', and is rechecked on each new statement upload until it is Paid, Rejected or Expired after a CMS-set window. Decision: screenshots are stored but not parsed (text recognition would add cost). When the QR is an uploaded static image, the payer types the amount and nothing links the payment to the order, so proof is always collected at submission instead of only after a failed match: UTR, payer name or UPI ID as shown in the shopper's app, payment date and time, amount paid, and a screenshot, all mandatory. A CMS setting 'Proof required: always / only if not verified' controls this, defaulting to always for the uploaded-QR mode. The statement upload still runs on every upload: UTR and amount matching the order total gives a one-click or automatic Paid, and the typed details (amount, time window, payer name) are used to suggest possible matches. The admin order view shows the typed details beside the screenshot for manual comparison, and flags an amount that differs from the order total. Screenshots go into a separate private collection (admin-only read; the existing Media collection is publicly readable and must not be used), with image-type and size limits and a CMS-set retention period after verification ⬜
- Customer messages after payment is recorded (requirement): once proof is submitted, the confirmation page tells the shopper they are done, can leave, and will be emailed after the finance team verifies the payment; it shows the order number, summary and a WhatsApp or Instagram contact link (no promised verification time: decided, because a promised time creates friction). Emails (all subjects and bodies editable in the CMS with placeholders such as name, order number and total): (1) Order received, sent immediately for every order, gateway or UPI; (2) Payment confirmed; (3) Recheck needed, sent when an order moves to More details requested, Under review or Amount mismatch, saying a recheck is necessary, that this is often only a delayed bank credit, and that the team will reach out; (4) Rejected or expired, with how to get in touch and what happens if money was debited; (5) optional Dispatched with courier tracking. An internal email alerts the finance team to every order awaiting verification. Each email is sent once per status change (sent flags stored on the order); a failed send never blocks the order, is flagged in the admin, and can be resent. A secure order-status link (random token, no login) shows the same status online. Needs an email provider (SMTP from a business mailbox or a transactional email service) and a sender address on the store's own domain set up with SPF and DKIM so mail does not land in spam ⬜
- Verification is the normal state for UPI QR orders (decision): since a QR payment is never confirmed in real time, 'Awaiting verification' is the expected status for almost every QR order and is worded as routine ('we will email you as soon as your payment is confirmed'), with no promised time, not as a problem. The 'Recheck needed' status and email are reserved for real exceptions: the amount differs from the order total, the UTR is a duplicate, or no match was found even after a bank statement that covers the payment time was uploaded. Each statement upload stores the date range it covers, and an order is only flagged 'not found' once such a statement exists. Verification speed therefore depends on how often the finance team uploads a statement (suggested: once or twice a day); no time is promised to shoppers, so the routine can change without changing any message ⬜
- Customer message tone (decision): messages must not leave shoppers waiting or worried. Principles: lead with 'Your order is placed' (true, since the order and payment details are recorded); say plainly that nothing more is needed from them; describe the payment check as a routine background step with no promised time (for example 'we'll email you as soon as your payment is confirmed'), and keep the progress line so they can see where the order is, rather than an open-ended wait; avoid internal wording such as 'finance team', 'verification' and 'pending'; show a simple progress line (Order placed, Payment check, Packing, On the way); state that they will only be contacted if help is needed; always show a WhatsApp contact. Do not claim 'payment confirmed' before it is. The Recheck needed email stays reassuring ('your order is safe with us') and says the team will message them, usually on WhatsApp. All default wording is editable in the CMS ⬜
- Manual customer alerts with a bell (requirement): the emails that follow the finance check (Payment confirmed, Recheck needed, Rejected or expired, Dispatched) are sent by a person, not automatically. Each order in the admin list and on its detail page has a bell button that sends the email matching the order's current status. The bell has three looks: grey (nothing to send), highlighted with a badge (status changed since the last alert, so an alert is waiting), and ticked with the date (sent). Clicking opens a short confirmation showing the template, the recipient and the subject, then sends; if that status was already alerted, the confirmation says so and asks to resend. Orders keep a log (status, template, time, sent by, success or error), and a failed send shows the error. The orders list has a bulk 'Send alerts' action and a counter of alerts waiting, for the moment many orders turn Paid after a statement upload. CMS setting per email: send automatically or manually; defaults: Order received automatic (it is the instant reassurance and involves no finance step), the others manual. Only users with a finance or admin role can send. If a customer has no email, the bell is replaced by a 'Message on WhatsApp' link with the wording filled in. Until an email provider is set up, the WhatsApp link is the only option ⬜
- One-trigger bulk alerts (requirement): a 'Send all pending alerts' button on the orders list (with a count of waiting alerts) sends each order the email that matches its own stage. It first shows a preview, not a send: the number of emails per stage (for example Payment confirmed, Recheck needed), the recipients, and the orders skipped with the reason (no email address, same stage already alerted, Awaiting verification, which needs no alert). Stages can be unticked in the preview, or the action can be run on selected orders only. After confirming, emails go out in small batches with a progress bar and a short pause between batches to respect the email provider's limits; each order's result is logged and failures can be retried one by one. A batch record keeps who ran it, when, counts and errors. Only one batch can run at a time and every order is protected by its own sent flag, so a double click cannot send duplicates. CMS setting per email: 'Include in bulk send'; confirmed defaults: Payment confirmed, Dispatched and Recheck needed included, Rejected or expired excluded so those are always sent one by one. Finance or admin role required ⬜
- Payment methods setup in the CMS (decided): a 'Payments' section with (a) a single-choice 'Online gateway' selector (None, Stripe or Razorpay), so only one gateway is offered to shoppers at any time; (b) the UPI QR switch and its accounts; (c) a drag-to-reorder list of the payment methods, with UPI QR first by default and the gateway second, and an editable label, short description and optional badge for each (for example 'Cards, UPI and net banking'); (d) a read-only status showing whether the selected gateway's keys are present and whether they are test keys, with a warning banner in the admin while test keys are in use (secret values are never shown). A method is hidden from the checkout automatically when it is switched off, its keys are missing, or no UPI account is available (switched off or daily cap reached); if nothing is available, shoppers see a short message with the WhatsApp link. The server re-checks the chosen method on every checkout, so a hidden method cannot be used. Webhook endpoints for both Stripe and Razorpay stay active even when one is not selected, so a payment started before a switch is still recorded. Each order stores which provider took the payment ⬜
- Gateway configuration from the CMS, admin role only (decided): each provider has its own settings group in the Payments section, visible and editable only by users with the admin role (finance users do not see it). Stripe: test or live mode, publishable key, secret key, webhook signing secret. Razorpay: key id, key secret, webhook secret, payment window options (shop name, logo, theme colour with the colour picker). Each provider also shows its webhook address as read-only text to paste into the provider's dashboard, and a 'Test connection' button that makes a harmless call to confirm the keys work. Secret fields are write-only: saved values are never sent back to the browser or exposed through the API (the field shows only 'Saved' and the date saved, no characters of the value), leaving a field blank keeps the existing value, and entering a new value replaces it. Secrets are encrypted before they are stored, using one master key `ENCRYPTION_KEY` that stays in `.env`; if the CMS has no key for a provider, the matching `.env` values are used as a fallback. Every change to this section is logged (who and when, never the values). Switching test to live needs a confirmation. Saved changes apply without redeploying. The database file holds encrypted keys and customer data, so it must not be shared or committed to version control ⬜
- Secret handling rules (decided, one-way flow): secrets travel browser to server to database only, never back. Technical rules: (1) encrypt each secret with AES-256-GCM, a fresh random IV per value, key from `ENCRYPTION_KEY` (32 bytes) in `.env`, stored with a version prefix so the key can be rotated; (2) encryption happens in a server-side before-save hook, and the plain value is dropped immediately; (3) secret fields have read access switched off, so neither the admin screen nor the REST or GraphQL APIs ever return them, including in the response to a save; the screen shows a separate computed 'Saved' flag; (4) decryption lives in one server-only module (marked so it can never be bundled for the browser) and is called only at the moment a gateway call or webhook check needs the key; (5) plain values are never logged, never put in error messages, never stored in drafts or version history; (6) 'Test connection' runs on the server and returns only success or failure. Not secret by design, and therefore sent to the browser: Stripe's publishable key and Razorpay's key id, which the payment window needs. Limits: the server holds the plain value briefly in memory while using it, and anyone who gets both the database and `ENCRYPTION_KEY` can read the secrets, so keep the key out of backups and the database folder ⬜
- Unified checkout and payment providers (architecture, decided): one store-owned checkout form collects name, phone, email and delivery address for every payment method. The order is created first with status Awaiting payment (so address, delivery fee and totals are fixed and stock is checked), then the shopper picks an enabled method: Stripe (existing, moved to take the address from the order), Razorpay (Orders API plus its payment window; payment signature checked on the server with HMAC; webhook for order paid events; amounts in paise; keys `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and the public key id, kept in `.env` only), or UPI QR. Webhooks and the UPI verification update the existing order instead of creating it, and stock is reduced when the order becomes Paid. Every provider writes to the same order payment record. Suggested build order: (1) order-first checkout form, CMS payment-method toggles, Stripe refactor, Razorpay in test mode; (2) UPI QR with proof, private screenshots and admin verification; (3) bank statement upload and matching; (4) emails: automatic Order received, bell, bulk send; (5) delivery rules by state ⬜
- UPI QR payment verification (design): the website cannot see a direct UPI payment, so verification is manual. Order status flow: Awaiting payment, then Awaiting verification once the customer submits the 12-digit UTR, then Paid (marked by the owner after matching UTR and exact amount in the bank or UPI app), or Rejected or Expired. Rules: expected amount shown to the owner in the admin; duplicate UTRs refused; screenshots never treated as proof; stock held while awaiting and released on expiry; nothing dispatched until Paid. Optional: add paise to make each pending amount unique for easier matching (needs the customer to be told). At higher volume, a gateway or bank API is the only way to confirm automatically ⬜
- UPI QR account type (requirement): the first QR will be a personal UPI ID, so the CMS must let each UPI account be marked Personal or Merchant, and the code must behave accordingly once the payment decision is final. Planned differences: admin-only warning on Personal accounts; a lower default daily cap on Personal (editable); optional shopper-facing line explaining the payee name shown in UPI apps; per-order QR with amount for both types, with fallback to the static image if an app rejects a pre-filled amount on a personal ID; a running monthly total of QR receipts, with a warning near ₹1 lakh (the small-merchant threshold). Third-party sources advise against using personal IDs for business sales and mention possible suspension; the account type should be switchable without code changes ⬜
- Payment fees: Stripe's fee is taken from the merchant's payout, not added to what the customer pays (published India rates: 2% for cards issued in India, 3% for cards issued outside India, plus GST on the fee; confirm the rate on the live account's pricing page). The checkout charges exactly the bag total; shipping and GST are not added yet. Compared with the previous Shopify store: Shopify India adds a plan-based third-party transaction fee (2% Basic, 1% Grow, 0.6% Advanced) on top of the gateway fee; this store has no platform transaction fee. Worked example for a ₹2,499 piece at 2% + 18% GST on the fee: customer pays ₹2,499, merchant receives about ₹2,440 (about ₹2,390 on Shopify Basic) ⬜
- Customer accounts and order status page (requirement, recorded; build on hold at the owner's instruction): every shopper has an account with login and can follow each order's progress. Owner's answers: customers with an account log in; guests who do not create an account get a private progress link instead (see the guest checkout bullet below); the page shows progress steps, items and total, delivery address, and courier name, tracking number and link. Design to follow when building:
  - **Accounts.** A new login collection `customers`, separate from the staff `users` collection (staff keep `/admin`; customers never reach it). Pages: `/account/login`, `/account/register`, `/account` (list of the shopper's orders, newest first) and `/account/orders/<orderNumber>` (one order). A header link to the account (label editable in the CMS). Failed-login lockout and a session length set in the collection settings. All text on these pages is editable in the CMS (a new 'Account text' group in Site settings).
  - **Security (mandatory).** Today several access rules only check that someone is logged in (`Boolean(req.user)` on Orders and Subscribers, and 'any logged-in user can read draft products'). Once shoppers can log in, those rules would let a shopper read every order and every subscriber through the API. All of them must be changed to a shared staff check (rule 8 at the top) before the `customers` collection is added. Orders get a narrow read rule for customers: only orders whose `customer` is the logged-in customer. Internal fields are staff-only at field level and are never sent to customers: gateway response, UTR and verification notes, uploaded proof, who verified, internal notes, the Stripe session id and bank statement matches.
  - **Linking orders to accounts.** Orders get a `customer` relationship. A logged-in shopper's order is linked at checkout. A guest order is linked later, only when the shopper's email has been verified (so nobody can claim someone else's orders by typing their address). Existing test orders are not migrated.
  - **Progress steps and wording.** The page shows a simple line: Order placed, Payment confirmed, Packing, On the way, Delivered, each with its date once reached. It follows the financial state described elsewhere in this file: 'Awaiting verification' shows as 'Order placed' with a short reassuring note and no promised time; 'Recheck needed' shows a reassuring line ('your order is safe with us, we'll message you'); Cancelled, Refunded and Rejected or Expired are shown clearly with a contact link. Internal wording ('finance', 'verification', 'pending') is never shown. Step labels and notes are CMS text. Orders keep a status history (status, date and time, changed by); the customer only sees the date.
  - **Items, total and address.** Items with colour, quantity and price, delivery fee (once delivery is built) and total, and the delivery address as entered at checkout.
  - **Courier.** Orders get `courierName`, `trackingNumber` (exists today), an optional `trackingUrl` and `dispatchedAt`. A CMS list of couriers (name and a tracking-link template such as `https://example/track/{number}`) builds the link automatically; a pasted full URL on the order overrides it. If no link is available, the page shows the courier name and number to copy.
  - **Emails and links.** The status emails (phase 4) include a 'View your order' link. For a shopper who has an account it opens `/account/orders/<orderNumber>` and asks for login; for a guest it opens the private progress page described in the guest checkout bullet, together with a link to create an account. The post-payment confirmation page shows the right link for the shopper.
  - **Depends on.** The `customer` link and the address on the order depend on build phase 1 (order-first checkout). Password reset and email verification depend on the Google email set-up (phase 4); until then only email and password login without verification or reset can be offered. The security change and the page itself can be built before the payment modules, using the current order statuses (paid, packed, shipped, delivered, cancelled, refunded), when the owner gives the go-ahead.
  - **Courier timing (owner's instruction).** Planning the courier list and tracking-link templates waits for the next phase. The first version of the order page only shows the courier name and tracking number typed on the order, and the link is added in that later phase.
  - **Only their own data.** Shoppers see only their own orders and details, enforced on the server by the access rules above, not just hidden in the page. Acceptance checks: customer A opening customer B's order address gets a 'not found' page (not 'forbidden'); the orders API called by A returns only A's orders; a customer cannot read Subscribers, Users, draft products or other customers; a customer cannot open `/admin`; a customer can read and edit only their own account record.
  - **Build status:** go-ahead received and a first build delivered 🟡 (Part H). Not built yet: the courier list with tracking-link templates (deferred by the owner), the order-first checkout form, and the manual alert bell and bulk send ⬜
- Guest checkout and private progress link (decided, both confirmations answered): shoppers can buy without an account.
  - **Recorded in the database.** A guest's name, email, phone and delivery address are saved on the order (that is the record), with `customerType` = guest and no `customer` link. Nothing else is stored about them and they are not added to the Subscribers list unless they tick an opt-in box (the account invitation is part of the order email and is not marketing). A retention period for guest data is set later.
  - **Private progress page.** Every order, guest or not, has a link `/track/<orderNumber>?t=<token>` that shows the same progress page as the account area, with no login. The token is a signed code (HMAC with a server secret, `ORDER_LINK_SECRET`, plus a per-order `linkVersion`), so it is not guessable, needs nothing extra stored, can be rebuilt whenever an email is sent later (the bell and bulk sends need this), and an order's link can be cancelled by raising its version. A wrong token gives the same 'not found' page as a wrong order number. The page is marked no-index and no-cache and sends no referrer. Staff can copy or re-send the link from the order in the admin.
  - **One safe view for both pages.** The account page and the private link page both render from one function that turns an order into a customer-safe view (progress steps, items, total, delivery fee, address, courier, dates). Internal fields can never reach either page, because neither reads the order record directly.
  - **Masking on the private link page (confirmed by the owner: some parts are masked).** The link page shows the order's contents and progress in full, but hides part of the personal details, because a link can be forwarded. Default rules: street line and second address line shown only as their first few characters followed by dots; phone number shows only its last two digits; email shows only the first letter and the domain; name shows first name and the initial of the last name; town, state and pincode are shown in full. The logged-in account page shows everything in full. A CMS switch 'Mask personal details on the private link page' (default on) controls this, and the masking is done in the shared safe-view function so it cannot be skipped by one page.
  - **Linking earlier guest orders (confirmed by the owner).** Creating an account from an emailed link links all earlier guest orders with the same email address, because the link proves control of that mailbox.
  - **Create-account link in the email.** Every order email to a guest includes 'Create an account to see all your orders in one place', linking to `/account/register?order=<orderNumber>&t=<token>`. The form is pre-filled with the name and email from the order (email not editable) and asks only for a password. Because the token proves the person received that email, an account created this way counts as verified and is linked to that order and to every other guest order with the same email. If an account already exists for that email, the link goes to login instead and links the order after login. A shopper who registers on the site without that link goes through the normal email verification before any guest orders are linked.
  - **Confirmation page after payment.** Shows the order number and the private progress link (with copy and share-on-WhatsApp buttons, so it works even before email is set up) and a short, optional 'create an account' block. The email carries the same two links. With the current Stripe flow the page needs the Stripe session id in its return address and may need to wait a moment for the webhook to create the order; with the new checkout (phase 1) the order exists before payment, so the link is available immediately.
  - **Depends on:** the email settings (the links go by email), build phase 1 for the order-first details, and the customers collection for the account link. The progress page itself can be built earlier using the current statuses ⬜
- Customer login and forgot password (decided): email and password only. Registration collects name, email, phone (optional) and password. A 'Forgot password' link asks for the email address and always shows the same message whether or not an account exists (so addresses cannot be discovered); if one exists, an email with a one-time reset link goes out. The link opens a storefront page (`/account/forgot-password`, `/account/reset-password?token=…`), not the admin screen, and the link expires after a short time (set explicitly, default one hour) and works once; after a reset, other sessions are signed out. Reset and registration emails are customer emails, so their subject and body are editable in the CMS (with the link placeholder) and they are never sent when no email provider is configured; the page then says so and shows the WhatsApp contact. A registration verification email (same sender) is used to confirm the address; an unverified account can log in and view orders it created while logged in, but guest orders are linked only after the email is verified. Failed-login lockout is on. Depends on the email settings below, so that module comes first ⬜
- Email settings in the CMS, admin role only (requirement): a 'Email' section for choosing how the store sends mail, with the secret handling rules above (encrypted, write-only, never returned by the API; `.env` values as fallback). Planned fields:
  - **Provider selector (one active at a time):** None, Google account (default), or Resend. Resend is optional and for future use: its fields exist but do nothing until it is selected, and no Resend account is needed now.
  - **Sender (shared):** sender name (SATSUKI), sender email address, reply-to address.
  - **Google account:** the account address, sign-in method (App Password, or OAuth2 as a later option), the App Password (secret, write-only). A short on-screen guide: turn on 2-Step Verification, create an App Password for Mail, paste it here. Free Gmail or Workspace is recorded here, since it changes the daily limit.
  - **Resend:** API key (secret, write-only) and a reminder that the sending domain must be verified in Resend before use.
  - **Safeguards:** an editable 'daily send limit' (default below the account's real limit, since Google's limits differ by account type and can change); a count of emails sent in the last 24 hours with a warning near the limit; bulk sends pause and carry on later instead of failing when the limit is near.
  - **Check it works:** a 'Test connection' button, a 'Send a test email to…' box, and a read-only status (provider in use, last successful send, last error with no secret in it).
  - **How it plugs in:** one small email adapter in the code picks the provider from these settings at send time (briefly cached), so changing provider needs no redeploy. Every email in this file (status alerts, customer reset and verification, internal finance alert) goes through it. A failed send never blocks an order and is flagged in the admin.
  - **Recommended order when building:** (1) fix the staff-only access rules; (2) email settings and test send; (3) customers collection with login, register, forgot and reset pages; (4) account order list and order page; (5) linking orders to accounts. All on hold until the owner gives the go-ahead ⬜
- Product photos should be uploaded at 1800px wide or more for a sharp hero and gallery ⬜

---

## Part F. Reconciliation and verification record

### F1. Two builds of the colour-variants feature exist

The feature was built twice, in separate sessions. The notes in Part B describe **Build A**. A second build, **Build B**, was delivered and tested in another session.

**Resolved: the repository uses Build A.** Confirmed by the product page links (`/product/dusty-rose?v=<variantId>`, changing as the colour is chosen on the product page) and by the seed script, which has given all four products four colour variants as test data. **Build B is reference only; do not mix its files into the repo.** Its ideas may be reused only after being rewritten to match Build A (for example `applyOrderToStock` grouping, or the merge seed). The table stays so nobody mixes the two by accident.

| Item | Build A (Part B) | Build B |
| --- | --- | --- |
| Swatch UI | `Swatches.tsx` shared by card and product page | Swatch buttons written inline in `ProductCard.tsx` and `ProductView.tsx` |
| Enlarge icon | Inside `ProductCard.tsx` | Separate `EnlargeIcon.tsx` |
| Lightbox | `Lightbox.tsx`, native `<dialog>` | `Lightbox.tsx`, native `<dialog>`; `showModal()` only, no close in cleanup (avoids a React StrictMode double-run closing it) |
| Colour in the URL | `?v=<variantId>` | `?variant=<variantId>`, updated with `history.replaceState` on the product page |
| Hex field in admin | `ColourField.tsx` picker plus hex box | Plain text field with hex validation (no picker yet) |
| Variant with no photos | Falls back to the product's main photos | Uses only its own photos; the variant's own `images` are required |
| Seed for variants | `seed-variants.ts` gives every product all four colours (`--own` for one each) | `seed-variants.ts` merges the four products into one "Floral Embroidered Suit Set" and sets the originals to Draft |
| Stripe line name | "Title (Colour)" | "Title — Colour" |
| Stock reduction | Inside the webhook | `src/lib/inventory.ts` → `applyOrderToStock(payload, lines)`, called by the webhook |
| In-bag stepper and bag link | Yes (Steps 19 and 20) | Not included; `AddToCart.tsx` is the simple button |
| `fill()` helper ("Only {n} left") | Not recorded | Lives in `src/lib/format.ts` (not in `site.ts`, because client components must not import the Payload-backed `site.ts`) |
| Extra CMS labels | Colour, Enlarge image, Close, Previous photo, Next photo, bag link | Colour, Enlarge image, Close, Previous image, Next image (Site settings → Store text → "Product cards and photos") |

Things the code must keep agreeing on (check these if something breaks):

- The query-string name used by the card link and read by the product page: `v` (Build A, confirmed).
- The cart storage key `satsuki-cart-v2` and line key `${productId}:${variantId}`.
- The checkout request body and the webhook metadata format in Part G.
- `globals.css` should contain each appended block once only (variants, in-bag, bag-link).

### F2. Verification record

Only what was actually run is listed. Everything else is untested.

**Run in a Linux sandbox (Node, Payload 3.91.0, Next 16.5.0, SQLite). The colour-variant checks below ran on Build B code, so they do NOT prove that the repo's Build A code works:**

- `npm install` with the pinned versions: succeeded with no peer-dependency errors.
- `npm run generate:importmap`: succeeded.
- `npm run generate:types` and `npx tsc --noEmit` on the CMS-editable storefront and again on Build B: no type errors.
- `payload run` seed: the original seed exited silently before the fix; after the fix it created all four products (tested with a local image because the sandbox cannot reach `satsuki.lovable.app`).
- CMS globals: defaults returned for an unsaved global; an edit to the Home page global (heading and a hidden section) was read back merged with defaults.
- Build B data and stock logic: four single-colour products were created; the merge seed produced one product with four colours (hex values `#c58a9b`, `#9dc3b0`, `#9cc0e0`, `#e9a99a`) and set the originals to Draft; `toCard()` returned the correct card data; `applyOrderToStock` with three lines (Dusty Rose ×2, Mint Green ×1, Dusty Rose ×1) left Dusty Rose 10 → 7, Mint Green 4 → 3, the other two unchanged; the published list contained only the merged product.

**Not run by anyone yet (do these before relying on the feature):**

- Any browser rendering: hover reveal of the enlarge icon, swatch switching, lightbox, product page colour picker, mobile layout.
- A full Stripe test payment through the checkout route and webhook signature path, with colours.
- `ColourField.tsx`, the in-bag stepper, the bag link and Build A's `Swatches.tsx` (written but not executed).
- `next build` for production.
- The Razorpay, UPI QR, bank statement, email and bell/bulk-send work in Part E (none of it is built).

### F3. Items checked in the repository

- ✅ Colour variant version in the repo: Build A (`?v=<variantId>` in product links).
- ✅ Email server action path: `src/app/actions/Subscribe.ts`.
- ✅ `seed:variants` exists and gives all four products four colours (test data). It was run, so the current database holds that test data.
- ✅ Home page behaviour (confirmed as intended): clicking a swatch on a card swaps the image in place and does not change the page address. The address only carries `?v=<variantId>` on the product page, and the card's link opens the product page with that colour selected.
- ✅ `src/app/store/subscribe/route.ts` is deleted (confirmed by the owner).
- ✅ `public/satsuki-logo.png` exists (confirmed).
- ✅ Each appended CSS block (variants, in-bag, bag-link) appears once in `globals.css` (confirmed).

No open repository questions remain.

### F4. Current state of the data

- All four products (Dusty Rose, Mint Green, Powder Blue, Soft Peach) currently carry four colour variants each, so the shop shows four cards that each offer the same four colours. This is test data for checking swatches, enlarge and per-colour bag lines.
- Before real sales: replace it with real products, prices, stock and photos. Running `npm run seed` after deleting `satsuki.db` restores the plain four products; do this only while no real orders exist.

---

## Part G. Technical reference (for agents)

Written from the code delivered so far. Confirm against the repository before depending on a detail.

### G1. Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the store and admin (port 3000, or `-p 3001`) |
| `npm run build` / `npm run start` | Production build and run |
| `npm run generate:types` | Regenerate `src/payload-types.ts` after changing collections or globals |
| `npm run generate:importmap` | Regenerate the admin import map after adding admin components (such as `ColourField`) |
| `npm run seed` | Create the four starter products from the original site's photos |
| `npm run seed:variants` | Create colour variants (behaviour depends on the build, see F1) |

### G2. Environment variables (`.env`)

| Variable | Notes |
| --- | --- |
| `PAYLOAD_SECRET` | Long random string |
| `DATABASE_URI` | `file:./satsuki.db` for SQLite |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3001` locally; the real domain in production |
| `STRIPE_SECRET_KEY` | `sk_test_…` while testing |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from `stripe listen` |
| `EMAIL_USER`, `EMAIL_APP_PASSWORD` | Planned fallback for the Google account when the CMS has no saved email settings |
| `RESEND_API_KEY` | Planned, optional (future Resend provider) |
| `ORDER_LINK_SECRET` | Used now: signs private order-progress links and email confirmation links; falls back to `PAYLOAD_SECRET` if empty |
| `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_SECURE` | Optional, testing only: point the Google provider at another SMTP server (defaults: smtp.gmail.com, 465, true) |
| `ENCRYPTION_KEY` | Used now: 32-byte key (64 hex characters) that encrypts the email App Password and Resend key stored in the CMS; will also protect gateway keys later |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Planned (Part E) |

### G3. Collections

- **Users**: admin logins (auth enabled). Planned roles: admin, finance.
- **Media**: uploads, public read, `alt` required; sizes `thumb` (400×520) and `card` (800×1040).
- **Products**: `title`, `slug` (auto), `status` (draft or published; only published are public), `tagline`, `price` (₹), `compareAtPrice`, `variants[]` (colour `name`, swatch `hex`, `images`, `stock`, optional `price`, `sku`), and for single-colour products `colour`, `stock`, `images`; `description` (rich text), `details[]` (label and value).
- **Orders**: staff-only. `orderNumber`, `status` (paid, packed, shipped, delivered, cancelled, refunded), customer name, email, phone, `items[]` (product, title, colour, price, quantity), `total`, `shippingAddress`, `trackingNumber`, `stripeSessionId` (unique, used to ignore repeated webhook events).
- **Subscribers**: `email` (unique); public can create, only staff can read.
- **Customers** (built, row 41): login collection for shoppers, separate from Users. Fields: name, phone, `emailVerified`. Locks for 10 minutes after 5 failed logins; session 7 days. Cannot open `/admin`; created only by the storefront; read only their own record.
- **Email log** (built, row 41): one row per email sent or failed (admin read only).
- **Orders, added in row 41 (applied by** `secureCollections`**, no edit to the Orders file):** `customer`, `customerType`, `linkVersion`, `courierName`, `trackingUrl`, `dispatchedAt`, `statusHistory`, `orderReceivedEmailAt`. Still planned: `deliveryFee`.

### G4. Globals

- **site-settings**: brand name and logo, SEO, header, footer, colours, store text.
- **home-page**: hero, products section (including hand-picked products), email sign-up.
- **account-settings** (row 41): every string on the account pages, order progress page and thank-you page, plus the switch that masks personal details on the private link page, the account link label and the contact link. Fields are generated from `ACCOUNT_DEFAULTS` in `src/lib/accountText.ts`; add a string there and it appears in the CMS.
- **email-settings** (row 41, admin only): provider (none, Google account, Resend), sender, daily limit, write-only encrypted secrets, test email box, status, and the email templates.
Both have public read and are loaded through `getSite()` and `getHome()` in `src/lib/site.ts`.

### G5. Routes and contracts

- **POST** `/store/checkout`: body `{ items: [{ id: number, variantId?: string, quantity: number }] }`. Success: `{ url }` (the Stripe page). Errors return `{ message }`: 400 item unavailable, 409 not enough stock, 500 payments not configured. Prices and stock always come from the database.
- **POST** `/store/webhook`: Stripe event `checkout.session.completed`, signature checked with `STRIPE_WEBHOOK_SECRET`. Reads `metadata.items` as `productId:variantId:qty` pairs separated by commas (`variantId` is `default` for products without colours). Creates the order once (checked by `stripeSessionId`), then reduces stock for the chosen colour.
- **Email sign-up**: server action in `src/app/actions/Subscribe.ts`, signature `subscribe(prevState, formData)`; looks up the CMS messages through `getSite()`.
- **Payload admin and REST API**: `/admin` and `/api/...` (group `(payload)`); do not place storefront API routes under `/api`.
- **Storefront routes added in row 41 (built, see Part H):** `/track/<orderNumber>?t=<token>` (private progress page), `/account`, `/account/login`, `/account/register`, `/account/forgot-password`, `/account/reset-password`, `/account/verify`, `/account/orders/<orderNumber>`, and the rebuilt `/order-complete?session_id=…`. Admin-only: POST `/store/admin/test-email`.

### G6. Key modules

| Module | Role |
| --- | --- |
| `src/lib/site.ts` | `SITE_DEFAULTS`, `HOME_DEFAULTS`, `getSite()`, `getHome()`; server only |
| `src/lib/format.ts` | `inr()`, `imageOf(media, 'thumb' or 'card' or 'full')`, `fill()`, `INSTAGRAM_URL`; safe in client components |
| `src/lib/variants.ts` | `getVariants(product)`, `toCard(product)`, `hasVariants(product)`; turns any product into colour variants |
| `src/lib/payload.ts` | `getPayloadClient()` for server code |
| `src/components/SiteProvider.tsx` | Gives client components the CMS text through `useSite()` |
| `src/components/CartProvider.tsx` | Bag in localStorage (`satsuki-cart-v2`), lines keyed by product and colour |
| `src/components/SmartLink.tsx` | Internal links use Next Link; full URLs open as normal links |

### G7. Conventions

- Prices are stored in rupees; Stripe amounts are rupees × 100 (paise).
- Client components must not import `site.ts` or anything that pulls in Payload; use `format.ts` or `import type`.
- Scripts run with `payload run` need top-level `await` and an explicit `process.exit()`.
- Custom admin fields need `npm run generate:importmap` and a restart of `npm run dev`.

---

## Part H. Accounts, order tracking and email settings: build record (row 41) 🟡

Built after the owner's go-ahead. Only the three recorded requirements were built: customer accounts with login, the order progress pages (private link and account), and the CMS email settings. Checkout, delivery, payment methods, Razorpay and UPI were not touched.

### H1. What was built

- **Security first.** `src/lib/access.ts` (staff and customer checks) and `src/lib/secure.ts` (`secureCollections`, `secureGlobals`) apply explicit access rules to every existing collection and global by name, without editing those files. This closes the "any logged-in user" gaps before shoppers can log in (working rule 8). Users get a `role` field (admin or finance; a missing role counts as admin).
- **Accounts.** `Customers` collection; pages `/account`, `/account/login`, `/account/register`, `/account/forgot-password`, `/account/reset-password`, `/account/verify`, `/account/orders/<orderNumber>`; server actions in `src/app/actions/account.ts`; forms in `src/components/AccountForms.tsx`. Email and password only. Forgot-password gives the same answer whether or not the address has an account; the reset link goes to the storefront page, works once, and expires after Payload's default one hour.
- **Order progress.** `src/lib/orderView.ts` is the single filter that turns an order into customer-safe data; `src/components/OrderProgress.tsx` renders it. Steps: Order placed, Payment confirmed, Packed, On the way, Delivered, each with its date; cancelled and refunded show a notice. The private page `/track/<orderNumber>?t=<token>` and the account page share it. The private page masks personal details (street lines, phone, email, surname) when the CMS switch is on (default on); the account page shows everything.
- **Guest checkout.** Guest details stay on the order (`customerType` = guest). `src/lib/orders.ts` → `afterOrderCreated()` links the order to a shopper's account when they were logged in at checkout or a verified account has the same email, then sends the "order received" email: guests get the private link and a create-account link, account holders get the account link. A registration started from the emailed link counts as verified and links every earlier guest order with that email; a normal registration sends a confirmation email first.
- **Thank-you page.** `/order-complete?session_id=…` finds the order, shows the order number, the private link with copy and WhatsApp share buttons, and the create-account block; if the webhook has not created the order yet it shows a "finalising" note and refreshes itself.
- **Email settings (admin only).** Provider choice (none, Google account with App Password, Resend), sender, reply-to, daily limit, write-only encrypted secrets (AES-256-GCM, key in `ENCRYPTION_KEY`; the API and admin screen never receive a stored secret; a blank field keeps the saved one), a test-email box, last success and last error, and editable templates (order received for guests and for account holders, password reset, email confirmation) with placeholders. Every send is logged in `email-log`; sending stops at the daily limit. Payload's own built-in account emails are not used.
- **CMS text.** All new shopper-facing strings live in the `account-settings` global.
- **Admin tidy-up.** Orders get courier name, tracking link, dispatched date and a status history that fills itself in when the status changes (first move to Shipped also sets the dispatched date).

### H2. Files

New files (create them; paths from the project root):
`src/lib/access.ts`, `secure.ts`, `crypto.ts`, `orderToken.ts`, `orderLinks.ts`, `orderView.ts`, `accountText.ts`, `emailTemplates.ts`, `email.ts`, `customer.ts`, `orders.ts`; `src/collections/Customers.ts`, `EmailLog.ts`; `src/globals/AccountSettings.ts`, `EmailSettings.ts`; `src/components/AccountForms.tsx`, `OrderProgress.tsx`, `CopyLink.tsx`, `RefreshWhilePending.tsx`, `admin/EmailTest.tsx`, `admin/PlaceholderNote.tsx`; `src/app/actions/account.ts`; `src/app/store/admin/test-email/route.ts`; pages under `src/app/(frontend)/`: `account/page.tsx`, `account/login/page.tsx`, `account/register/page.tsx`, `account/forgot-password/page.tsx`, `account/reset-password/page.tsx`, `account/verify/page.tsx`, `account/orders/[orderNumber]/page.tsx`, `track/[orderNumber]/page.tsx`. Replace `src/app/(frontend)/order-complete/page.tsx`.
Small edits to existing files are in `PATCHES.md` (package.json, `.env`, `payload.config.ts`, `Header.tsx`, `layout.tsx`, checkout route, webhook route, `globals.css`). After placing: `npm install`, `npm run generate:types`, `npm run generate:importmap`, `npm run dev`.

### H3. Verification record (sandbox: Payload 3.91.0, Next 16.5, SQLite, Build B variants code)

Run and passing:

- `tsc --noEmit` clean; `generate:types` and `generate:importmap` ran, and the import map contains both new admin components.
- Access (local API with the access rules switched on): a shopper sees only orders linked to their account; cannot fetch another shopper's order; cannot read Subscribers, Users, the email log or email settings; cannot edit their own record, create customers, edit site settings or upload media; sees only published products; staff see everything; anonymous visitors see no orders. `stripeSessionId` and `linkVersion` never reach a shopper; `statusHistory` comes back empty.
- Over HTTP against the dev server: anonymous `/api/orders`, `/api/subscribers`, `/api/globals/email-settings` and creating a customer through the API all return 403; a shopper's `/api/orders` returns only their own two orders, `/api/users` and `/api/subscribers` return 403, and `/admin` redirects them away; a staff login is not treated as a shopper at `/account`.
- Pages: `/track` with a good code returns 200 with the order, is `noindex` and `no-referrer`; a wrong code and another order's number both give 404; `/account` redirects to login when logged out; a logged-in shopper sees their orders, full address on their own order, and gets 404 for someone else's order or an unlinked guest order; register from the emailed link is pre-filled with the order's email and name; the thank-you page shows the private link, copy and WhatsApp buttons, or the "finalising" note when the order is not there yet.
- Logic: private-link codes (valid, wrong, other order, cancelled by raising `linkVersion`), expiring confirmation codes, masking rules, step progress for paid, shipped and cancelled orders, unsafe tracking links (`javascript:`) dropped, status history and dispatched date, secret handling (never returned, stored encrypted, blank keeps it), email sending through a local fake mail server (3 emails sent and logged, no duplicate for the same order), linking rules (verified account email auto-linked; unverified email not linked; linking after verification works), forgot and reset password (token works once), lockout after repeated failures, and email template escaping.

Not run (do these in a browser before relying on the feature):

- The forms and server actions themselves (register, log in, log out, forgot and reset password, resend confirmation) and the cookie they set; only their building blocks and the pages were tested.
- The admin screens: the Email settings tabs, the "Send test email" box, and the new fields on Orders.
- A real Gmail or Resend send; a Stripe test payment with the patched checkout and webhook (the patches were applied to the sandbox copy and type-checked, not run end to end); the code applied to the repo's own Build A files.
- Mobile layout of the progress steps; `next build`.

### H4. Known limits

- The shopper cookie and the staff cookie share one name (`payload-token`), so logging in as a shopper in the same browser signs you out of `/admin` and the other way round. Use a private window to test both.
- No rate limit yet on the forgot-password and register forms beyond the account lock after five failed logins.
- Registration says plainly when an email already has an account (needed so the shopper can log in); forgot-password does not.
- The old "After payment" fields in Site settings (`orderTitle`, `orderBody`, `orderButton`) are no longer used.
- Order status emails after the finance check (confirmed, recheck, dispatched), the bell and bulk send, and the courier link list are not built.

---

## Part I. Repository analysis and next-step plan (row 42, 6 Dec 2026) 🟡

Request: analyse the current repository (`satsuki-current.zip`) and plan the next features. No feature code was written. Only this file was changed.

### I1. What was checked

- Unzipped the project and read this file, `AGENTS.md`, `README.md`, `package.json`, `payload.config.ts`, `src/lib/secure.ts`, `access.ts`, `order.ts`, the checkout and webhook routes, `Orders.ts`, `Users.ts`, the generated import map and the CSS.
- Ran `npm install` (succeeded) and `npx tsc --noEmit` (**exit 0, no type errors**) on the repository as delivered. This is the first full type-check of the repo's own code (Build A variants plus the row 41 accounts work); earlier checks ran on a sandbox copy with Build B. Not run: `next build`, `next dev`, any browser or payment test.

### I2. Current state in one paragraph

The store is a Payload 3.91 and Next 16 app with colour variants, an in-bag stepper, CMS-editable text and colours, Stripe Checkout (Stripe collects the address), customer accounts, private order-progress links, CMS email settings and an order-received email. The `customers`, `email-log`, `email-settings` and `account-settings` pieces are registered in `payload.config.ts` and present in `payload-types.ts`. The import map contains `ColourField`, `EmailTest` and `PlaceholderNote`. The checkout route links a logged-in shopper (`metadata.customer`) and the webhook calls `afterOrderCreated`, so the row 41 patches are applied in the repo.

### I3. Differences between this file and the code (the code wins)

| Item | This file said | Repo shows | Action |
| --- | --- | --- | --- |
| Order helper path | `src/lib/orders.ts` (H2) | `src/lib/order.ts`, imported as `@/lib/order` | Use `order.ts`; H2 is superseded on this point |
| `PATCHES.md` | Holds the small edits (H2) | Not in the repo; the edits are already applied | Treat the patches as applied; no file needed |
| Orders access in `Orders.ts` | Staff only | The file still says `Boolean(req.user)`; the real rule is applied by `secureCollections` in `secure.ts` | Works, but fragile (see I4, item 1) |
| `.env.example` | README says to copy it | Not in the repo | Add one when code is next touched (I5, step 0) |
| `README.md` | Setup and structure | Out of date (no accounts, email, variants, `/track`) | Refresh later; low priority |
| `current-files.txt` | n/a | A stray dump of source text, including shell escape codes | Safe to delete; not used by the app |

### I4. Risks and gaps found (nothing changed yet)

1. **Staff-only rules live in two places.** `Orders.ts` still has `Boolean(req.user)` and is only made safe by `secureCollections`. Anyone who removes the wrapper from `payload.config.ts` reopens every order to shoppers. Fix by putting `staffOnly` directly in each collection file, keeping `secure.ts` as a second layer (working rule 8).
2. **Stock is reduced in the webhook after payment is taken.** If two shoppers pay for the last piece at the same time, the order is still created and stock is floored at 0, so the store can sell more than it has. The order-first checkout (phase 1) is the natural place to fix this: check and hold stock when the order is created, release on expiry.
3. **Stock write is read-then-write**, not atomic. Two webhooks for the same product in the same instant can overwrite each other. SQLite and low volume make this unlikely today; Postgres and real traffic make it likely.
4. **Stripe metadata limit (500 characters)** caps a bag at about 15 colour lines. A clear error or a database-held cart (phase 1) removes the limit.
5. **Order number from** `Date.now()` in base 36. A collision is very unlikely but not impossible; the `unique` constraint would make the second webhook fail. Phase 1 should use a proper sequence or random suffix.
6. **One cookie name for staff and shoppers** (`payload-token`, row 41, H4). Logging in as one signs out the other in the same browser. Acceptable for testing; worth a separate cookie prefix for the `customers` collection before launch.
7. **No rate limit** on register and forgot-password beyond the five-attempt login lock.
8. **Test data in the database** (four products with four colours each, F4) and test Stripe keys. Both must go before real sales.
9. **Production readiness (unchanged from earlier notes):** SQLite and local media, no Postgres, no cloud image storage, no GST, no delivery fee, no `next build` run.

### I5. Proposed plan (nothing here is built; phases follow the existing build order in Part E)

**Step 0. Verify what exists (no new features).** Run `npm run dev` and walk the Part D checklist and the "Not run" list in H3: register, log in, log out, forgot and reset password, confirmation email, `/track` link, admin Email settings tabs, test email, a real Stripe test payment through the patched checkout and webhook, and `next build`. Fix only what fails. Add `.env.example`, move staff rules into the collection files (I4 item 1), delete `current-files.txt`, refresh `README.md`. Small and safe, and it turns 🟡 into ✅.

**Phase 1. Order-first checkout, delivery fee and payment-method settings** (on hold until the owner says go). New checkout form (name, phone, email, address); order created as Awaiting payment with stock check and hold; delivery fee calculated on the server (Kerala free, other states by CMS fee, optional free-over amount); payment-method settings global; Stripe refactored to take the address from the order; Razorpay in test mode. Needs the owner to confirm the delivery model (Part E, "Delivery fee settings") and to supply Razorpay test keys.

**Phase 2. UPI QR with proof, private screenshot collection, admin verification** (on hold). Depends on phase 1.

**Phase 3. Bank statement upload and matching** (on hold). Needs the sample statement the owner will supply after phase 2.

**Phase 4. Status emails, bell and bulk send** (on hold). The email provider settings and sender already exist from row 41, so this phase is mostly templates, per-order sent flags and the admin bell.

**Phase 5. Courier list and tracking-link templates** (deferred by the owner).

**Before launch.** Postgres, cloud image storage, real products, prices and photos, GST decision, live keys, separate cookie names, rate limits, 1800px hero photo.

### I6. Questions for the owner (answers recorded as they arrive)

1. Shall Step 0 (verification and the small clean-ups in I5) go ahead now? It adds no features.
2. Is the proposed delivery model (Kerala free, one CMS fee for the rest of India, optional free-over amount, optional per-state overrides) approved, so phase 1 can start when the go-ahead comes?
3. Free Gmail or Google Workspace, and which sender address? (Still needed for real email sends.)
4. Which feature should come first after Step 0: phase 1 (checkout and delivery) or something else?

### I7. Files changed in this request

- `PROGRESS.md` only: AI agent rules added at the top, this Part I appended, row 42 added to the change log. No source files were touched.

---

## Part J. Review of another agent's "phase 1" changes (`files-changes-10_30pm.zip`, row 43, 6 Dec 2026) 🟡

Request: analyse code changes made by another agent. **No repository file was changed.** The changes were applied only to a throw-away copy of the repo to test them.

### J1. What the other agent built

A stock-reservation and order-first flow for the **existing Stripe checkout** (this is a subset of Part E "build phase 1": no store-owned address form, no delivery fee, no Razorpay, no payment-method settings).

- `src/lib/inventory.ts`: stock is taken when the order is placed, before payment. Pure planning functions (`planDeduct`, `planRestore`), a single in-process queue (`withStockLock`, kept on `globalThis`), `reserveAndCreateOrder` (take stock and create the order as one step, undo on failure) and `releaseOrderStock` (give the units back once only).
- `src/lib/orderFlow.ts`: `confirmPayment` (idempotent; re-takes stock if the hold had expired; flags amount mismatch or missing email with `needsReview`), `expireStaleOrders`, `holdMinutes()` (default 35, range 31 to 1440, `ORDER_HOLD_MINUTES`), `newOrderNumber()` (timestamp plus random suffix; fixes the collision risk in I4 item 5).
- `src/app/store/checkout/route.ts`: creates the order first (status `awaiting_payment`, stock reserved, `expiresAt`), then the Stripe session (`expires_at`, `client_reference_id`, `metadata.orderId`); gives the stock back at once if Stripe refuses; also releases a small batch of expired holds on each checkout.
- `src/app/store/webhook/route.ts`: handles four events (completed, async succeeded, async failed, expired); finds the order by `metadata.orderId`; only marks paid when `payment_status` is paid.
- `src/app/store/cron/expire-orders/route.ts` (needs `CRON_SECRET`, constant-time compare) and `src/scripts/expire-orders.ts` (`npm run orders:expire`).
- `src/access/staff.ts`: `isStaffUser`, `isAdminUser`, `isStaff`, `isAdmin`. **Duplicates** `src/lib/access.ts` (same logic).
- `Orders.ts`: new statuses (awaiting payment, expired, payment failed), `needsReview`, `reviewNote`, payment group (`paymentMethod`, `amountPaid`, `paidAt`, `stripeSessionId`, `stripePaymentIntentId`, `paymentResponse` admin-only), stock-hold group, `variantId` on items, hooks that return stock when staff set Cancelled, Expired or Payment failed.
- `Users.ts` (role field; only admins change roles), `Products.ts` (staff-only create, update and delete), `site.ts` and `SiteSettings.ts` (two wording changes), `payload.config.ts` (stops at start-up if `PAYLOAD_SECRET` is missing).
- Optional tests: `tests/orders.test.mts` with `register.mjs` and `ts-resolve.mjs`.

### J2. What was run

Applied every file exactly as its README says onto a copy of the repo (`npm install` already done), then:

- `npx tsc --noEmit`: **passes, no errors.** (This does not prove compatibility: `payload-types.ts` is not regenerated and several calls are cast to `any`.)
- Their stock tests (`node --import ./tests/register.mjs --test tests/orders.test.mts`, Node 22.23): **12 of 12 pass** (double-buy race, rollback on failure, release once, late payment after expiry, amount mismatch flag, expiry respecting the provider).
- A runtime probe with Payload's local API on a throw-away SQLite file (see J3 items 1 and 3).
Not run: `next dev`, a real Stripe test payment, the webhook, the cron route, the admin screens, `next build`.

### J3. Problems found (the changes must not be dropped in as delivered)

1. `payload.config.ts` **overwrites the accounts work.** It was written against the pre-row-41 config: no `Customers`, `EmailLog`, `EmailSettings`, `AccountSettings`, and no `secureCollections` or `secureGlobals`. Applied as delivered, the probe failed with "collection customers can't be found", and every account, email and security feature from row 41 would break. **Do not replace it; add only the** `PAYLOAD_SECRET` **check to the current file.**
2. **Checkout and webhook drop the row 41 hooks.** The new checkout no longer reads the logged-in shopper (`getCustomer`, `metadata.customer`) and the new webhook never calls `afterOrderCreated`. Result: orders are not linked to accounts and the order-received email is never sent. Because the order now exists before payment, the linking and email must move to the moment payment is confirmed (inside or right after `confirmPayment`), and the order-received email must only go out then, not when the unpaid order is created.
3. **Shopper data leak (confirmed by running it).** With the new `Orders.ts` and our config, a logged-in shopper reading their own order through the API also receives `needsReview`, `reviewNote`, `paymentMethod`, `amountPaid`, `stripeSessionId`, `stripePaymentIntentId`, `stockReserved`, `stockReleasedAt` and `expiresAt` (`paymentResponse` stayed hidden). Cause: `extendOrders` in `secure.ts` only hides top-level fields named `stripeSessionId`, and the new field now sits inside a collapsible group, so the hide rule no longer matches. Needs field-level `staffField` read access on every internal field (or in `secure.ts` recursing into collapsibles). Violates working rule 8 and the Part E acceptance checks.
4. **Thank-you page breaks.** The new `success_url` is `/order-complete?order=<orderNumber>`, but our page only reads `session_id` and looks the order up by `stripeSessionId`; with `?order=` it shows the title and nothing else (no private link, no create-account block). Using the order number alone as the lookup would also be guessable, so keep `session_id={CHECKOUT_SESSION_ID}` in the success URL.
5. **Progress page ignores the new statuses.** `src/lib/orderView.ts` knows only paid, packed, shipped, delivered, cancelled and refunded; `awaiting_payment`, `expired` and `payment_failed` fall through to the "paid" label. An unpaid, expired or failed order would show as paid on `/track` and in the account. Needs new wording in `account-settings` (CMS) and a rule for what a shopper sees for each.
6. **Orders created before payment are visible to staff and to shoppers' accounts.** `afterOrderCreated` linking must not attach unpaid orders to an account; the account order list should probably hide `awaiting_payment`, `expired` and `payment_failed` orders (owner decision).
7. `After payment` **text group came back in** `SiteSettings.ts` (`orderTitle`, `orderBody`, `orderButton`). Row 41 moved that text to `account-settings` and marked the old fields unused, so editing them in Site settings has no effect. Take only the two default-wording changes (`shippingNote` in the bag) and leave the old group out.
8. **Duplicate staff helper.** `src/access/staff.ts` repeats `src/lib/access.ts`. Keep one (suggest `src/lib/access.ts`, already used by `secure.ts`) and point the new files at it.
9. `Orders.ts` **replacement removes nothing it should not, but note:** `customer`, `customerType`, courier, `linkVersion`, `statusHistory` and `orderReceivedEmailAt` are still added by `secure.ts`, so they survive. The `customerEmail` field is no longer `required` (needed for unpaid orders), which is correct. The generated types need regenerating (`npm run generate:types`).

### J4. Risks in the design (not bugs, owner or later decision)

- **Stock lock is per Node process.** Correct for SQLite on one server (the file says so). Before Postgres or more than one server, replace it with a database transaction or an `UPDATE ... WHERE stock >= n`. Adds to the production list in I4.
- **Abuse:** the checkout route has no rate limit, so anyone can hit it repeatedly and hold all stock for 35 minutes each time. Add a per-IP limit and a cap on open unpaid orders before launch.
- **Cancelling a paid order in the admin returns its stock** (hook fires for any reserved order). Probably intended for cancel; check it is not wanted for Refunded.
- **Expiry needs a scheduler** (cron route with `CRON_SECRET`, or `npm run orders:expire`); otherwise holds are released only when someone starts a checkout.
- **Stripe test-mode and the four events:** the local `stripe listen --events ...` command must list all four events (README section 3), or paid orders will stay awaiting payment.
- The README's own hand-check list (admin login still opens Orders, Products and Users; two-window last-unit test; expiry test by editing `expiresAt`) has **not** been done by anyone.

### J5. Decision needed and proposed integration (no code written)

Keep the other agent's stock-reservation core (`inventory.ts`, `orderFlow.ts`, cron route and script, tests, `Orders.ts` fields, `Users.ts`, `Products.ts`, expire script, wording defaults) and integrate it into the current repo in this order:

1. Merge `payload.config.ts` by hand (keep row 41 entries and wrappers; add the `PAYLOAD_SECRET` check).
2. Put one staff helper in place; delete `src/access/staff.ts`.
3. Hide every internal order field from shoppers (fix J3 item 3) and add a probe test that fails if one appears.
4. Merge checkout (keep `getCustomer` and `metadata.customer`; success URL with `session_id`) and webhook (call linking and the order-received email after payment is confirmed).
5. Teach `orderView.ts` and `account-settings` the three new statuses; decide J3 item 6.
6. Regenerate types; run the README checklist plus the Part D checklist in a browser; run a Stripe test payment and a closed-tab expiry test; `next build`.

Estimated size: small to medium; touches about 8 files. Waiting for the owner's go-ahead (this is a named build, so working rule 2 applies).

### J6. Questions for the owner

1. Go-ahead to integrate as in J5? (Step 0 verification from Part I can run in the same pass.)
2. Should unpaid, expired and failed orders be hidden from a shopper's account order list (suggested: yes), and what should the private link show for them?
3. Should staff cancelling a Paid order return its stock automatically (as the new hook does), or only for unpaid orders?
4. Is the per-IP limit on checkout wanted before launch (suggested: yes)?

### J7. Files changed in this request

`PROGRESS.md` only (this Part J and row 43). The review copy lived outside the repository and was not delivered.

---

## Part K. Owner decision: when stock is put back (row 44, 6 Dec 2026) 🟡

Owner's answer to question 3 in J6, in the owner's words: restocking from a cancelled order only happens if the transaction could not be found. This mainly happens with the UPI QR method, when the owner cross-checks the bank statement. In every other case the gateway records the payment and returns the details, so the order is mostly a success, because the item quantities and total are prefilled. No code was changed.

### K1. The rule (decided)

- **Stock is put back only when the payment was never confirmed.** That means the order is still unpaid, expired, failed, rejected, or a UPI QR order whose payment could not be found in the bank statement.
- **A gateway-paid order (Stripe, later Razorpay) is never restocked automatically.** The gateway has recorded the payment, so cancelling it later is a refund and returns-handling matter, not a "payment not found" matter.
- **A QR order that is verified and marked Paid is also never restocked automatically.**
- Refunded orders: no automatic restock either (goods may not have come back).

### K2. What this means for the other agent's code (Part J, nothing changed yet)

1. Its `Orders.ts` hook returns stock whenever staff set Cancelled, Expired or Payment failed on any order that still holds a reservation, **including a Paid one**. That contradicts the rule above. The hook must check that the order is not in the paid states (`PAID_STATES` in `orderFlow.ts`: paid, packed, shipped, delivered, refunded) before it restocks. J3 and J4 had this as an open point; it is now resolved: **do not restock paid orders.**
2. For a paid order that staff cancel, an optional manual action ("Put stock back") could be offered later, chosen by a person each time. Not decided; mention only if the owner asks.
3. The 35-minute hold (`ORDER_HOLD_MINUTES`) suits a gateway page that is open while the shopper pays. It does **not** suit UPI QR: a QR payment is verified later against a bank statement, and credits can arrive late (Part E). So for QR orders: stock stays held while the status is Awaiting verification, More details requested or Under review, and is released only when the owner marks the order Rejected or the CMS-set expiry window passes without a match. The expiry job must therefore skip orders awaiting verification until that longer window ends, and the window length is a CMS setting (separate from the gateway hold).
4. Restock stays once-only per order (the `stockReserved` flag and `stockReleasedAt` already do this).

### K3. Status of earlier questions

- J6 question 3 (cancelling a paid order): **answered by this section.**
- J6 questions 1, 2 and 4 (go-ahead to integrate, hiding unpaid orders from a shopper's account list, per-IP checkout limit): still open.

### K4. Files changed in this request

`PROGRESS.md` only.

---

## Part L. Owner decisions and the task list for the integration (row 45, 6 Dec 2026) 🟡

No code was written. This part records two owner decisions, the new code-generation rule (rule 7 at the top), and the list of small tasks that will be done once the owner says go.

### L1. Decisions recorded

1. **Unpaid, expired and failed orders in a shopper's account (answers J6 question 2).** The shopper does not see these states. For an order that is awaiting payment, expired or payment failed, the account page and the private link page show only that the order is placed and being processed. No payment wording, no "expired", no "failed". Staff still see the real status in the admin. Interpretation to confirm: these orders stay visible in the list, shown as "Order placed, processing", rather than being removed from the list.
2. **Per-IP limit on checkout (answers J6 question 4).** Wanted, but later, as an add-on feature. Not part of this integration. Recorded as a pre-launch item (see I4, J4).
3. Rule from Part K stays: stock is put back only when payment was never confirmed; paid orders are never restocked automatically.

### L2. Task list (each task is small and separate; done in this order, one at a time, type-check after each)

| Task | What changes | Files | Why |
| --- | --- | --- | --- |
| T1 | Add the `PAYLOAD_SECRET` start-up check to the **current** config. Keep every row 41 collection, global and wrapper. Do not use the other agent's config file | `src/payload.config.ts` | J3 item 1 |
| T2 | Keep one staff helper: use `src/lib/access.ts`; do not add `src/access/staff.ts`. Add `isStaff` and `isAdmin` access functions to `access.ts` only if the new files need them (the file already exports `staffOnly` and `adminOnly`) | `src/lib/access.ts` | J3 item 8 |
| T3 | Add the stock files as delivered, pointing their staff imports at `src/lib/access.ts` | `src/lib/inventory.ts`, `src/lib/orderFlow.ts` | Stock reservation core |
| T4 | Add the expiry tools and the `orders:expire` script entry | `src/scripts/expire-orders.ts`, `src/app/store/cron/expire-orders/route.ts`, `package.json` | Releases abandoned holds |
| T5 | Replace `Orders.ts` with the new version, with one change: the restock hook skips paid states (Part K). Mark every internal field staff-read only | `src/collections/Orders.ts` | New statuses and fields; K2 item 1 |
| T6 | Make `secure.ts` hide internal fields even inside collapsible groups, then run a probe that fails if a shopper can read any internal order field (repeat of the J2 probe) | `src/lib/secure.ts` | J3 item 3 (the confirmed leak) |
| T7 | Take the other agent's `Users.ts` and `Products.ts` (role rules, staff-only writes), using the single helper | `src/collections/Users.ts`, `src/collections/Products.ts` | Staff-only rules inside the collection files (I4 item 1) |
| T8 | Merge the new checkout route with the row 41 parts: keep the logged-in shopper link (`getCustomer`, `metadata.customer`) and set the success URL to `?session_id={CHECKOUT_SESSION_ID}` | `src/app/store/checkout/route.ts` | J3 items 2 and 4 |
| T9 | Merge the new webhook: after payment is confirmed, link the order to the account and send the order-received email (never at order creation; unpaid orders are never linked or emailed) | `src/app/store/webhook/route.ts`, `src/lib/order.ts` | J3 items 2 and 6 |
| T10 | Progress view: map awaiting payment, expired and payment failed to "Order placed, processing" (decision L1 item 1); add the wording as editable CMS text with defaults | `src/lib/orderView.ts`, `src/lib/accountText.ts` | J3 item 5 |
| T11 | Bag wording default only (`shippingNote`). Do **not** bring back the old "After payment" group | `src/lib/site.ts`, `src/globals/SiteSettings.ts` | J3 item 7 |
| T12 | Add the stock tests as an optional folder and run them | `tests/` | Evidence for T3 and T5 |
| T13 | Regenerate types and import map; run `tsc`, the 12 stock tests and the probe on the finished repo | `src/payload-types.ts` | Verification |
| T14 | Owner-run checks in a browser and with a real Stripe test payment (Part D list plus the other agent's README list) | none | Not possible in the sandbox |

### L3. Not in this integration (deliberately left out)

Per-IP checkout limit (add-on, later); QR hold length and bank-statement expiry (belongs to the UPI phase, K2 item 3); the manual "Put stock back" action for paid orders; Razorpay, delivery fee, UPI QR and the status-email bell (still on hold); Postgres and the multi-server stock lock (before launch).

### L4. Questions still open

1. Go-ahead for T1 to T13 in this order? Or a different order, or fewer tasks at a time?
2. Confirm L1 item 1: expired and failed orders stay in the shopper's list, shown as "Order placed, processing". (One caution: an expired or failed order would look like it is still being processed indefinitely, and no one is told otherwise. The owner can later choose to show it differently, or to email the shopper; not decided.)

### L5. Files changed in this request

`PROGRESS.md` only: rule 7 added at the top, this Part L, row 45.

---

## Part M. Owner decision: what the shopper sees on the order details page (row 46, 6 Dec 2026) 🟡

No code was written. This refines decision L1 item 1 and task T10 (Part L). Earlier text is not deleted; where it differs, this part supersedes it.

### M1. The shopper-facing stages (decided)

| Stage the shopper sees | When it applies |
| --- | --- |
| **Order placed, processing** | From the moment the order exists, after **any** payment method (card gateway or UPI QR). Stays until payment is confirmed. For UPI QR this can last a while: the credit may arrive late, or the owner may verify it manually or by uploading a bank statement. Shown as routine, with no promised time and no worrying wording. |
| **Order processed** (flag) | When the payment status is **confirmed**: the gateway reports success, or (UPI QR) the owner marks it verified, by hand or through a statement upload, whenever that happens. |
| **Shipped** | When staff set the order to Shipped (courier name and tracking number shown, as already built). |

The product lines (item, colour, quantity, price) show on the page at every stage.

### M2. How internal statuses map to those stages

- Awaiting payment, expired, payment failed, and the planned QR states (awaiting verification, more details requested, under review, amount mismatch): shown as **Order placed, processing**. The shopper never sees internal wording.
- Paid: **Order processed**.
- Packed: not decided (see M4).
- Shipped: **Shipped**. Delivered: not decided (see M4).
- Cancelled and refunded keep their clear notices with a contact link (unchanged).

### M3. Email

- The "Order placed successfully" email is sent when email is configured, for every payment method, and never blocks the order if sending fails or email is not set up (unchanged principle).
- Timing: sent once the shopper has finished their payment step (gateway success, or UPI QR details submitted), **not** when an unpaid order is merely created. This matches task T9 (no link and no email for unpaid orders). One order, one email.
- The later "Order processed" and "Shipped" emails belong to the manual bell and bulk send phase (Part E, on hold), so they are not part of this task list.

### M4. Effect on earlier decisions

- Row 41 labels the second progress step "Payment confirmed". The owner's wording is **"Order processed"**. The default label changes to "Order processed" and stays editable in the CMS (Account text).
- The Part E rule "avoid internal wording such as verification and pending" is kept.
- Task **T10** (Part L) is **superseded** by T10a to T10c below; the other tasks are unchanged.

| Task | What changes | Files |
| --- | --- | --- |
| T10a | Map awaiting payment, expired and payment failed to the stage "Order placed, processing" | `src/lib/orderView.ts` |
| T10b | Rename the default second step to "Order processed"; add the "Order placed, processing" note; both editable in the CMS | `src/lib/accountText.ts` |
| T10c | Check that the account page and the private link page both show product lines at every stage and share the one safe view | `src/lib/orderView.ts`, `src/components/OrderProgress.tsx` (read first, change only if needed) |

### M5. Questions for the owner

1. Packed and Delivered: keep both as steps (Order placed, Order processed, Packed, Shipped, Delivered), or reduce to Order placed, Order processed, Shipped (plus Delivered)? Packed currently exists as a status in the admin; it would show as "Order processed" if its step is dropped.
2. For a card order the shopper abandons (closes the Stripe page without paying), the page would say "Order placed, processing" until the hold expires, then still the same (decision L1). Confirm this is what you want, or say how an abandoned order should look.

### M6. Files changed in this request

`PROGRESS.md` only (this Part M, row 46).

---

## Part N. Owner decision: gateway orders confirm automatically, with a manual option (row 47, 6 Dec 2026) 🟡

No code was written. This refines Part M (the "Order processed" stage) for the card gateways.

### N1. The rule (decided)

- **Stripe and Razorpay: automatic.** When the gateway reports the payment as successful (the webhook, already built for Stripe in the other agent's `confirmPayment`), the order moves to Paid and the shopper sees **Order processed**. Nobody has to do anything.
- **Manual confirmation is also available** for gateway orders, for the cases where the automatic step did not happen (for example the webhook was missed or delayed, or the staff member checked the payment in the gateway dashboard).
- **UPI QR stays manual** by nature (owner verifies by hand, or by statement upload, possibly late; Part M).

### N2. How manual confirmation should behave (plan)

1. It must run the **same confirmation steps as the automatic path**, not just change the status label. Today, if staff set a status to Paid by hand in the admin, nothing else happens: if the stock hold had already expired, the units are not taken again, and paid time and amount stay empty. The manual path must therefore reuse `confirmPayment` (stock taken again if the hold expired, flagged for review if stock is short), so stock is counted once and never twice.
2. It records **how** the order was confirmed (automatic by the gateway, or manual), **who** did it and **when**, and adds a review note such as "Confirmed manually, no gateway record" when there is no gateway payment id. This is staff-only information and never shown to the shopper.
3. The manual action is for staff users only (admin or finance role) and asks for a confirmation before it runs.
4. Once confirmed, the shopper sees "Order processed" exactly as for an automatic confirmation; there is no difference on their side.
5. Confirming twice is harmless (the function already ignores an order that is already paid).

### N3. New tasks (added to Part L; each small and separate)

| Task | What changes | Files |
| --- | --- | --- |
| T15a | Add a "Confirmed by" record on the order (automatic or manual, staff member, time), staff-read only | `src/collections/Orders.ts` |
| T15b | Make a staff status change to Paid in the admin run the confirmation steps (reuse `confirmPayment`), instead of only changing the label | `src/collections/Orders.ts`, `src/lib/orderFlow.ts` |
| T15c | Add tests: manual confirm after expiry takes stock once; confirming twice changes nothing; a shopper cannot read "Confirmed by" | `tests/orders.test.mts`, probe |
Razorpay's own automatic confirmation (payment signature check and webhook) is part of the Razorpay phase (Part E, on hold) and is not in this list; it will use the same confirmation function.

### N4. Question for the owner

Is the manual option enough as an action staff can take on an order, or do you also want a CMS switch per gateway, "Confirm automatically: on or off", so that a gateway's payments wait for a person to confirm them? (Suggested: no switch for now; keep automatic always on and offer the manual action. A switch can be added later.)

### N5. Files changed in this request

`PROGRESS.md` only (this Part N, row 47).

---

## Part O. Owner decisions: order steps, delivered status, and the "continue your order" reminder (row 48, 6 Dec 2026) 🟡

No code was written. This answers M5 questions 1 and 2, and supersedes decision L1 item 1 for abandoned orders (see O3).

### O1. Order steps shown to shoppers (answers M5 question 1)

Order placed, Order processed, Shipped, Delivered. **Packed is not a shopper step**: the status stays in the admin, and while an order is Packed the shopper still sees Order processed. **Delivered is set by staff by hand.** Automatic change to Delivered (for example from courier tracking) is an **add-on feature, later**. Staff and admin can always change any status manually.

### O2. Reminder when a shopper leaves the payment half-way (answers M5 question 2)

If a shopper leaves the card gateway page, or drops out part-way through a UPI QR payment, they get a **toast message** telling them they started an order and asking them to complete it by continuing from where they left off, with a **countdown timer**. When the countdown reaches zero the order they were trying to complete is **cancelled automatically**.

### O3. Effect on earlier decisions

- Decision L1 item 1 said unpaid, expired and failed orders show only "Order placed, processing". For an **abandoned order within its hold time** the shopper now sees the reminder and countdown instead. What they see **after** automatic cancellation is not yet decided (question O6.1). Earlier text stays as written; this part overrides it for abandoned orders.
- Part M and the rule in Part K are unchanged: stock stays held during the countdown and goes back when the order is cancelled.

### O4. How it would work (plan)

1. **Remembering the unfinished order.** When checkout creates an order, the browser keeps a small signed code for it (same style as the private order link, so it cannot be guessed or used for another order). A logged-in shopper's unfinished order is also found through their account, so it follows them across devices. A guest is recognised only in the same browser.
2. **Showing the toast.** A small piece on every storefront page asks the server whether this shopper has an unfinished order and how much time is left. If yes, it shows the toast with the countdown and a "Continue" button. The countdown is for display only; the server's own expiry time (`expiresAt`) decides. All wording (message, button, "time left") is editable in the CMS (rule 7 of the working rules).
3. **Continuing from where they left.** For Stripe, the same payment page is opened again (it stays valid until its expiry; if Stripe has already closed it, the shopper is told the order has ended). For Razorpay, the same order reopens its payment window. For UPI QR, the same QR page for that order is shown again.
4. **Cancelling at zero.** The expiry job built in T4 already releases the stock and closes the Stripe page when the time is up. The status and the wording the shopper sees afterwards need the decision in O6.1.
5. **Which countdown.** A card order uses the gateway hold (35 minutes by default). A UPI QR order has a countdown only **until the shopper submits their payment details**; after that there is no countdown, because the order is waiting for verification (Part K: longer, CMS-set window, owner verifies).
6. **No duplicate holds.** If a shopper starts a new checkout while an unfinished order exists, the old one should be resumed or released first, so one shopper cannot hold stock twice (this also reduces the abuse risk that the later per-IP limit addresses).
7. **Privacy.** The server answers only for the order the signed code or the logged-in account belongs to, and returns only the time left and the resume link, no personal details.

### O5. New tasks (separate small tasks, after T1 to T15; Stripe only at first, because Razorpay and UPI QR are not built)

| Task | What changes | Files (planned) |
| --- | --- | --- |
| T16 | Remember the unfinished order in the browser with a signed code; find it by account for logged-in shoppers | `src/lib/orderToken.ts`, checkout route |
| T17 | A server endpoint that returns time left and the resume link for the shopper's unfinished order | new route under `src/app/store/` |
| T18 | Resume route for Stripe: reopen the existing payment page, or say the order has ended | new route under `src/app/store/` |
| T19 | The toast with countdown and Continue button; wording as editable CMS text | new client component, `src/lib/accountText.ts`, layout |
| T20 | Handle the shopper returning from Stripe through the cancel link (back to the bag with the reminder) | `src/app/(frontend)/cart/page.tsx`, checkout route |
| T21 | Decide what the account order page shows after automatic cancellation (after O6.1), and apply it | `src/lib/orderView.ts`, `src/lib/accountText.ts` |
| T22 | Update T10a to T10c to the four steps in O1 (Packed shows as Order processed) | `src/lib/orderView.ts`, `src/lib/accountText.ts` |
Later (add-ons): Razorpay resume, UPI QR resume, automatic Delivered, per-IP checkout limit.

### O6. Questions for the owner

1. After the countdown ends and the order is cancelled automatically, what should the shopper see on the order page: a clear "Cancelled" notice with a contact link (suggested, because the order really is cancelled and they could otherwise wait for goods that will never come), or nothing (the order disappears from their account)?
2. A guest can be reminded only in the same browser; across devices only a logged-in shopper can. Is that acceptable?
3. If a shopper starts a new checkout while an unfinished order exists, should the site resume the old order (suggested) or cancel it and create a new one?
4. Should the toast appear on every page until the shopper dismisses it or the order ends, or only once per visit?
5. Go-ahead on the task list (T1 to T22, in order)?

### O7. Files changed in this request

`PROGRESS.md` only (this Part O, row 48).

---

## Part P. Owner decisions (round 3) and build record for batch 1, tasks T1 to T10 (rows 49 to 61, 6 Dec 2026) 🟡

### P1. Owner decisions recorded (answers O6)

1. **After automatic cancellation** the order does **not** disappear. The shopper sees a clear **Cancelled** notice with a **read-only reason** and the contact link. (Answers O6.1; replaces the "processing" display of L1 item 1 for expired and failed orders.)
2. **Guests:** instead of reminding only in the same browser, the owner wants the shopper's account to be **created automatically** from the details already collected (such as email), to reduce friction. **Design only, not built, not in batch 1.** See P4.
3. **Starting a new checkout while an unfinished order exists:** the site does **not** cancel or replace the old order. It shows the old order **together with** the new one. (Answers O6.3.) Consequence: several unfinished orders can hold stock at once, each with its own countdown, which is the abuse risk the later per-IP limit addresses (add-on, unchanged).
4. **Toast:** shown on every page, with the countdown, until the order ends or the countdown reaches zero (answers O6.4).
5. **Working in batches of 10 tasks.** Batch 1 is T1 to T10. T10 was replaced earlier by T10a to T10c, so batch 1 is T1 to T9 plus T10a to T10c.

### P2. What was built (batch 1, in the repository)

| Task | What changed | Files | What was run |
| --- | --- | --- | --- |
| T1 | Start-up check: the app stops with a clear message if `PAYLOAD_SECRET` is missing. Every row 41 collection, global and wrapper kept | `src/payload.config.ts` | `tsc` clean |
| T2 | `isStaff` and `isAdmin` access functions added to the single helper. The other agent's `src/access/staff.ts` was **not** added | `src/lib/access.ts` | `tsc` clean |
| T3 | Stock reservation and order-confirmation logic added as delivered | `src/lib/inventory.ts`, `src/lib/orderFlow.ts` | `tsc` clean |
| T4 | Expiry job: script and cron route (`CRON_SECRET`), `npm run orders:expire` | `src/scripts/expire-orders.ts`, `src/app/store/cron/expire-orders/route.ts`, `package.json` | `tsc` clean |
| T5 | New `Orders.ts` (new statuses, review flag, payment and stock-hold groups). **Change from the other agent's version:** cancelling an order that was already paid never restocks (Part K). Eleven internal fields are staff-read only | `src/collections/Orders.ts` | `tsc` clean; real-hook probe, see P3 |
| T6 | `secure.ts` hides the internal order fields everywhere, including inside groups and arrays, so one missed rule cannot leak them again | `src/lib/secure.ts` | `tsc` clean; shopper probe: **0 internal fields visible** (was 9) |
| T7 | New `Users.ts` (role rules) and `Products.ts` (staff-only writes), using the single helper | `src/collections/Users.ts`, `src/collections/Products.ts` | `tsc` clean |
| T8 | New checkout: order created first, stock reserved, Stripe page expires with the hold. Kept the row 41 link to a logged-in shopper (`getCustomer`, `metadata.customer`) and the success URL uses `session_id={CHECKOUT_SESSION_ID}`. The shopper is read **before** stock is taken, so a failure there cannot leave stock held | `src/app/store/checkout/route.ts` | `tsc` clean |
| T9 | New webhook (four events). After payment is confirmed it links the order to the account and sends the order-received email; unpaid orders are never linked or emailed; repeat deliveries are safe | `src/app/store/webhook/route.ts` | `tsc` clean |
| T10a | Four shopper steps (Order placed, Order processed, Shipped, Delivered); Packed shows as Order processed; unpaid shows "Order placed, processing"; expired and failed show Cancelled with a reason; unknown status never shows its raw name | `src/lib/orderView.ts` | status-by-status check, see P3 |
| T10b | Wording defaults (all editable in the CMS): second step "Order processed", third step "Shipped", plus new texts for "Order placed, processing", its note, and the two cancellation reasons | `src/lib/accountText.ts` | same check |
| T10c | The account order **list** had its own label map that fell back to the raw status (an unpaid order would have shown "awaiting_payment"). It now uses one shared function with the order page. Both order pages show the product lines at every stage and render from the one safe view | `src/lib/orderView.ts`, `src/app/(frontend)/account/page.tsx` | same check; `tsc` clean |
Also changed by the tooling, not by hand: `src/payload-types.ts` was regenerated by Payload when the probes ran (it now knows the new statuses and fields); `tsc` is clean with it.

### P3. What was run for batch 1 (sandbox: Node 22.23, Payload 3.91, Next 16, SQLite)

- `npx tsc --noEmit` after every task and at the end: **exit 0**.
- The other agent's 12 stock tests against the repo's files: **12 of 12 pass**.
- Shopper probe (a logged-in shopper reads their own order through Payload with access rules on): internal fields visible **0** (the earlier merge test showed 9).
- Stock rule on the real order hooks: stock 10; unpaid order of 2 takes it to 8; staff cancel the unpaid order and stock returns to **10**; order of 3 takes it to 7; payment confirmed; staff cancel the **paid** order and stock stays **7** (no restock).
- Status display check on `toCustomerOrderView` for all statuses. Results: awaiting payment shows "Order placed, processing" with its note; paid and packed show "Order processed"; shipped shows "Shipped"; delivered shows "Delivered"; expired, failed and cancelled show "Cancelled" (expired and failed add their reason); refunded shows "Refunded"; the product lines were present in every case; the list labels never show a raw status.
**Not run (needs a browser, Stripe or the owner):** `next dev` and `next build`; a real Stripe test payment through the new checkout and webhook (account link, email, thank-you page); the cron route; the admin screens for the new Orders fields; an existing database with old test orders (delete `satsuki.db` and reseed if the admin complains, as the other agent's README says, only while no real orders exist).

### P4. Guest auto-registration (design only; owner asked to reduce friction)

What the owner asked: use the details already collected for a guest (email) to create the account automatically.
Plan, in small steps, for a later batch:

1. When a guest order is **paid** (not when unpaid), create a customer account for that email if none exists, with a random password the shopper never sees, and link the order and every earlier guest order with that email.
2. The order-received email carries a **"Set your password"** link (same signed-link approach as the existing create-account link, which already counts as email-verified). Until they set a password they can still see the order through the private link.
3. If an account already exists for that email, link the order to it and send the normal "view your order" link.
4. The "reminder toast" for an unfinished order can then find a returning guest through that account on any device.

Points that need the owner's decision before building (they change earlier decisions):

- Earlier decision 7 and the guest rules in Part E say a guest is **not** registered unless they choose to. Auto-registration reverses that. Is a notice or tick box at checkout wanted so shoppers know an account is being created (this also fits consent rules; the owner should confirm with their own legal advice, since this is a data-protection question)?
- Stripe's hosted page has no place for such a notice. The store-owned checkout form (Part E phase 1) would.
- What if the email address is mistyped or belongs to someone else? Only a password-setting link sent to that address gives access, so a wrong address gets no account access, but an unused account would exist.

### P5. Remaining task list

| Batch | Tasks |
| --- | --- |
| Done | T1 to T10c (this batch) |
| Next (owner to approve) | T11 bag wording default; T12 stock tests into the repo; T13 regenerate types and import map, full re-run; T14 owner browser and Stripe test; T15a to T15c manual confirmation; T16 to T20 reminder toast with countdown (Stripe first; shows old and new unfinished orders together, on every page) |
| Already covered | T21 (what the shopper sees after cancellation) was done inside T10a (decision P1.1); T22 (four steps) was done inside T10a |
| Needs a decision first | Guest auto-registration (P4) |
| Add-ons, later | Per-IP checkout limit; automatic Delivered; Razorpay and UPI QR resume; longer QR hold (Part K) |

### P6. What the owner must do to try this batch

1. Copy the changed files (listed in P7) into the project at the same paths; no new admin components, so `generate:importmap` is not needed.
2. Keep `PAYLOAD_SECRET` in `.env` (the app now refuses to start without it). Optional: `ORDER_HOLD_MINUTES` (31 to 1440, default 35) and `CRON_SECRET` (only if a scheduler calls the cron route).
3. Restart Stripe's listener with **four** events: `stripe listen --events checkout.session.completed,checkout.session.expired,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed --forward-to localhost:3001/store/webhook`
4. `npm run dev`. If the admin complains about the new Orders fields on test data, stop, delete `satsuki.db`, run `npm run seed` and `npm run seed:variants`, start again (only while no real orders exist).
5. **CMS caveat:** wording already saved in Account settings keeps its old value. To see the new defaults, clear (or edit) these fields: step 2 "Payment confirmed" to "Order processed"; step 3 "On the way" to "Shipped".
6. Walk the checks: pay with card 4242 and see the order become Paid, the email (if email is set up) and the thank-you page with the private link; close the Stripe page and see the stock held, then set "Expires at" in the past and run `npm run orders:expire`; cancel a paid order and confirm the stock does not change.

### P7. Files changed in this request

Source files (delivered in the `changed` folder, same paths as the project): `package.json`, `src/payload.config.ts`, `src/lib/access.ts`, `src/lib/inventory.ts` (new), `src/lib/orderFlow.ts` (new), `src/lib/secure.ts`, `src/lib/orderView.ts`, `src/lib/accountText.ts`, `src/collections/Orders.ts`, `src/collections/Users.ts`, `src/collections/Products.ts`, `src/scripts/expire-orders.ts` (new), `src/app/store/cron/expire-orders/route.ts` (new), `src/app/store/checkout/route.ts`, `src/app/store/webhook/route.ts`, `src/app/(frontend)/account/page.tsx`, `src/payload-types.ts` (regenerated). Plus `PROGRESS.md`.

---

## Change log

Updated after every request, newest last.

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 1 | Colour variants: swatches, image swap, enlarge, per-colour cart, checkout and webhook | See Part C | 🟡 |
| 2 | `progress.md` created | `progress.md` | ✅ |
| 3 | History wording made neutral for shared use | `progress.md` | ✅ |
| 4 | Variant seed script for UAT | `src/seed-variants.ts`, `package.json` script | 🟡 |
| 5 | Colour picker for all hex fields in the admin | `ColourField.tsx`, `Products.ts`, `SiteSettings.ts` | 🟡 |
| 6 | Standing rule: this file is updated after every request | `progress.md` | ✅ |
| 7 | Build error: import map could not find `ColourField`; added troubleshooting note to Part C | `progress.md` | 🟡 awaiting retest |
| 8 | Documented the photo fallback rule (variant photos, else product photos); no code change | `progress.md` | ✅ |
| 9 | Product page shows quantity stepper and remove icon after adding | `AddToCart.tsx`, `globals.in-bag.css` | 🟡 |
| 10 | Bag link under the add button / stepper on the product page, label editable in CMS | `AddToCart.tsx`, `site.ts`, `SiteSettings.ts`, `globals.bag-link.css` | 🟡 |
| 11 | Answered Stripe fee question; recorded payment-fee note in Part E | `progress.md` | ✅ |
| 12 | Compared Stripe vs Razorpay for an India-only store; no code change. Decision pending | `progress.md` | ⬜ |
| 13 | Compared fees with the previous Shopify store and worked out the customer-side price for one product; no code change | `progress.md` | ✅ |
| 14 | Pricing formula to match Instagram take-home and the free-delivery area question; no code change | `progress.md` | ⬜ decision pending |
| 15 | Recorded that Instagram is Kerala only and the website is all-India; outlined delivery-fee options | `progress.md` | ⬜ decision pending |
| 16 | Researched a UPI QR checkout option (fees, daily limits, confirmation); proposal only, no code change | `progress.md` | ⬜ awaiting go-ahead |
| 17 | Recorded the personal vs merchant UPI account type as a requirement for the future UPI QR option; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 18 | Designed how a UPI QR payment would be verified per order; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 19 | Confirmed the UPI QR checkout flow and added the order payment record (gateway response and UPI proof) as requirements; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 20 | Added the UTR verification and conditional screenshot rule as a requirement; verification source (manual or statement import) to decide | `progress.md` | ⬜ awaiting decision |
| 21 | Added bank statement upload, late-credit handling and screenshot reading as requirements; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 22 | Switched UPI QR proof to always-mandatory details plus a stored (unparsed) screenshot; private storage for screenshots; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 23 | Added customer-facing confirmation page, status emails (received, confirmed, recheck needed, rejected) and finance alert as requirements; email provider to decide; no code change | `progress.md` | ⬜ awaiting decision |
| 24 | Made 'Awaiting verification' the normal QR status; 'Recheck needed' only for real exceptions, flagged only after a covering statement is uploaded; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 25 | Reworked customer messaging principles and default wording to avoid worry; no code change | `progress.md` | ⬜ awaiting approval of tone |
| 26 | Added manual bell-triggered customer alerts for post-finance statuses, with bulk send, send log and per-email auto/manual setting; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 27 | Added one-trigger bulk alert send with preview, per-stage emails, batching and log; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 28 | Confirmed bulk-send defaults; added an open-decisions checklist to Part E | `progress.md` | ✅ |
| 29 | Decided to support Stripe and Razorpay together with CMS toggles; defined the unified order-first checkout and a five-phase build order; no code change | `progress.md` | ⬜ awaiting go-ahead and Razorpay test keys |
| 30 | Refined payment setup: one active gateway (Stripe or Razorpay), UPI QR first, method order and labels editable in the CMS; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 31 | Gateway keys and options configured from the CMS by admin role only, encrypted and write-only; no code change | `progress.md` | ⬜ awaiting go-ahead |
| 32 | Specified one-way encrypted secret handling for gateway keys (AES-256-GCM, server-only decryption, no read access); no code change | `progress.md` | ⬜ awaiting go-ahead |
| 33 | Full consolidation for multi-agent work: added working rules, expanded Part A (versions, commands, logo, hero fix, test card details), added file paths for the earlier CMS-editable build (C2), added Part F (the two colour-variant builds compared, verification record of what was and was not run, repo items to confirm) and Part G (collections, globals, routes, env vars, module reference); corrected the email action path; noted the merge-seed option in Part E. No code change | `progress.md` | ✅ |
| 34 | Resolved the open questions from Part F: repo uses Build A (`?v=`), email action is at `src/app/actions/Subscribe.ts` (reversed the path change in row 33), `seed:variants` gives every product four colours and has been run; confirmed home-page swatches change the image without changing the address; Build B marked reference only; added current test-data state (F4). Work files stay on hold until the next request. No code change | `progress.md` | ✅ |
| 35 | Recorded the owner's answers: repo checks confirmed (F3); delivery fees to be entered in the CMS (model proposed); email through a Google account (limits and App Password/OAuth2 facts checked online, account type and sender address still needed); bank statement sample deferred until after each module; no promised verification time shown to shoppers (messages follow the order state). Updated the open-decisions list and three customer-message bullets. No code change | `progress.md` | ✅ |
| 36 | Owner declined to start build phase 1 yet ("Not yet"); recorded on hold in the open-decisions list. No code change | `progress.md` | ⬜ on hold |
| 37 | New request: customer accounts with login and an order status page. Recorded as a requirement (accounts, mandatory access-rule fix, order linking, progress steps, courier fields, emails, dependencies); added working rule 8 and open decisions 7 to 9. Owner asked only to record it for now. No code change | `progress.md` | ⬜ on hold |
| 38 | Owner's answers recorded: customer login is email and password with forgot-password by email (decision 8); courier planning deferred to the next phase (decision 9); shoppers see only their own orders (strengthened with acceptance checks). Added requirements for customer login and password reset, and for CMS email settings with Google account and optional Resend provider, daily-limit safeguard, test send and a recommended build order. Guest checkout (decision 7) still open. No code change | `progress.md` | ⬜ on hold |
| 39 | Owner's decision recorded: guest checkout is allowed (decision 7). Added the guest checkout and private progress link requirement (details saved on the order, signed `/track` link, one safe view shared with the account page, create-account link in every guest email that counts as verified, confirmation page with copy and WhatsApp share), the new `ORDER_LINK_SECRET`, planned routes and Orders fields. Two points to confirm: partial hiding of the address on the link page, and the same-email linking rule. No code change | `progress.md` | ⬜ on hold |
| 40 | Owner confirmed both guest checkout points: partial masking of personal details on the private link page (default rules and a CMS switch recorded), and linking all earlier guest orders with the same email when an account is created from an emailed link. No open questions remain on accounts and order tracking apart from the go-ahead and the deferred courier planning. No code change | `progress.md` | ⬜ on hold |
| 41 | Owner said to proceed to build. Built customer accounts (email and password, forgot password, email confirmation), the private order progress page and account order pages with masking, guest links and create-account links, the rebuilt thank-you page, CMS email settings (Google account, optional Resend, encrypted secrets, test email, templates, daily limit, log), the order-received email, and the staff-only access fix for every collection and global. Tested logic, access and pages in a sandbox; forms, admin screens, real email and Stripe payment not run. Payment, delivery and UPI work stays on hold | See Part H and `PATCHES.md` | 🟡 |
| 42 | Analysed the repository (type-check passed, 0 errors); added AI agent rules at the top of this file (analyse first, code only when needed, append every detail); recorded code-versus-file differences, risks and a phased plan in Part I. No code change | `PROGRESS.md` (see Part I) | ✅ analysis; ⬜ plan awaiting owner answers |
| 43 | Reviewed the other agent's phase 1 changes (stock reservation, order-first Stripe flow). Their 12 tests pass and the code type-checks, but applying it as delivered overwrites `payload.config.ts` (removes accounts and security), drops account linking and the order-received email, leaks internal order fields to shoppers (confirmed by running), breaks the thank-you page URL and ignores the new statuses on the progress page. Integration plan recorded in Part J. No code change | `PROGRESS.md` (Part J) | ✅ review; ⬜ integration awaiting go-ahead |
| 44 | Owner decided when stock is restocked: only when the payment was never confirmed (mainly UPI QR orders not found in the bank statement); gateway-paid and verified orders are never restocked automatically. Recorded in Part K, with the effect on the other agent's hook (must skip paid orders) and on QR hold length (longer, CMS-set). No code change | `PROGRESS.md` (Part K) | ✅ decision; ⬜ integration awaiting go-ahead |
| 45 | Added code-generation rule 7 (small individual tasks, one at a time). Recorded: unpaid, expired and failed orders show shoppers only 'Order placed, processing'; per-IP checkout limit deferred as an add-on. Wrote the 14-task integration list (Part L), with what is left out. No code change | `PROGRESS.md` (rule 7, Part L) | ✅ planning; ⬜ awaiting go-ahead |
| 46 | Owner defined the shopper-facing stages: 'Order placed, processing' after any payment method, 'Order processed' once payment is confirmed (including late or manually verified UPI QR), then 'Shipped'. Order-placed email only after the shopper's payment step, if email is configured. Superseded task T10 with T10a to T10c; step label 'Payment confirmed' becomes 'Order processed'. No code change | `PROGRESS.md` (Part M) | ✅ planning; ⬜ awaiting go-ahead |
| 47 | Owner decided: Stripe and Razorpay orders confirm automatically ('Order processed'); manual confirmation also available. Planned manual confirmation to reuse the automatic confirmation steps, record who and when, and be staff-only; added tasks T15a to T15c. Noted that a hand-set Paid status today skips stock and payment fields. No code change | `PROGRESS.md` (Part N) | ✅ planning; ⬜ awaiting go-ahead |
| 48 | Owner decided: shopper steps are Order placed, Order processed, Shipped, Delivered (Packed hidden; Delivered set by staff, automatic Delivered is a later add-on). Abandoned payments get a toast with a countdown and a Continue button; the order cancels automatically at zero. Planned design and tasks T16 to T22; per-IP limit stays an add-on. Overrides L1 item 1 for abandoned orders. No code change | `PROGRESS.md` (Part O) | ✅ planning; ⬜ awaiting go-ahead |
| 49 | Owner decisions round 3: Cancelled notice with read-only reason and contact link after automatic cancellation; old and new unfinished orders shown together; toast on every page; guest auto-registration requested (design only, P4); work proceeds in batches of 10 tasks. Batch 1 approved (T1 to T10). | `PROGRESS.md` (Part P) | ✅ recorded |
| 50 | T1: `PAYLOAD_SECRET` start-up check added to the current config | `src/payload.config.ts` | ✅ `tsc` clean |
| 51 | T2: `isStaff` and `isAdmin` added to the single staff helper | `src/lib/access.ts` | ✅ `tsc` clean |
| 52 | T3: stock reservation and order-confirmation logic added | `src/lib/inventory.ts`, `src/lib/orderFlow.ts` | ✅ `tsc` clean; 12 of 12 stock tests pass |
| 53 | T4: expiry script, cron route, `orders:expire` script entry | `src/scripts/expire-orders.ts`, `src/app/store/cron/expire-orders/route.ts`, `package.json` | 🟡 `tsc` clean; cron and script not run |
| 54 | T5: new Orders collection; paid orders are never restocked; internal fields staff-read only | `src/collections/Orders.ts` | ✅ `tsc` clean; real-hook stock probe passed |
| 55 | T6: internal order fields hidden recursively for shoppers | `src/lib/secure.ts` | ✅ `tsc` clean; shopper probe 0 fields visible |
| 56 | T7: new Users and Products collections using the single helper | `src/collections/Users.ts`, `src/collections/Products.ts` | 🟡 `tsc` clean; admin screens not run |
| 57 | T8: new order-first checkout merged with the account link and `session_id` success URL | `src/app/store/checkout/route.ts` | 🟡 `tsc` clean; no Stripe run |
| 58 | T9: new webhook; account link and order-received email only after payment is confirmed | `src/app/store/webhook/route.ts` | 🟡 `tsc` clean; no Stripe run |
| 59 | T10a: four shopper steps; unpaid shows 'Order placed, processing'; expired and failed show Cancelled with reason (T21 and T22 covered here) | `src/lib/orderView.ts` | ✅ `tsc` clean; every status checked |
| 60 | T10b: wording defaults ('Order processed', 'Shipped', processing note, cancellation reasons), editable in the CMS | `src/lib/accountText.ts` | ✅ `tsc` clean; saved CMS text keeps old value (P6 item 5) |
| 61 | T10c: account order list uses the shared status label (no raw status); product lines on both order pages at every stage | `src/lib/orderView.ts`, `src/app/(frontend)/account/page.tsx` | ✅ `tsc` clean; checked |
| 62 | T3 rebuilt missing inventory and orderFlow, enabled SQLite transactions | src/lib/inventory.ts, src/lib/orderFlow.ts, src/payload.config.ts | Type-check failed on nullable stock, stale email type and tracking fields |
| 63 | T4 restored authenticated cron and CLI expiry | package.json, src/scripts/expire-orders.ts, src/app/store/cron/expire-orders/route.ts | Same type errors as T3 |
| 64 | T5 restored stock in staff edit transaction, protected paid history, fixed nullable fields and regenerated types | Orders.ts, inventory.ts, orderFlow.ts, payload-types.ts | Four tracking errors remain |
| 65 | T6 recursive internal field protection and server-controlled history | secure.ts | Four tracking errors |
| 66 | T7 protected role edits and published-only product access | Users.ts, Products.ts, secure.ts | Four tracking errors |
| 67 | T8 preserved account metadata and success URL, handled session save failure | checkout/route.ts | Four tracking errors |
| 68 | T9 gated links, email and cart clearing on payment, guarded duplicate events | webhook/route.ts, order.ts, customer.ts, order-complete/page.tsx | Four tracking errors |
| 69 | T10a safe unknown status and dates | orderView.ts | Five missing tracking text references |
| 70 | T10b added editable processing and cancellation wording | accountText.ts | Type-check passed |
| 71 | T10c shared labels on account list | account/page.tsx | Type-check passed |
| 72 | T11 updated only the two bag defaults | site.ts, SiteSettings.ts | Type-check passed |

## Part Q. T3–T11 repair and live verification, 6 Dec 2026

The supplied satsuki-current(1).zip only partially included Part P. Rows 52–61 are historical and do not describe the uploaded code. The original other agent's tests were absent. The user requested T3 through T11 and a running log. No later feature work is included.

### Checkpoint 1 — implementation complete, runtime checks in progress

- Ran npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0. Baseline tsc --noEmit reported 13 errors. Ran tsc --noEmit after each task above. Regenerated Payload types again after T11 and confirmed zero type errors.
- Part P supersedes the earlier expired and failed labels. The exact T11 sentence was absent, so the default now reads “Review your order total before paying at checkout.” Existing CMS overrides remain in effect.
- Next checks cover temporary SQLite data, access rules, stock, Stripe event simulations, expiry, shopper labels and packaging. No live Stripe, email or production database access.

### Checkpoint 2 — runtime verification

| Row | Check | Result |
| --- | --- | --- |
| 73 | Temporary SQLite probe via node --import tsx probe.mts | Duplicate order rollback, last-unit race, unpaid cancellation and repeat cancellation passed. The tsx CLI could not create an IPC socket, so Node loaded tsx directly. |
| 74 | Shopper API read with overrideAccess disabled | First run returned an empty statusHistory array. Added an afterRead hook to remove the key as well. Rerun passed for all 15 internal keys including nested variantId, and a different shopper saw zero orders. |
| 75 | Signed local Stripe fixtures, simulated provider and cron requests | Delayed and late payments, mismatch flag, duplicate confirmation, paid cancellation, failed payment release, protected pending sessions, once-only expiry and cron access passed. All nine known statuses plus an unknown status passed the label and item checks. Type-check passed. |

Next checks are the CLI expiry command, build and archive validation. The temporary probe is outside the delivered patch.

### Checkpoint 3 — final verification and handoff

| Row | Check | Result |
| --- | --- | --- |
| 76 | npm run orders:expire on the temporary database | Exit 0. There were no remaining due holds. The separate provider simulation in row 75 exercised actual release. |
| 77 | Order completion screen | Removed premature payment-success wording for pending and closed sessions. Reused the shopper progress view. tsc --noEmit and npm run build passed after this change. |
| 78 | Extended temporary probe, node --import tsx probe.mts | All checks passed again. No mail while unpaid and one mocked Resend request across simultaneous and repeated successful webhooks. Finance could not promote itself or read the gateway response. Shopper product edits were rejected. |
| 79 | Changed-file archive | Compared each included path against the supplied ZIP, verified ZIP integrity and checked extracted bytes against the working files. 22 files including this log. |

**T3–T11 implemented and locally checked.** Part P's “next” entry for T11 is superseded. T12 and later tasks remain outside this patch. No deployment or live payment was made. The temporary tests are independent checks, not a rerun of the absent 12-test suite.

**Apply and verify**

1. Back up the project and database. Extract the changed files at project root, preserving paths. Keep existing secrets and customer data. Test schema changes on a database copy first, including existing orders. This patch includes generated types but no production migration.
2. Keep PAYLOAD_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and NEXT_PUBLIC_SITE_URL configured. Follow P6 for the four Stripe events. The optional ORDER_HOLD_MINUTES defaults to 35 and is bounded to 31–1440.
3. Schedule npm run orders:expire or call GET or POST /store/cron/expire-orders with an Authorization header of Bearer followed by a space and CRON_SECRET. This patch does not provision a scheduler. Provider errors leave holds intact for retry.
4. Verify a Stripe test checkout, real email delivery, the admin screens and existing CMS wording. Saved wording overrides new defaults. These checks and existing-database migration were not run here. Duplicate email suppression was verified in one Node process. A crash between delivery and saving the sent marker or simultaneous workers can still cause a repeat.

## Part R. Source code delivery, 6 Dec 2026

| Row | Request | Verification |
| --- | --- | --- |
| 80 | Provide the approved T3–T11 code directly, with complete file contents grouped by task and a Git patch. | Re-ran tsc --noEmit successfully. Ran git apply --check and git apply against a fresh copy of satsuki-current(1).zip. All 21 resulting code and configuration files matched the previously tested ZIP byte for byte. |

The patch excludes this log so it can be updated independently. The source listing includes the generated Payload types. No application logic changed in this step. The runtime results and remaining checks in Part Q still apply. Apply either the patch or the previously supplied ZIP once.

## Part S. Existing SQLite upgrade failure, 7 Dec 2026

| Row | Investigation and repair | Result |
| --- | --- | --- |
| 81 | Recreated the optional-to-required users.role change on Payload 3.91 and SQLite. | The same CREATE INDEX users_updated_at_idx statement failed. The local nested error said the index already existed. A users-only restart passed, but a representative older orders table then failed on missing needs_review. The reported browser message did not include the nested cause. |
| 82 | Added repair-satsuki.mjs as a standalone utility for the T3–T11 schema. | Opens the local source read-only, backs it up into a separate temporary database and upgrades only that copy. Checks counts, original values, integrity and foreign keys. Refuses unknown columns, custom indexes or triggers on rebuilt tables, ambiguous staff roles, populated staging tables and existing output paths. |
| 83 | Ran node --check repair-satsuki.mjs and node repair-satsuki.mjs on three local SQLite fixtures using Node 24.22.3. Ran Payload startup via node --import tsx check.mts. | First prototype used the old nullable role and failed startup. Corrected target DDL from the tested T3–T11 database. All three corrected outputs booted with one users_updated_at_idx. Original files matched byte for byte. Paid order and line item survived in both fixtures containing them. Second startup and finance login passed via node --import tsx login.mts. Repeated output creation was refused. |

Stop the app and background writers, keep a separate backup, and use Node 24 from the project root. Run `node repair-satsuki.mjs ./satsuki.db` with the actual source path. On success point DATABASE_URI to the new file in the same directory, normally `file:./satsuki-t3-t11.db`. Start the app and verify staff login, orders, stock and settings before resuming writes. Keep the original file. Do not drop indexes, delete the database or reseed. Do not re-run this on every startup. This targets local SQLite only. No user database was supplied, so its exact state and underlying error remain unverified. No changes to the application or installed packages in this step.

## Part T. Repair download reissued, 7 Dec 2026

| Row | Request | Verification |
| --- | --- | --- |
| 84 | Reissued repair-satsuki.mjs after a download failure and added Satsuki-Repair.zip containing the same script. | Node 24 syntax check and a new run on a copied legacy fixture passed. Original bytes remained unchanged. The output passed SQLite integrity and foreign-key checks and retained the order item. Verified the ZIP contents byte for byte. No user database was accessed. |

## Part U. No-download repair option, 7 Dec 2026

| Row | Request | Verification |
| --- | --- | --- |
| 85 | Provided copyable repair-local.mjs code and a plain-text version after another download failure. Uses the patched project's own Payload config to generate a temporary schema. | Ran node --import tsx repair-local.mjs on Node 24 against a copy of the failed upgrade fixture. Compared the input to its original byte for byte. The output passed SQLite checks, Payload startup, paid order lookup and finance login. A second run refused to overwrite the output. No user database was accessed. |

Use this option only with the T3–T11 project installed, from the project root, with writers stopped. Run only one repair method. Keep the existing database and a backup.

## Part V. Repair script completion, 7 Dec 2026

| Row | Request | Verification |
| --- | --- | --- |
| 86 | Investigated a reported stall at the final cleanup block. | Removing the closing brace produced Unexpected end of input under node --check. With the brace present, a temporary log confirmed cleanup finished while Node resources were still open. The process exited after 9.45 seconds total locally. |
| 87 | Added a completion message and explicit success exit after the entire finally block in the copyable version. | Node 24 syntax check passed. A failed-upgrade fixture completed in 2.79 seconds, original bytes unchanged. A repeat run returned exit 1 for existing output. The user's actual console output is unknown. Do not rerun if Verified copy created was printed. |

## Part W. Repair confirmation and remaining work, 7 Dec 2026

| Row | Update | Status |
| --- | --- | --- |
| 88 | Owner reported the repair is working. Reviewed remaining work against Parts N–V. | Repair issue resolved by owner report. Browser checkout, Stripe test payment, email delivery and recurring expiry scheduling remain unconfirmed. Planning only, no code changed. |

Recommended order is T12 permanent regression tests (include a legacy SQLite upgrade case), T13 regenerate types and import map and rerun checks, T14 browser and Stripe test-mode verification, T15a–c staff payment confirmation with audit and stock tests, then T16–T20 unfinished checkout reminders and resume. Keep unpaid checkout ownership separate from paid order linking. T11 is complete and T21–T22 were included in T10. Guest auto-registration remains a separate decision.

## Part X. Stage 2A verification, 7 Dec 2026

| Row | Task | Result |
| --- | --- | --- |
| 89 | T12 permanent suite, requested as part of Stage 2A | Added npm run test:orders, a dedicated test tsconfig, explicit tsx development dependency and isolated SQLite fixtures. The previously referenced test files were absent. The replacement suite passed 20/20 on Node 24.22.3, including the first 12 inventory cases, signed event simulations, permissions, status labels, cron and the legacy upgrade. The partial legacy fixture retains staff, orders, line items and the duplicate-index scenario. Test type-check passed. |

T13 regeneration and fresh checks are running. T14 will use a disposable store. This workspace has no configured Stripe test account credentials.

| Row | Task | Result |
| --- | --- | --- |
| 90 | T13 regenerate and verify | npm run generate:types and npm run generate:importmap completed. No generated file differed from the T3–T11 version. Both tsc --noEmit and tsc -p tests --noEmit passed. npm run test:orders passed 20/20 again. npm run build passed. |
| 91 | T14 setup | Created a disposable SQLite storefront with synthetic colour images, a one-unit variant and test identities. The installed Chromium launcher lacked a binary, so a separate local headless Chromium was provisioned outside the app. Payment simulation is isolated to the browser test process. No Stripe account, real email or customer database is connected. |

| Row | Task | Result |
| --- | --- | --- |
| 92 | T14 Chromium checks on Next.js 16.5 | Desktop and mobile touch emulation passed. Verified home and shop swatches, image swaps, zoom, selected colour, gallery, bag link, stepper, removal, separate bag lines, overstock rejection, subscriber persistence, staff collections, payment and stock groups, two-way picker and saved theme. A 1920px synthetic hero verified resolution only. The dev server also served /shop with HTTP 200, with warnings fetching Google fonts in this environment. |
| 93 | T14 local payment simulation | After correcting the transport stub and newsletter selector, the browser checks passed. Two independent browser contexts competed for one unit. Exactly one went to checkout, the other was refused, and duplicate expiry restored one unit. Guest checkout kept the bag until a signed success event, then refreshed and cleared it. The private link worked and an altered token returned 404. A signed-in purchase linked after payment and the account showed only its own order. |
| 94 | T14 external sign-off remains open | No Stripe test credentials or connected Stripe account were available. No hosted payment, genuine Stripe webhook forwarding or inbox delivery was tested. Added tests/verify-stripe.mjs and tests/STAGE-2A.md. The read-only checker passed mocked lookups for both buyer types and rejected a non-test key. It reads a test session and local order only. No credentials are included. |
| 95 | Clean delivery check | Applied the eight-file Stage 2A package to a fresh copy of the upload plus T3–T11. Ran npm ci --offline --ignore-scripts --no-audit --no-fund, npm run test:orders and the test type-check. All 20 tests passed again. ZIP integrity and file bytes checked. No application source files changed. |

Stage 2A status: T12 and T13 complete. T14 local checks passed, external verification pending. No changes to production data, payment settings or deployment. The browser harness was local only. No manual confirmation or reminder features were started.

---

## Part Y. Integrated roadmap and guest account design · 7 December 2026

### Current roadmap

The code record determines what has shipped in the project files and what was tested. The refined plan determines the intended guest experience. A recorded design decision does not authorize implementation. The most recent verified application baseline is the T3–T11 repair plus Stage 2A.

| Work | Current state | Evidence or remaining action |
| --- | --- | --- |
| T1–T11 · Checkout, inventory, permissions and tracking | Implemented | Parts Q–R replace the incomplete delivery assessment in Part P. Parts S–W cover the SQLite upgrade and owner confirmation. |
| T12–T13 · Permanent tests, types and build | Complete locally | Part X, rows 89–95. The replacement suite passed 20/20 on the working project and a clean copy. Type checks and the production build passed. |
| T14 · Checkout acceptance | Partly verified | Chromium passed locally with simulated payment transport. Complete hosted Stripe test-mode purchases as a guest and signed-in shopper, verify actual webhook delivery, check stock and the receipt inbox, and inspect the real hero image. Use `tests/STAGE-2A.md` and `tests/verify-stripe.mjs`. Confirm the expiry schedule separately. |
| Stage 2B · T15a–T15c | Planned, awaiting approval | Part N covers manual confirmation by staff, audit fields, once-only stock reconciliation and access tests. Whether to add a per-gateway automatic-confirmation switch remains open in N4. |
| Stage 2C · T16–T20 | Planned, awaiting approval | Parts O and P cover signed browser proof, multiple unfinished orders, countdowns across the store, Stripe resume and return to the bag. Keep ownership of an unfinished checkout separate from account linking after payment. |
| T21–T22 · Cancellation and shopper progress | Covered by T10 | Preserve the cancellation reason and contact link. The four steps are Order placed, Order processed, Shipped and Delivered. Packed maps to Order processed. |
| T23–T32 · Guest accounts | Owner direction recorded. Design decisions remain open. | Use the consolidated plan below. No automatic account creation or browser-bound password setup has been delivered. |
| Store checkout and payment settings | Planned separately | Part E covers address capture, delivery charges, admin-only encrypted gateway settings, connection tests, test/live switching and drag-to-reorder payment methods. One online gateway may run alongside UPI QR. Stripe currently uses environment configuration. Razorpay and UPI QR remain unbuilt. |
| Later work | Deferred | See Parts E, I, K and P for QR verification windows, finance alerts, status emails, courier support, automatic delivery updates, checkout rate limits and production scaling. |

**Next verification priority.** Finish the external portion of T14. The test-email route discrepancy below affects the admin test button. Check actual order receipt delivery independently. No new feature work was started in this merge.

### Open findings

| Finding from the planning review | Current disposition |
| --- | --- |
| Admin test email | Confirmed by source inspection. `src/components/admin/EmailTest.tsx` posts to `/store/admin/test-email`. The route at `src/app/store/test-email/route.ts` serves `/store/test-email`. Align the paths and verify admin success and rejection of unauthorized requests before relying on the button. No fix or send was performed here. |
| Subscriber access | `src/collections/Subscribers.ts` still uses permissive local rules. The active wrapper in `src/lib/secure.ts` applies staff-only API access. Keep the storefront signup action working if the collection is brought into line with the wrapper. Products already uses the shared staff helper. |
| Order helper filename | Use `src/lib/order.ts`. The plural name in Part H is historical. |
| Original stock tests | The original 12-test folder was absent from the uploaded project. The current 20-test suite is independent. Its results are recorded in Part X. |

### Guest account flow

**Current behaviour.** A guest can check out without setting a password. The current Stripe flow waits for payment confirmation before linking an order or sending the receipt. A guest without an eligible existing account can use the private tracking link and choose to register. The private link was verified locally in T14.

**Owner direction for future work.** Keep checkout password-free. Automatically create an account for a new guest after the agreed payment step. Send an account link in the receipt and also offer setup on the thank-you page. This supersedes the earlier opt-in-only design in Part E and the email-only version of the refined plan. The proposed verification requirement below supersedes P4’s suggestion to attach earlier orders immediately.

| Moment | Proposed behaviour | Access boundary |
| --- | --- | --- |
| Before checkout | Explain automatic account creation through editable wording on the bag page. Decide whether an explicit choice is needed. | The notice can appear before Stripe redirects the shopper. |
| Payment step | For a gateway, wait for confirmation. For future UPI QR, the proposed trigger is submission of payment details. | Merely creating an unpaid order never triggers registration. QR submission and bank verification are separate events. The QR trigger still needs approval. |
| New email address | Create one flagged customer account with a random password the shopper never sees. Link the current order. | Replayed events must reuse the account and avoid duplicate receipts. Staff should be able to identify automatically created accounts that still need setup. |
| Existing account | Send the normal account order link and direct the shopper to log in. | The return page must never reset an existing password or sign someone into an existing account. |
| Receipt | Replace the new guest’s private tracking and registration links with a signed, expiring, single-use account link. | Using the emailed link proves control of the address. Earlier guest orders may be linked only after email verification. |
| Original checkout browser | Show a setup button or an inline password field once a short-lived signed proof matches this order. Display a masked email address and a contact option. | A Stripe return URL alone is insufficient. Browser setup leaves the email unverified and permits access to this order only. Setup must be single-use and safe on refresh. |
| Different device, cleared proof or expired proof | Show “Check your email” and a contact option. Plan a staff resend action. | No password setup from the return URL alone. Preserve no-cache, no-index and no-referrer behaviour on the return page. |
| Email unavailable or mistyped | Provide support and a resend path. On-screen setup can still give a new guest access to this purchase. | Do not imply a failed email was delivered. Correcting an address or recovering access must not expose another customer’s order history. |
| Existing private links | Decide whether to retain `/track` for past orders and staff-assisted recovery. | Under the proposed flow, new guest receipts and the thank-you page stop exposing a copyable private tracking URL. |

**Cross-feature dependency.** T16 identifies unfinished checkouts and T30 proves eligibility for account setup. A reminder must not grant password-setting access. A returning guest may have several unpaid orders before an account exists. Do not assume a paid-order account link is available for those reminders.

### Guest account tasks

These are planned tasks, not completion claims. T27 appears once with the later on-screen requirement incorporated. The proposed sequence below makes the dependencies explicit without changing the task IDs.

| ID | Deliverable and acceptance condition | Planned files or area |
| --- | --- | --- |
| T23 | Issue expiring, single-use account setup links. Flag automatically created customers and track whether setup is complete. | `src/lib/orderToken.ts`, `src/collections/Customers.ts` |
| T24 | At the approved trigger, find or create one customer and link the current order once. Defer earlier guest orders until mailbox verification. | `src/lib/order.ts`, `src/lib/customer.ts` |
| T25 | Add the password setup page and action. Apply the owner’s decision on first-click login. | `src/app/(frontend)/account/`, `src/app/actions/account.ts` |
| T26 | Update guest receipt templates to use `{accountLink}`. Retain the existing-account login path. | `src/lib/emailTemplates.ts` and editable email templates |
| T28 | Add editable advance notice on the bag page. Keep the default and CMS field together. | `src/components/CartView.tsx`, `src/lib/site.ts`, `src/globals/SiteSettings.ts` |
| T30 | Issue short-lived, order-specific proof to the checkout browser. | `src/app/store/checkout/route.ts`, `src/lib/orderToken.ts` |
| T27 | Show setup on the thank-you page only when proof matches. Show masked email, contact and fallback instructions otherwise. | `src/app/(frontend)/order-complete/page.tsx`, `src/lib/accountText.ts` |
| T31 | Implement browser-based setup for new accounts. Block existing-account takeover, keep the email unverified and restrict access to this order. | `src/app/actions/account.ts` and the chosen setup page or component |
| T29 | Test duplicate events, account reuse, expiry, mistyped addresses and linking old orders only after email verification. | `tests/` |
| T32 | Test missing, mismatched, expired and reused browser proof, existing accounts, repeat visits and separation of current and historical orders. | `tests/` |

The refined plan also calls for staff resend and dormant-account filtering. These have no separate task IDs yet. Include them in scope review before implementation.

### Owner decisions

The two requested setup channels are recorded. The following seven details remain open. Suggestions are included for discussion only.

| # | Decision needed | Proposed starting point |
| --- | --- | --- |
| 1 | When should registration run for each payment method? | Gateway confirmation and, for future QR orders, submission of payment details. Confirm the QR exception explicitly. |
| 2 | Should the first emailed-link visit open the account immediately or require a password first? | The planning source suggests immediate access with password setup later. Decide before T25. |
| 3 | What happens to old private tracking links and staff recovery? | Retain existing links and a staff-only fallback while removing them from new guest messages. |
| 4 | How should shoppers be told about automatic registration? | Decide between editable advance notice on the bag page and an explicit choice. |
| 5 | How long should each link or proof last? | Seven days was suggested for email, followed by password recovery. Set a shorter browser-proof lifetime separately. |
| 6 | What should the thank-you page show? | Choose a button opening the password page or an inline password field. |
| 7 | What can a shopper access before confirming their email? | Limit browser setup to the current order and require email verification for older orders. Keep existing-account protections in either interface. |

### Merge record

Both sources share Parts A–P and change-log rows 1–61. The code record keeps its original Parts Q–X and rows 62–95. References to planning Parts Q–T below refer only to the supplied planning file. The planning branch’s startup failures describe earlier snapshots and do not reopen completed tasks.

| Row | Planning source | Reconciliation |
| --- | --- | --- |
| 96 | Planning Q, original row 62 · 6 Dec | The other agent reported 15 type errors on `satsuki-current.zip`. Only T1 was complete. T5, T8, T9 and T10a lacked dependencies. T2, T3, T4, T6, T7, T10b and T10c were missing. Import-map generation failed on inventory. Those findings qualify Part P’s original delivery claims. The remaining source discrepancies are listed under Open findings. |
| 97 | Planning R, original row 63 · 6 Dec | The agent restored the two shared access aliases and reported five passing role cases. Type errors fell from 15 to 13. This matches the later starting point in `satsuki-current(1).zip`. Proposed T3a–T3e covered identifiers, stock planning, transactions, payment confirmation and expiry. Parts Q–R delivered those functions. T3f became part of T12. The old choice between recovering and rebuilding files is closed. |
| 98 | Planning S, original row 64 · 7 Dec | Recorded automatic registration, guest account links, T23–T29 and five decisions. Preserved as future requirements. |
| 99 | Planning T, original row 65 · 7 Dec | Added the second setup channel, revised T27, added T30–T32 and two decisions. The thank-you page proposal now includes browser proof and account protections. |
| 100 | Consolidation · 7 Dec 2026 | Compared the two documents, retained the shared history once, checked the email route and collection access rules against the available source, and separated completed work from planned changes. Only `PROGRESS.md` changed. No application code was generated, no migrations ran and no tests were rerun for this documentation merge. |

## Part Z. Store owner overview update, 7 Dec 2026

Updated `SATSUKI-store-overview.md` against Parts X and Y. The guide explains Stage 2A stock holds and tracking, product-level pricing, staff access and the remaining T14 checks. It separates planned CMS payment ordering, manual confirmation, reminders and guest account setup from current features. The fee example uses an illustrative rate.

| Row | Date | Change |
| --- | --- | --- |
| 101 | 7 Dec 2026 | Revised all 18 sections, checked internal links, tables, seven guest account decisions and pricing arithmetic. Hosted Stripe checkout, genuine webhooks, scheduled expiry and inbox delivery remain open. Documentation only. No application changes or new runtime tests. |

## Part AA. Coding still to do, refreshed from Part Y · 8 December 2026

The owner shared this merged file as the current state. This part only restates what remains to be coded, using Part Y as the source. It supersedes the earlier consolidated list (the Part U in the planning branch, which counted T3 to T11 as missing). No code was written or run, and nothing in Parts A to Z was changed.

### Already implemented (do not recode)

T1 to T13, including the stock holds, order confirmation, permissions, shopper tracking, the SQLite repair, the 20-test suite, types and production build (Parts Q to X).

### Small code fixes open now

| Item | What | Files |
| --- | --- | --- |
| Test email path | The admin "Send test email" button posts to `/store/admin/test-email` but the route serves `/store/test-email`. Align the two, then check success for an admin and rejection for everyone else | `src/components/admin/EmailTest.tsx` or `src/app/store/test-email/route.ts` |
| Subscribers rules | The collection file still carries permissive rules; the wrapper in `secure.ts` is what makes it staff-only. Bring the file in line, keeping the storefront sign-up action working | `src/collections/Subscribers.ts` |

### Not coding (needed before launch)

- **T14 external sign-off:** a hosted Stripe test purchase as a guest and as a signed-in shopper, real webhook delivery, the order-received email arriving, and a look at the real hero photo (use `tests/STAGE-2A.md` and `tests/verify-stripe.mjs`).
- **Expiry schedule:** switch on a scheduler for `npm run orders:expire` or the cron route (`CRON_SECRET`); the patch does not provision one.

### Planned code, awaiting approval (in this order)

| Stage | Tasks | Notes |
| --- | --- | --- |
| 2B | T15a, T15b, T15c: "Confirmed by" record, staff change to Paid runs the confirmation steps, tests | Open: whether to add a per-gateway automatic-confirmation switch (Part N4) |
| 2C | T16 to T20: signed browser proof for an unfinished order, time-left endpoint, Stripe resume route, countdown message, return from Stripe to the bag | T21 and T22 are already covered by T10 |
| Guest accounts | T23 to T32 (T27 appears once, with the on-screen setup included), plus two unnumbered items: a staff "resend link" action and a filter for automatically created accounts that never set a password | Seven owner decisions in Part Y must be answered first; T24 and T30 touch the order-confirmation code |
| Checkout and payment settings | The store's own checkout form with address and delivery fees; the admin Payments section (one gateway, method order and labels, encrypted keys, test or live banner); Razorpay; UPI QR with proof, private screenshots and UPI accounts; bank statement upload | Not yet split into numbered tasks |
| Later | Status emails with the bell and bulk send, courier tracking links, automatic Delivered, checkout rate limits, production database, cloud image storage, separate staff and shopper sign-in, GST | See Parts E, I, K and P |

### Suggested next step

Finish T14 outside the sandbox, fix the two small items above, then decide the seven guest-account questions in Part Y so Stage 2B and the guest tasks can be split into small coded steps.

| Row | Date | Change |
| --- | --- | --- |
| 102 | 8 Dec 2026 | Owner shared the merged file as current. Added Part AA with the refreshed list of remaining code, the two small open fixes and the stages awaiting approval. Documentation only. No code written, no tests run |

## Part AB. Subscribers rules fixed in the file · 8 December 2026

One of the two small open fixes in Part AA. Only `src/collections/Subscribers.ts` changed.

| Row | Change | Result |
| --- | --- | --- |
| 103 | Replaced the permissive rules (`Boolean(req.user)` for read, update and delete, and `() => true` for create) with `staffOnly` from `src/lib/access.ts` for all four operations. The `secure.ts` wrapper is left as it is, so the rule is now stated in both places. | Type-check: no new error and none that mention the file. Access check: a visitor and a shopper are refused all four operations, staff and finance staff are allowed all four. Local API, run the way the storefront sign-up does it: a subscriber is saved. Through the API rules: a visitor cannot add or read, a shopper cannot read, staff can read. Over HTTP on a dev server: anonymous `POST` and `GET` on `/api/subscribers` both return 403. |

Why sign-up still works: `src/app/actions/Subscribe.ts` is the only code that uses the collection, and it saves through Payload's local API, which does not apply these rules. Closing public `create` also stops anyone posting addresses straight to the API.

Not tested: the collection file's rules on their own, without the `secure.ts` wrapper (the wrapper was active in the sandbox, so the combined result is proven and the file's own rules were checked separately by calling them directly); the real sign-up form in a browser. Applied to a copy of the older snapshot and to the sandbox project, not to your current repository.

Still open from Part AA: the admin test-email path.

| Row | Date | Change |
| --- | --- | --- |
| 103 | 8 Dec 2026 | `Subscribers.ts` brought in line with the staff-only rule; tested as above. One file changed, plus this part |

## Part AC. "Implement the next 5 tasks": task 1 done, tasks 2 to 5 held back · 8 December 2026

### AC1. Request and what was decided

The owner asked for the next five tasks to be implemented. Taking them in the order of Parts AA and Y, the five are:

| # | Task | What |
| --- | --- | --- |
| 1 | Test-email path | Make the admin "Send test email" button reach the route |
| 2 | T15a | "Confirmed by" record on the order (automatic or manual, who, when, staff-read only) |
| 3 | T15b | A staff change of an order to Paid in the admin runs the same confirmation steps as the automatic path |
| 4 | T15c | Tests for manual confirmation |
| 5 | T16 | Remember an unfinished order in the browser with a signed code, and find it by account for logged-in shoppers |

**Task 1 was implemented. Tasks 2 to 5 were not.** Rule 1 says to read the relevant code before acting. Tasks 2 to 5 change or call `src/collections/Orders.ts`, `src/lib/orderFlow.ts` (including `confirmPayment`), `src/lib/inventory.ts`, `src/lib/order.ts`, the checkout and webhook routes, and the `tests/` suite. Those are the files written and verified by the other session (Parts Q to X). They are not available in this session: the only repository copy here is the older snapshot, which has none of `inventory.ts`, `orderFlow.ts` or `tests/`, and its `Orders.ts` predates that work. Writing against signatures guessed from this file would risk conflicting with the real code, so nothing was written for them.

### AC2. Task 1: test-email path (done)

- **Cause:** `src/components/admin/EmailTest.tsx` posted to `/store/admin/test-email`; the route file in the repository is `src/app/store/test-email/route.ts`, which serves `/store/test-email`.
- **Change:** one line in `src/components/admin/EmailTest.tsx`: the address is now `/store/test-email`. No file was moved, and the route was not changed (it already checks for an admin, validates the address and sends).
- **Run (sandbox laid out like the repository, with a fake mail server and the Google provider pointed at it):**
  - `tsc --noEmit`: 0 errors (after clearing a stale `.next` build cache that still remembered the route's old location; this is a sandbox artefact, but if `tsc` ever reports a missing `admin/test-email/route.js` module, delete `.next`).
  - Old address `/store/admin/test-email` with an admin login: **404** (the bug).
  - New address, nobody logged in: **403** "Not allowed."
  - New address, a shopper logged in: **403** "Not allowed."
  - New address, admin, text that is not an email address: **400** "Enter a valid email address."
  - New address, admin, valid address: **200** "Test email sent to …", and the fake mail server received one message with the subject "Test email from your store".
- **Not run:** the button clicked in a real admin screen in a browser; a real Gmail or Resend send. The change was applied to the sandbox, not to the owner's repository.

### AC3. What is needed to do tasks 2 to 5

Upload the current repository (the zip the other session worked from), or at least these paths: `package.json`, `src/collections/Orders.ts`, `src/lib/orderFlow.ts`, `src/lib/inventory.ts`, `src/lib/order.ts`, `src/app/store/checkout/route.ts`, `src/app/store/webhook/route.ts`, `src/app/(frontend)/order-complete/page.tsx`, `src/app/(frontend)/cart/page.tsx` and the `tests/` folder. With those, the order becomes T15a, T15b, T15c, then T16, each one change at a time with a type-check and the test suite after each. Open question N4 (whether to add a per-gateway automatic-confirmation switch) can be settled before T15b or left out.
Not affected by this and still waiting on the owner: the seven guest-account decisions in Part Y.

| Row | Date | Change |
| --- | --- | --- |
| 104 | 8 Dec 2026 | Task 1 of 5 done: the test-email button's address corrected (one line in `EmailTest.tsx`), tested as in AC2. Tasks 2 to 5 (T15a, T15b, T15c, T16) not done because the current repository is not available in this session; the files needed are listed in AC3. The test-email item in Part AA is now closed |

---

## Part AD. T15a to T15c (manual payment confirmation) and T16 (unfinished-order memory) · 8 December 2026

Request: do T15a, T15b, T15c and T16 one at a time, working from the current repository files the owner shared (`Orders.ts`, `orderFlow.ts`, `inventory.ts`, `order.ts`, the checkout and webhook routes, the thank-you page, `package.json`, the repair script and this log). Each task was type-checked before the next began. Part AC task 1 (test-email path) is already closed there; the owner's note "up to that is already done" is taken to mean everything before T15a.

### AD1. Assumptions made (change them if wrong)

- **Open question N4 (per-gateway automatic-confirmation switch):** not built. Automatic confirmation stays always on, and manual confirmation is the backup, as N4 suggested.
- **T16 "find it by account":** an unpaid order must not be linked to the shopper's account (Part Y: unfinished-checkout ownership stays separate from account linking after payment; the shopper read rule keys on `customer`). So T16 adds a separate staff-only field `startedByCustomer` instead of using `customer`.
- **Several unfinished orders at once** (owner decision P1.3): the browser keeps up to five codes, newest first, not just one.
- T16 was split into T16a to T16d because it touches a helper, a collection field, the checkout route and a lookup.

### AD2. What was built (one task at a time; type-check after each)

| Task | What changed | Files |
| --- | --- | --- |
| T15a | "Payment confirmed" record on the order: how (automatic or by hand), who (staff member) and when, all staff-read only and read-only in the admin. The automatic path now stamps "automatic" and the time | `src/collections/Orders.ts`, `src/lib/orderFlow.ts` |
| T15b | A staff member setting a never-paid order to Paid, Packed, Shipped or Delivered now runs the same steps as the automatic path: stock is taken again if the hold had been given back (flagged for review if there is none left), paid time and amount are filled in, and "confirmed by" and the time are recorded. A review note is added when there is no payment-provider record or the order had been cancelled. Only a logged-in staff member (admin or finance) triggers it; server code (webhook, expiry) and orders that were already paid are untouched; confirming twice or moving on to Packed changes nothing more. The status field now explains this in the admin | `src/lib/orderFlow.ts` (new `manualConfirmation`, `MANUAL_PAID`), `src/collections/Orders.ts` |
| T15c | Tests (new file, its own throw-away database): automatic record; manual after expiry takes stock once and records who and when; confirming twice or moving to Packed changes nothing; no second stock take while the hold is active; no stock left still confirms but flags the order; server-code change not recorded as manual; a shopper cannot change a status; a shopper never receives the new fields or other internal fields | `tests/manual-confirm.test.mts` |
| T16a | Signed unfinished-order code: built on the existing signed, expiring codes; good only for that order and only until the hold ends; a cookie list of up to five, genuine codes only, dead ones dropped when adding; cookie is `httpOnly`, `sameSite=lax`, `path=/`, `secure` on https, lasts the hold plus a minute | `src/lib/pendingOrders.ts` (new) |
| T16b | New staff-only field "Checkout started by" (the logged-in shopper who began the payment). It does not give access to the order | `src/collections/Orders.ts` |
| T16c | Checkout records `startedByCustomer` for a logged-in shopper and sets the cookie, only after the Stripe payment page exists. A failed start leaves no cookie | `src/app/store/checkout/route.ts` |
| T16d | `findUnfinishedOrders`: finds orders still awaiting payment, still holding stock and not past their hold, matched by this browser's genuine codes or by the logged-in shopper's account. Returns only order number, expiry and seconds left | `src/lib/pendingOrders.ts` |
| T16 tests | Codes: valid, borrowed, edited, made-up, expired, garbage, newest five, no duplicates, cookie options. Lookup: by browser, by account on another device, not for someone else, forged code finds nothing, paid, expired, cancelled and past-hold orders not offered, and a shopper cannot see an unpaid order or the new field | `tests/pending-orders.test.mts` |

### AD3. What was run

Sandbox: the repository copy from before this step, with the owner's shared current files laid over it (`Orders.ts`, `orderFlow.ts`, `inventory.ts`, `order.ts`, checkout, webhook). Two files I was not given (the cron route and the expiry script) were replaced by minimal stand-ins so the type-check could run; those stand-ins and one config line mirroring the owner's T3 "enable SQLite transactions" (`transactionOptions: {}`) are sandbox-only and are **not** delivered. Node 22.23, Payload 3.91, Next 16.

- `tsc --noEmit`: clean at the baseline, after every task, and at the end. `generate:types` ran after the new fields (it knows `confirmedVia`, `confirmedBy`, `confirmedAt`, `startedByCustomer`).
- `node --import tsx --test tests/manual-confirm.test.mts tests/pending-orders.test.mts`: **18 of 18 pass** (8 and 10).
- Mutation check: with the manual-confirmation step switched off, 5 of the 8 manual tests failed; restored, all pass.
- Checkout route on a real dev server (Stripe unreachable from the sandbox): too many items returns 409 with no cookie; a valid bag returns 502 with **no cookie**, stock back to 5 and the order Cancelled and no longer holding stock.

**Not run:**

- The owner's own test suite (`npm run test:orders`, 20 tests): not available here, so not re-run. Run it after applying.
- `npm run build`; the admin screen (choosing Paid on an order and saving, and how the new read-only fields look).
- The **success** path of checkout (cookie set and `startedByCustomer` saved), because it needs a real Stripe response. It is two lines around the tested helper, but unproven end to end. Check once with a Stripe test purchase: the browser should hold a `satsuki-pending` cookie, and the order should show "Checkout started by" when a shopper was logged in.
- A real email or webhook.

### AD4. Known gaps and decisions for the owner

1. **No confirmation pop-up before a manual confirm.** N2 item 3 asked for one. A pop-up needs a custom admin component; the Save button in the admin is the explicit action, and the status field now says what choosing Paid does. Say if a real confirmation dialog is wanted (it would be its own small task).
2. **Manual confirmation does not send the order-received email or link an account.** Those need the order to be read after it is saved, and the admin save has not been committed yet when the hook runs. An unpaid Stripe order also usually has no customer email until Stripe confirms, so there is often nothing to send to. This fits the later status-email and bell phase, or a small "send order-received email" action. Not decided.
3. `amountPaid` **on a manual confirmation is set to the order total**, since staff said the money arrived. If a different amount was actually received, edit it by hand.
4. T16 only remembers; nothing shows the shopper anything yet. The time-left endpoint, resume route, countdown message and return from Stripe are T17 to T20 (not started).
5. A cookie is cleared only when it expires; a paid order is simply no longer offered because the lookup checks the status.

### AD5. How to apply

1. Copy the six files below into the project at the same paths (`src/lib/pendingOrders.ts` and the two `tests/` files are new).
2. `npm run generate:types` (the new Orders fields need it; `payload-types.ts` is not delivered because the sandbox copy differs from yours), then `npx tsc --noEmit`.
3. Run the two new test files: `node --import tsx --test tests/manual-confirm.test.mts tests/pending-orders.test.mts` (they build their own temporary database and need `public/satsuki-logo.png`). If you want them in `npm run test:orders`, add them to that script.
4. Run your existing `npm run test:orders` and `npm run build`.
5. Existing SQLite databases: four new nullable columns on orders (`confirmed_via`, `confirmed_by_id`, `confirmed_at`, `started_by_customer_id`). Payload adds them on the next development start; use a copy first, and the repair script's rules (Part S) if the start complains. No data is rewritten.
6. Check by hand: in the admin, take an expired order, set it Paid and Save, and confirm stock goes down once and "Confirmed by" shows your name. Then a Stripe test purchase for the cookie (AD3).

### AD6. Files changed in this request

`src/collections/Orders.ts`, `src/lib/orderFlow.ts`, `src/lib/pendingOrders.ts` (new), `src/app/store/checkout/route.ts`, `tests/manual-confirm.test.mts` (new), `tests/pending-orders.test.mts` (new). This snippet is for the end of `PROGRESS.md`.

### Change-log rows to add (the log's last row is 104)

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 105 | T15a: "Payment confirmed" record (how, who, when), staff-read only; automatic path stamps "automatic" | `Orders.ts`, `orderFlow.ts` | ✅ `tsc` clean; tests pass |
| 106 | T15b: staff setting a never-paid order to Paid or later runs the same steps as automatic (stock retaken once, paid time and amount, confirmed by and when); no email or account link on a manual confirm | `Orders.ts`, `orderFlow.ts` | 🟡 `tsc` clean; tests pass; admin screen not run |
| 107 | T15c: 8 tests for manual and automatic confirmation and shopper privacy (5 fail with the step switched off) | `tests/manual-confirm.test.mts` | ✅ 8 of 8 pass |
| 108 | T16a: signed unfinished-order code and cookie list helpers | `src/lib/pendingOrders.ts` | ✅ `tsc` clean; tests pass |
| 109 | T16b: staff-only "Checkout started by" field on orders (not the shopper's order link) | `Orders.ts` | ✅ `tsc` clean; types regenerated |
| 110 | T16c: checkout records the shopper and sets the cookie after the payment page exists | `src/app/store/checkout/route.ts` | 🟡 `tsc` clean; failure paths run on a dev server; success path needs a Stripe test |
| 111 | T16d: lookup of a shopper's unfinished orders by browser code or account, plus 10 tests | `pendingOrders.ts`, `tests/pending-orders.test.mts` | ✅ 10 of 10 pass |

---

---

## Part AE. Owner answers on manual confirmation, and T15d (confirmation dialog) · 8 December 2026

### AE1. Owner decisions recorded (answers Part AD4 items 1 and 2)

1. **Confirmation dialog before a manual confirm: yes.** Built as T15d (below). This replaces the "no pop-up" gap in AD4 item 1.
2. **Order-received email and account link for a manually confirmed order: handle in the email phase.** Not built now. Recorded as a requirement of the status-email, bell and bulk-send phase (Part E, phase 4): when staff confirm a payment by hand, that phase must be able to send the order-received email and link the order to a verified account, once per order. Until then a manually confirmed order is saved without either. This closes AD4 item 2 as "deferred by the owner".
3. T17 to T20 have not been approved yet and were not started.

### AE2. T15d: what was built

| Part | What | Files |
| --- | --- | --- |
| Shared rule | One import-free function says when choosing a status counts as confirming a payment by hand: the saved status is one of awaiting payment, expired, payment failed or cancelled, no paid time is recorded, and the chosen status is Paid, Packed, Shipped or Delivered. The server hook and the admin screen use the same list of paid statuses (`MANUAL_PAID`), so they cannot drift apart | `src/lib/manualConfirmRule.ts` (new), `src/lib/orderFlow.ts` |
| Dialog | A small admin component under the order's Status field. Choosing a paid status on a never-paid order opens "Confirm this payment by hand?" with Cancel and "Yes, the payment arrived". Cancel or Escape puts the saved status back. Yes keeps the choice; the order is only changed when staff press Save. Not shown when creating an order by hand, or for orders already paid. Nothing is sent to the server from the dialog | `src/components/admin/ConfirmPaidDialog.tsx` (new), `src/collections/Orders.ts` (registers it on the status field) |
| Tests | Rule tests, including that the server and the admin share one list | `tests/confirm-dialog-rule.test.mts` (new) |

### AE3. What was run

Sandbox as in Part AD3, plus a real headless Chromium (from npm, `@sparticuz/chromium` with `puppeteer-core`) driving the real Payload admin on a dev server with a throw-away database and a logged-in admin.

- `tsc --noEmit`: clean (also after `generate:importmap`, which now lists the new component).
- `node --import tsx --test` on the three new test files: **23 of 23 pass** (8 manual confirmation, 10 unfinished orders, 5 dialog rule).
- Browser run on an expired order, step by step: dialog not shown on opening; picking Paid opens it; **Cancel** closes it and the status goes back to "Expired (not paid in time)"; picking Paid again and pressing **Escape** does the same; picking Paid and pressing **Yes** closes it and keeps Paid; moving on to Packed afterwards does not ask again; **Save** stores it. Database afterwards: status paid, confirmed **manual**, confirmed by the admin user, stock held again (5 units, two orders of 2 each held: stock 1). On an order that was already paid, moving to Packed does **not** open the dialog.
- **Not run:** a production build (`next build`), phone or tablet layout, a screen reader, other browsers, and your own `npm run test:orders`.
- The dialog is a convenience for staff, not a safeguard: the server rule (T15b) still applies to any status change made another way, such as the admin API.

### AE4. How to apply

1. Copy the five files below into the project at the same paths. `Orders.ts` and `orderFlow.ts` replace the versions delivered with Part AD.
2. `npm run generate:importmap` (the new admin component must be registered), then `npx tsc --noEmit`. `importMap.js` is not delivered because the sandbox copy differs from yours.
3. Restart `npm run dev`, open an expired or awaiting order in the admin, choose Paid and check the dialog.
4. Run `node --import tsx --test tests/confirm-dialog-rule.test.mts` and your own suite.

### AE5. Files changed in this request

`src/collections/Orders.ts`, `src/lib/orderFlow.ts`, `src/lib/manualConfirmRule.ts` (new), `src/components/admin/ConfirmPaidDialog.tsx` (new), `tests/confirm-dialog-rule.test.mts` (new). This snippet is for the end of `PROGRESS.md`.

### Change-log rows to add (last row so far: 111)

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 112 | Owner decided: a confirmation dialog is wanted before a manual payment confirmation; the order-received email and account link for manual confirmations are deferred to the email phase (added to that phase's requirements) | `PROGRESS.md` (Part AE) | ✅ recorded |
| 113 | T15d: confirmation dialog on the order's Status field, with the "when to ask" rule shared by the server and the admin screen; tested in a real headless browser against the admin | `manualConfirmRule.ts`, `ConfirmPaidDialog.tsx`, `Orders.ts`, `orderFlow.ts`, `tests/confirm-dialog-rule.test.mts` | ✅ `tsc` clean; 5 rule tests and a browser run passed; production build and your suite not run |

## Part AF. T17 to T20: the "finish your order" reminder with countdown and resume · 8 December 2026

Request: start T17 to T20 (time-left endpoint, Stripe resume route, countdown message, return from Stripe). Split into small steps, each type-checked before the next. Builds on T16 (Part AD). Stripe only, as planned; Razorpay and UPI QR resume are later add-ons.

### AF1. Behaviour (follows owner decisions in Parts O and P)

- When a shopper starts paying and leaves, a message appears on **every storefront page** with a **countdown per unfinished order** and a **"Continue to payment"** button. Several unfinished orders are shown together (decision P1.3). It disappears by itself when an order's time runs out; the existing expiry job still cancels the order and gives the stock back.
- It is not shown on the thank-you page (so a just-paid order is never nagged about) and is not shown to anyone with no unfinished order.
- A guest is recognised in the same browser; a logged-in shopper is recognised on any device through the account. (Automatic guest accounts, Part Y, remain undecided.)
- Pressing Continue reopens the **same Stripe payment page**. If it has closed, or the order is not theirs, the shopper lands in the bag with a plain line saying the payment page has closed and the bag is still there. If Stripe cannot be reached, a "try again in a moment" line. If Stripe says the payment went through, the thank-you page.
- Coming back from Stripe with the Back link lands in the bag with "You went back before paying. Your items are still held for you for a little while."
- All wording is editable in the CMS (Account and order tracking, new tab "Finish your order").

### AF2. What was built

| Task | What | Files |
| --- | --- | --- |
| T17a | The lookup also reports whether the order's payment page can be reopened; a server-only version returns the whole records for the resume route | `src/lib/pendingOrders.ts` |
| T17b | `GET /store/pending-order`: the shopper's unfinished orders (order number, end time, seconds left, can-resume) from this browser's genuine codes and the logged-in shopper's account; no personal details; not cached; a failure returns an empty list so a page is never broken | `src/app/store/pending-order/route.ts` (new) |
| T18a | `resumePayment`: only the shopper's own unfinished order; asks Stripe for the saved payment page and checks it belongs to that order; returns open, done, ended or retry; only https links are followed. `sessionMatchesOrder` exported for it | `src/lib/resumeOrder.ts` (new), `src/lib/orderFlow.ts` |
| T18b | `GET /store/resume?order=…`: redirects to the Stripe page, the thank-you page or the bag (with a notice); nothing is changed by calling it. Strangers, bad input and missing Stripe key all end safely | `src/app/store/resume/route.ts` (new), `src/lib/resumeOrder.ts` (`resumeTarget`) |
| T19a | Reminder wording group with eight CMS-editable texts | `src/lib/accountText.ts` (patch) |
| T19b | The reminder: asks on every page and when the tab regains focus, ticks each second, refetches when a countdown ends, shows nothing on the thank-you page, accessible roles (`status`, `timer`); its own CSS file, so `globals.css` is untouched; fits a phone | `src/components/UnfinishedOrderToast.tsx`, `UnfinishedOrderToast.module.css` (new) |
| T19c | Mounted in the layout, using the account text the layout already loads | `src/app/(frontend)/layout.tsx` (patch) |
| T20 | Stripe's Back link now returns to `/cart?payment=cancelled`; the reminder shows the matching line for `cancelled`, `ended` and `retry` | `src/app/store/checkout/route.ts`, the reminder component |

`accountText.ts` and `layout.tsx` are delivered as one patch (`patches/reminder-wiring.patch`, three small additions) rather than whole files, because the sandbox copies of those two files may differ from yours. It applies cleanly to my copies; if it does not apply to yours, make the three additions by hand: the `reminder` group in `ACCOUNT_DEFAULTS`, its label in `GROUP_LABELS`, and the import plus `<UnfinishedOrderToast text={accountSettings.reminder} />` just before `</CartProvider>` in the layout.

### AF3. What was run

Sandbox as in Part AD3 (the shared files laid over my copy, with sandbox-only stand-ins for the cron route and expiry script).

- `tsc --noEmit`: clean after every task and at the end; types regenerated after the wording group.
- `node --import tsx --test` on the four new or updated test files: **32 of 32 pass** (8 manual confirmation, 10 unfinished orders, 5 dialog rule, 9 resume).
- **Resume logic against a fake Stripe (9 tests):** open page reopened; works through the account on another device; closed page is "ended"; a completed payment goes to the thank-you page, even while still being processed; someone else's order, a made-up code or no code is "ended" and Stripe is not even asked; paid, expired and cancelled orders cannot be resumed; a Stripe page belonging to a different order is never opened; unclear cases (no page saved, Stripe down, no link, non-https link) say "retry"; each result maps to the right redirect.
- **Dev server, endpoint:** no code gives an empty list; a genuine code gives that one order; a forged code gives nothing; no-store header; a logged-in shopper sees the order their account started with no cookie; a staff login is not treated as a shopper.
- **Dev server, resume route:** no code, someone else's order and a bad order text all redirect to the "ended" notice; an order with no saved payment page and an unreachable Stripe both redirect to "retry".
- **Real headless Chromium on the storefront:** no toast without a cookie; with a cookie the toast shows the CMS-edited title and the default body, two orders each with a countdown and a Continue link, the countdown ticks, it fits a 390px phone screen, it stays after moving to another page, the shorter order disappears by itself when its time ran out while the other stays, it is not shown on the thank-you page, the three notices show with and without an unfinished order, and pressing Continue (Stripe unreachable here) lands on the bag with the "try again" line.
- **Not run:** a real Stripe test (see AF4), `next build`, your own `npm run test:orders`, other browsers, a screen reader, a real phone.

### AF4. Please check with a Stripe test purchase

1. Start a checkout, close or leave the Stripe tab: the reminder appears on the store with a countdown.
2. Press Continue: you should return to the **same** Stripe page (this relies on Stripe returning the page link for an open session, which its documentation says it does; it was only tested with a fake Stripe here).
3. On the Stripe page press Back: you should land in the bag with the "You went back before paying" line and the reminder.
4. Let the time run out (or set "Expires at" in the past and run `npm run orders:expire`): the reminder disappears and the order is cancelled and its stock returned.
5. Pay on a resumed page: you should reach the thank-you page and no reminder afterwards.

### AF5. Known limits and decisions for the owner

- Several unfinished orders each hold stock (the owner's decision P1.3), so one shopper can hold more than one order's worth until each runs out. The per-IP checkout limit (add-on) is the planned protection.
- A guest is reminded only in the same browser. Reminding across devices needs the automatic-account decisions in Part Y.
- The reminder asks when a page loads, when the tab regains focus and when a countdown ends; it does not poll in the background, so a payment finished in another tab is noticed on the next page load or tab focus.
- Reopening is for Stripe orders only. Razorpay and UPI QR resume belong to those modules.
- Shoppers' saved CMS wording is unaffected; the new "Finish your order" tab appears in Account and order tracking with the defaults. The global gains new columns; Payload adds them on the next development start (use a copy first, and the repair script rules in Part S if the start complains).

### AF6. How to apply

1. Copy the files in `changed-t17-t20` into the project at the same paths (new: `resumeOrder.ts`, the two route files, the toast component and its CSS, `tests/resume-order.test.mts`). `pendingOrders.ts`, `orderFlow.ts`, the checkout route and `tests/pending-orders.test.mts` replace the versions from Parts AD and AE.
2. Apply `patches/reminder-wiring.patch` (`patch -p1 < patches/reminder-wiring.patch` from the project root) or make the three additions by hand.
3. `npm run generate:types`, then `npx tsc --noEmit`.
4. `node --import tsx --test tests/pending-orders.test.mts tests/resume-order.test.mts`, then your own `npm run test:orders` and `npm run build`.
5. Walk AF4 with a Stripe test purchase.

### AF7. Files changed in this request

`src/lib/pendingOrders.ts`, `src/lib/resumeOrder.ts` (new), `src/lib/orderFlow.ts`, `src/app/store/pending-order/route.ts` (new), `src/app/store/resume/route.ts` (new), `src/app/store/checkout/route.ts`, `src/components/UnfinishedOrderToast.tsx` (new), `src/components/UnfinishedOrderToast.module.css` (new), `tests/pending-orders.test.mts`, `tests/resume-order.test.mts` (new), and the patch for `src/lib/accountText.ts` and `src/app/(frontend)/layout.tsx`. This snippet is for the end of `PROGRESS.md`.

### Change-log rows to add (last row so far: 113)

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 114 | T17a: lookup reports whether the payment page can be reopened; server-only full-record version | `pendingOrders.ts`, `tests/pending-orders.test.mts` | ✅ `tsc` clean; tests pass |
| 115 | T17b: `/store/pending-order` endpoint for the reminder | `src/app/store/pending-order/route.ts` | ✅ `tsc` clean; run on a dev server |
| 116 | T18a: `resumePayment` (own orders only, checks the Stripe page matches, open, done, ended or retry) with 9 tests against a fake Stripe | `resumeOrder.ts`, `orderFlow.ts`, `tests/resume-order.test.mts` | 🟡 `tsc` clean; tests pass; real Stripe not run |
| 117 | T18b: `/store/resume` route with safe redirects | `src/app/store/resume/route.ts`, `resumeOrder.ts` | 🟡 failure paths run on a dev server; the redirect to a real Stripe page not run |
| 118 | T19a: eight CMS-editable reminder texts (tab "Finish your order") | `accountText.ts` (patch) | ✅ `tsc` clean; types regenerated |
| 119 | T19b: reminder component with per-order countdown, own CSS | `UnfinishedOrderToast.tsx`, `.module.css` | ✅ `tsc` clean; browser run passed |
| 120 | T19c: reminder mounted in the layout | `layout.tsx` (patch) | ✅ `tsc` clean; browser run passed |
| 121 | T20: Stripe Back link returns to the bag marked cancelled; reminder shows cancelled, ended and retry lines | `checkout/route.ts`, `UnfinishedOrderToast.tsx` | 🟡 notices tested in a browser; the real Stripe Back link not run |

implemented UPI QR payment :
but getting :
POST /admin/collections/orders/3 200 in 89ms (next.js: 13ms, application-code: 77ms)
  └─ ƒ ({"args":{"checkForStaleData":true,"collectionSlug":"orders","docPermissions":"[Object]","...":"12 items not stringified"},"name":"form-state"}) in 59ms src/app/(payload)/layout.tsx
 PATCH /api/orders/3?depth=0&fallback-locale=null 200 in 221ms (next.js: 13ms, application-code: 208ms)
 POST /api/orders/access/3 200 in 17ms (next.js: 2.0ms, application-code: 15ms)
 POST /api/orders/access/3 200 in 10ms (next.js: 1.4ms, application-code: 8ms)
 POST /admin/collections/orders/3 200 in 34ms (next.js: 13ms, application-code: 21ms)
  └─ ƒ ({"args":{"collectionSlug":"orders","data":"[Object]","docPermissions":"[Object]","...":"10 items not stringified"},"name":"form-state"}) in 10mssrc/app/(payload)/layout.tsx

upon editing order from http://localhost:3000/admin/collections/orders/3

i tried to change the status - awaiting to paid and the toast appeared with submitting, not proceeding. 

## Part AG. Progress reconciliation (T25–T32 roadmap) · 14 December 2026

Documentation only. No application code, schema, migration or data was changed. The repository archive (`satsuki-ai-handoff.zip`) was read; it has no `.git` folder and no `node_modules`, so **no test, type check or build was run** for this reconciliation. Everything below comes from reading source, call sites and test files, plus owner-reported status.

### AG1. Why this section exists

The last dated entries in this file stop at T20 (row 121, 8 Dec). `PROGRESS_COMPACT.md` said "Latest delivered: T24, Next: T25" (9 Dec). The repository is ahead of both: it contains T25, T28, the baseline and B04 migrations, the payment-settings and RBAC work. Older entries above are kept unchanged. Where they disagree with this section, this section and the source win.

### AG2. Status carried forward (do not redo)

| Item | Status | Basis |
| --- | --- | --- |
| T25 password setup page and action | ✅ **Completed** (owner-reported) | Source agrees: `account/setup/page.tsx` (looks only, never consumes), `setupPasswordAction` in `actions/account.ts` (one transaction, never signs in), 11 tests in `tests/account-password-setup.test.mts`. Not re-run here. |
| T28 cart account opt-in | ✅ **Completed** (owner-reported) | Source agrees: checkbox and `buildCheckoutBody` in `CartView.tsx`, checkout route and `createUpiOrder` store consent only for a logged-out shopper, 8 tests in `tests/cart-account-opt-in.test.mts`. Not re-run here. |
| B04 audit/lock relations migration | ✅ **Applied and verified by the owner** | Migration `20261213_142213_b04_audit_lock_relations` is registered in `src/migrations/index.ts` after the baseline. Not to be re-run or re-verified. |
| UPI manual-verification regression tests | ✅ **Completed** (owner-reported) | Owner-run; no output in the archive. UPI rules unchanged: a UTR or screenshot never marks an order paid; only authorised staff confirm. |

No contradictory issue was found in the source for any of these four.

### AG3. Roadmap classification (production call sites and tests inspected)

| Task | Classification | Evidence |
| --- | --- | --- |
| **T26** Order-received email setup link | **Partially implemented** | The pieces exist, the connection does not. `issueSetupToken` (`lib/setupTokens.ts`) is tested but has **no production caller**: it is referenced only from `tests/`. `notifyPaid` (`lib/order.ts`) calls `ensureConsentAccount`, then sends the receipt with `trackingLink`, `createAccountLink` and `accountOrderLink` only. No setup-link placeholder exists (`emailTemplates.ts`, `PlaceholderNote.tsx`, `LINK_KEYS` in `email.ts`). A consenting shopper's new account still gets the guest receipt whose "create an account" link goes to `/account/register`, which refuses an email that already has an account. Both confirmation paths already reach `notifyPaid`: Stripe via the webhook (`afterOrderCreated`) and UPI via the `Orders` `afterChange` hook (manual confirmation only). |
| **T27** Inline thank-you password setup | **Not implemented** | `order-complete/page.tsx` shows the private tracking link and a register button only. Depends on T30. |
| **T29** Setup edge-case/security coverage | **Partially implemented** | No dedicated T29 file. Incidental coverage exists: duplicate and simultaneous payment events, existing accounts, no consent, unpaid orders (`tests/account-setup.test.mts`); expiry, replay, mismatched customer/order, concurrency, rollback (`tests/account-password-setup.test.mts`). Open gaps: email issuance and non-duplication (T26), browser proof (T30/T31), mistyped-address handling, and the **UPI manual-confirm hook** (`Orders` `afterChange`) with an opted-in order, which no test drives (the tests call `afterOrderCreated` directly). |
| **T30** Browser-bound setup proof issuance | **Not implemented** | The `browser_setup` purpose and 30-minute lifetime exist in the helper and are unit-tested. Nothing issues one: the checkout route does not, and no cookie or proof is set. |
| **T31** Browser setup activation | **Not implemented** | `setupPasswordAction` accepts only `email_setup` and sets `emailVerified: true`; browser activation must not verify the email and must limit access to the current order, so it needs its own path. Depends on T30 (and T27 for the UI). |
| **T32** Complete account lifecycle tests | **Not implemented** | Depends on T26, T30, T31. |

No task is blocked by an owner decision. Part Y's open question 2 (first emailed visit opens the account or asks for a password) is settled in practice: T25 requires a password first and never signs in, and the T26 brief repeats "do not automatically log customers in". Part Y questions 4 and 6 are answered by T28 (editable bag notice) and the planned inline setup (T27).

### AG4. Findings that affect the next task

1. `ensureConsentAccount` returns a status, but `notifyPaid` discards it. Account creation sets `accountOptInHandledAt`, so a later retry reports "already-handled". If the receipt email fails after the account was made, a naive "issue the link only when the account was just created" design would never retry. T26 should key issuance to the receipt marker (`orderReceivedEmailAt` empty) and to the customer still having `passwordSet === false`.
2. The webhook and UPI paths can run `notifyPaid` more than once. Issuing a token revokes the previous unused one for the same customer, order and purpose, so a duplicate event that issues twice would silently kill the link already emailed. Issue only on the send that will actually go out.
3. If a new CMS-editable template field is added to `EmailSettings`, that is a schema change: back up the database and use the migration workflow, not push. Adding only a placeholder to existing template text needs no schema change.
4. The stale compact note "no UPI hook yet" is wrong; the hook exists (manual confirmation only, as the UPI rules require). It is untested end to end (see T29).
5. An unresolved UPI report is pasted at the end of this file after row 121 (changing an order from awaiting payment to paid in the admin showed a "submitting" toast that did not complete). It is kept as written. This reconciliation did not reproduce or classify it, and the owner-reported regression-test completion is the only status recorded.

### AG5. Next implementation task and dependencies

**Next: T26.** Dependencies T23 (token helper), T24 (consent account after payment), T25 (setup page and action) and T28 (opt-in) are all in place. Then, per the approved order: T30 → T27 → T31 → T29 → T32.

### AG6. Not verified

- No command was executed against the repository. T25, T28, B04, the UPI regression tests and every other test count are owner-reported or read from source, not re-run.
- Real Stripe webhooks, real email delivery and the production scheduler remain unverified, as in earlier entries.
- Whether the repository's `PROGRESS.md` history before row 121 matches what was actually delivered was not audited.

### Change-log rows to add (last row so far: 121)

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 122 | Progress reconciliation: T25, T28, B04 and the owner-run UPI regression tests recorded as completed; T26 partially implemented, T29 partially covered, T27/T30/T31/T32 not implemented; next task T26 | `PROGRESS.md` (Part AG), `PROGRESS_COMPACT.md` | ✅ documentation only; source read, nothing executed |

## Part AH. Group 3: email delivery, customer order emails, staff notification centre (T36–T38) · 16 December 2026

Owner approvals (this chat): the existing `CRON_SECRET` cron endpoint is the retry runner (call it every 1–2 minutes); schema change approved; build T36 → T37 → T38 in one pass. R1B: no trace of it in this repository or log; the shared delivery core below is the single mechanism, and the existing receipt/setup/reset sends were deliberately left on their current path (see AH6).

### AH1. T36: shared delivery core (outbox)

- `lib/delivery/core.ts` (pure): states `pending, processing, retry_scheduled, accepted, failed, exhausted, cancelled`; failure classes `transient / permanent / ambiguous`; backoff 2 min doubling, capped 2 h, ±20% jitter, 6 attempts; idempotency key = kind + event id + hashed recipient; redaction of keys, bearer tokens and private links before anything is stored or logged.
- `collections/EmailOutbox.ts` (`email-outbox`): one row per intended email; no body, token or link stored, only recipient + `{orderId, event}`; the email is built at send time.
- `lib/delivery/payloadStore.ts`: claim with a lease. **Single-server only** (process-local lock + token read-back, same assumption as `withStockLock`). On Postgres or more than one instance, replace the claim with one conditional `UPDATE ... RETURNING`.
- `lib/delivery/index.ts`: `queueEmail`, `runOutbox`. Runner is called from `POST /store/cron/expire-orders` (same secret) and `npm run outbox:run`. Nothing runs unless the scheduler calls it.
- `lib/email.ts`: `sendEmail` now returns a `failure` class (additive; existing callers ignore it); new `buildTemplated`; `orderLink` added to link keys.
- Unavoidable window: provider accepts, local save fails (or the worker dies mid-send). Outcome is unknown. The row is flagged `possiblySent` and re-sent at most once more (`maxAmbiguous = 1`), then stops as `exhausted` for a person to check. Not exactly-once. `accepted` means the provider took the message, not that it reached an inbox.

### AH2. T37: customer order emails

- `lib/orderEvents.ts` (pure) decides. Emailed: `shipped`, `delivered`, `cancelled` (only if the order had been paid), `refunded`. Not emailed: `paid` (the receipt is the payment notice), `packed` (internal), expired/failed (never paid). One email per order per kind.
- Eligibility needs real payment evidence (`paidAt` or a `paid` history step) and, for UPI, `confirmedVia === 'manual'`. UTR/screenshot never qualifies; amount review never triggers anything.
- `Orders` afterChange hook `lib/orderNotify.ts` only records the event (same transaction as the save, via `req`); sending happens later. A failure there cannot fail the save. Payment, stock and status code are untouched.
- Templates: `EMAIL_DEFAULTS.orderStatus` (code defaults; not CMS-editable yet, adding CMS fields is a further schema change). `{shippingDetails}` shows only courier / tracking number / https tracking link that staff typed. Render is re-checked at send time (still paid, same recipient) or the email is cancelled.

### AH3. T38: staff notification centre

- `staff-notifications` (shared, deduplicated by key) + `staff-notification-reads` (one row per staff member, so read/unread is per person). Types: `upi_reference_submitted`, `upi_proof_uploaded`, `order_needs_review`, `email_delivery_failed`. Titles/messages are fixed text by type; nothing sensitive is stored (no UTR, proof, links, tokens, recipient).
- Visibility uses existing permissions: UPI types need `payments.read`, the others `orders.read`. No new permission names. Endpoints under `/api/staff-notifications`: `GET /mine`, `POST /read-all`, `POST /:id/read`, `POST /:id/unread`; the staff member is always `req.user`.
- Admin UI: `components/admin/NotificationCentre.tsx` replaces that collection's list view (filter, unread-only, pagination, mark read/unread, mark all, link to order, loading/error/empty).
- Retention: 90 days, purged by the cron endpoint. Not added: inventory alerts (no reliable event), generic "order needs action", audit-log entries for mark-read (low sensitivity).

### AH4. Tests (actually run, this sandbox)

`node --import tsx --test tests/email-delivery.test.mts tests/order-notifications.test.mts tests/staff-notifications.test.mts` → **39 tests, 39 pass** (T36 17, T37 9, T38 13). Pure tests: in-memory stores, fake provider, real RBAC engine. `tsc --strict` over the pure modules and tests: no errors apart from the missing `payload` package.

### AH5. Not run (archive has no `node_modules` or `.git`; no network)

`npm run generate:types`, `generate:importmap` (needed for the new admin component), `tsc --noEmit` for the whole project, `npm run build`, the existing suites (`test:orders`, `test:rbac`, setup-email etc.), the migration, the Payload-backed stores, the Orders hook inside a real transaction, the cron endpoint, and the admin UI in a browser. Do these on a DB copy before relying on any of it.

### AH6. Known limits and decisions

- Receipt, setup-link, password-reset and staff security emails still call `sendEmail` directly, one attempt, as before (R1B territory; owner decision pending). Moving them onto the outbox means a renderer per kind that issues its setup token at send time.
- Migration not generated here (needs Payload). Run on the project: back up the DB, `npm run generate:types`, create the migration with the project's Payload migration workflow, review the SQL (three new tables: `email_outbox`, `staff_notifications`, `staff_notification_reads`, plus Payload's locked-docs/preferences relations), apply to a copy first. Never `push`.
- Without a scheduler hitting the cron endpoint, queued emails are not sent at all (first attempt included). The outbox page in admin shows anything stuck in `pending`.
- In a Postgres transaction a failed insert aborts the whole transaction; the code checks for an existing key first to avoid that, but the parallel-insert case is only safe on SQLite.

### Change-log rows

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 123 | T36 shared email outbox, retries, classification, redaction | `lib/delivery/*`, `collections/EmailOutbox.ts`, `lib/email.ts`, cron route, `scripts/run-outbox.ts` | ✅ core tested (17); store/cron unverified |
| 124 | T37 customer order-status emails | `lib/orderEvents.ts`, `lib/orderNotify.ts`, `lib/delivery/renderers.ts`, `emailTemplates.ts`, `Orders.ts` hook | ✅ rules tested (9); hook/render unverified |
| 125 | T38 staff notification centre | `lib/notify/*`, `collections/StaffNotifications.ts`, `components/admin/NotificationCentre.tsx`, `payload.config.ts` | ✅ rules tested (13); endpoints/UI unverified |

### AH7. T38 flood control (owner-approved, 16 December 2026)

- **Grouped types** (`order_needs_review`, `email_delivery_failed`): events with the same group key inside **2 hours** raise one open row's `count` instead of adding rows (title becomes "12 orders need review"). Email failures group by **cause** (`setup`, `provider`, `unclear`); a **bad-recipient** failure stays one row per order.
- **UPI types stay individual** (each needs its own bank check). Their short-window need is met by a **summary line** ("N unread: UPI reference submitted") shown when more than **5** are unread; no merging, so a fixed 15-minute window is not used anywhere. If merging is wanted later it is one config line.
- **Marking a group read closes it** (shared), so the next event starts a fresh row and cannot hide in a read group. Another staff member who had not read it still sees the older row as unread.
- **Cap:** 200 rows per type per 24 h; beyond that new events only raise the newest row's count.
- A replayed event key is not counted twice (bounded `seen` list of 100 keys per row). A replay of a key from a long-closed group could create one extra row; accepted.
- Schema: new fields on `staff-notifications` (`count`, `groupKey`, `closed`, `lastEventAt`, `seen`). The table was never migrated, so they belong to the same first migration as AH6.
- Tests: `npm run test:notifications` now **48 / 48** (T36 17, T37 9, T38 22). Still not run: stores, hook, cron, admin UI (see AH5).
- Not built (asked, no answer yet): hold-on-misconfiguration for emails, resend button for failed emails, "scheduler not running" alert. Without them an email that exhausts while email is unconfigured is not revived.

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 126 | T38 grouping windows, counts, cause grouping, UPI summary, cap | `lib/notify/*`, `collections/StaffNotifications.ts`, `lib/delivery/index.ts`, `NotificationCentre.tsx` | ✅ rules tested; stores/UI unverified |

### AH8. T36 additions (owner-approved, 17 December 2026): hold on misconfiguration, resend, scheduler alert

- **Hold:** a new failure class `config` (no provider, missing or rejected credentials: SMTP 530/534/535, `EAUTH`, HTTP 401/403, unknown provider, daily limit) puts the email `on_hold` instead of retrying it to death. The attempt is not counted, the email keeps its place, and it is re-checked every 15 minutes (a cheap local check; no provider call while setup is wrong). It sends by itself once the setup is fixed. After 7 days it gives up as `exhausted`. Staff get one grouped notification ("Emails are not going out (N affected)") when an email first goes on hold, and another when one gives up.
- **Resend:** `POST /api/email-outbox/:id/resend`, server-checked with the existing `email.transport.manage` permission (Super Admin only; can be loosened by granting that permission). Only `failed`, `exhausted` and `on_hold` rows; never `accepted`, `cancelled` or in-flight rows. Same row and same idempotency key, so it cannot create a second email. Limit 3 resends per email; who and when are recorded on the row. If an earlier attempt may already have been delivered (`possiblySent`), the server refuses unless the caller confirms the duplicate risk (the button asks first). Button: `components/admin/ResendEmailButton.tsx`, shown on the outbox document ("Retry now" for held rows).
- **Scheduler alert:** an email due more than 15 minutes ago and still untouched means the scheduler is not running (or `CRON_SECRET` is unset). It is evaluated when staff open the notification centre (if the scheduler is down nothing else would notice) and shown as a banner to staff who can see email problems. No notification row is created for it.
- **Access change:** `email-outbox` is now readable only with `email.log.read` (Super Admin), like the email log, since it lists recipient addresses. Other staff still see the grouped failure notifications but cannot open the outbox itself.
- Schema: new `email-outbox` fields (`on_hold` state, `config` failure, `heldSince`, `manualResends`, `lastResendBy`, `lastResendAt`) belong to the same first migration (AH6).
- Tests: `npm run test:notifications` now **57 / 57** (T36 25, T37 9, T38 23). `tsc --strict` over the pure modules is clean. Not run: stores, endpoints, admin button and banner in a browser (see AH5).

| # | Change | Files | Status |
| --- | --- | --- | --- |
| 127 | Hold on misconfiguration, staff resend, scheduler-stalled banner | `lib/delivery/core.ts`, `endpoints.ts`, `payloadStore.ts`, `lib/email.ts`, `EmailOutbox.ts`, `ResendEmailButton.tsx`, `lib/notify/endpoints.ts`, `NotificationCentre.tsx` | ✅ rules tested; stores/UI unverified |

## Part AI — 2026-12-17 — Master-prompt baseline audit (nothing changed in source)

Checkout: branch `t25-and-t28`, node v22.16.0, node_modules present (Payload 3.91.0, Next ^16.3.3, React ^19.2, SQLite adapter only). Uncommitted B05 source present (RoleConfig collection, `lib/rbac/roleConfig*.ts`, RoleEditor/MyPermissions components, migration `20261217_172219_perm_mngr_migrate`, `tests/rbac-role-config.test.mts`). Migration state on the owner DB NOT verified here.
Commands actually run (no owner data touched):

- `npx tsc --noEmit` → exit 2. One error: `src/lib/delivery/payloadStore.ts(29)` — `payloadOutbox()` lacks `get`, `adminUpdate`, `overdue` required by `OutboxStore` (`core.ts:43`). Committed T36 integration defect (Phase H).
- `npm run test:rbac` → timed out at 500 s. Per-file runs (90 s cap): rbac-engine 16/16 exit 0; rbac-audit-foundation 34/34; rbac-audit-policy 9/9. rbac-identity (9 ok), rbac-staff (22 ok), rbac-audit-store (9 ok) and rbac-role-config (17 ok, 0 not ok) print all passes but the process never exits (hang, likely open handle/DB connection) → exit 124. No `not ok` lines anywhere.
- `package.json` `test:rbac` names `tests/rbac-audit.test.mts` and `tests/db-concurrency.test.mts`, which do not exist → script errors.
Status split for B05: source present; tests pass but harness hangs; not integrated/browser-verified; no PostgreSQL evidence.
Next: fix test:rbac script/hang, fix payloadStore type error, then B05 security/concurrency audit.

## Part AJ — 2026-12-17 — Baseline fixes and B05 first-pass audit

Changed: `src/lib/delivery/payloadStore.ts` (added `get`, `adminUpdate`, `overdue`; same single-server serialisation as `claimDue`, Postgres needs conditional UPDATE); `package.json` `test:rbac` (removed two non-existent files, added `--test-force-exit`: the process keeps PipeWrap/TCPSocketWrap handles open after `payload.destroy()`, also seen in `pending-orders.test.mts`; root cause not found); `src/components/admin/MyPermissions.tsx` (now lists any permission actually held, so a published override outside the code defaults is shown).
Evidence: `npx tsc --noEmit` exit 0 (after both source changes). `npm run test:rbac` exit 0, 116/116 pass (before the MyPermissions edit; that edit is type-checked only).
B05 audit, from source reading + passing tests: unique `key` on versions/drafts (cross-instance guard; collections deny REST create/update/delete); actor re-read inside the transaction; audit record and version row written on the same `req`; same-origin + auth on all six endpoints, service re-checks permission; session cleanup failures counted and logged, stale sessions refused by version mismatch. NOT demonstrated: PostgreSQL behaviour (a failed insert aborts a Postgres transaction; the recovery path correctly reads outside `req`), browser flows, GraphQL/Local API misuse tests beyond those in `rbac-role-config.test.mts`.
Not started (need owner input or are large): B06 (STORE-01 semantics unspecified; `payments.settings.manage` activation needs approval), B07, B08, B04C, R2–R5, OBS-01, Phase H runtime checks.

## Part AK — 2026-12-17 — B07 redirect: blocked on a missing screen (no code changed)

Searched `src`, `docs`, `PROGRESS.md`, `instructions.md`. There is NO staff invitation screen or route. `createStaff()` (`lib/rbac/staffService.ts:68`) exists and is exercised only by tests; no REST endpoint (`staffEndpoints.ts` has session-status, session-touch, forgot/reset-password, accept-invite, change-temporary-password, refresh-token) and no admin view calls it. Existing staff pages are `/staff/accept|reset|forgot|temporary` (recipient side only). `Users.access.create = adminOnly` but the `beforeChange` hook denies direct create unless `staffService` context is set (`Users.ts:133`), so Users → Create New currently leads to a form that fails.
Decision needed from owner: build the invitation screen (admin view + endpoint over `createStaff`, gated by the RBAC staff-create permission) as part of B07, then add the redirect. Nothing redirects to a screen that does not exist.

## Part AL — 2026-12-17 — B07: staff invitation screen + Users → Create New redirect

Built (source; not browser-tested): `POST /api/users/invite` (in `staffEndpoints.ts`; signed-in + same-origin, then `createStaff` re-checks `staff.manage`/`staff.role.assign`, Super Admin appointment needs confirmation, audit fail-closed); admin view `/admin/staff-invite` (`components/admin/StaffInvite.tsx` server permission check + `StaffInviteClient.tsx`); "Invite staff member" link above the Users list (`InviteStaffLink.tsx`, `beforeList`); `src/app/(payload)/admin/collections/users/create/page.tsx` redirects to `/admin/staff-invite` (a specific route beats Payload's catch-all; `/admin/create-first-user` untouched); `Users.access.create` is now `() => false` (hides Create New; first-user and emergency provisioning use overrideAccess and still pass). `sameOrigin` exported from `roleConfigEndpoints.ts`. Import map regenerated.
Evidence: `npx tsc --noEmit` exit 0. `npm run test:rbac` exit 0, 117/117 (new test: origin/auth/role checks, Super Admin confirmation, duplicate, REST and Local API direct create denied, no rows created; rbac-staff first-user/emergency tests still pass). Regression run of orders/payments/staff-notifications/staff-setup-resend: all pass except 4 in untracked `tests/order-payment-permission.test.mts` (never-paid order permission, evidence writes, create-as-paid); the same 4 fail with my edits stashed, so pre-existing (B06 work-in-progress).
Not verified: browser (redirect, link, form, mobile), invitation email end-to-end through the new screen, real email. Invitation acceptance itself is covered by existing rbac-staff tests.

## Part AM — 2026-12-17 — B06 first slice: order payment guard (root cause of the 4 failures)

Root cause: `tests/order-payment-permission.test.mts` (untracked) specified a guard that was never implemented — the string "cannot be created as paid" existed nowhere in `src`, and `Orders.access.update` only checked that the user holds some order permission, so any such staff member could set a never-paid order to paid/packed/etc., write payment evidence, or create an order already paid.
Fix: `paymentGuard` in `src/lib/secure.ts` (first `beforeChange` on Orders; applies only to requests with a staff user): strips payment-evidence fields (paidAt, amountPaid, confirmedVia/By/At, stockReserved, stockReleasedAt, expiresAt, stripe ids); rejects create with status other than awaiting_payment; rejects never-paid → paid/packed/shipped/delivered without `payments.confirmManual`, and never-paid → refunded for everyone. The existing server manual-confirmation step still runs afterwards and records the evidence. Server code without a user (checkout, webhook, expiry) is unaffected.
Evidence: `tsc` exit 0; `order-payment-permission` 8/8. Regression (orders, payments, payments-model, manual-confirm, pending-orders, staff-notifications, order-notifications, receipt-reliability, account-lifecycle, order-closed-view, rbac-role-config): 161/162. The 1 failure, "R1B account created but linking the order fails…" in `receipt-reliability.test.mts`, also fails with `secure.ts` stashed, so it is pre-existing and not investigated yet.
Not done in B06: other business operations, PAY-01 gating by `payments.settings.manage`, STORE-01 (spec missing).

## Part AN — 2026-12-17 — receipt-reliability R1B failure: regression from commit 90108b1

Cause: commit `90108b1` ("…refactor customer account creation locking") rewrote `ensureConsentAccount` (`src/lib/customer.ts`) from one `atomic()` transaction (account create + order link + handled marker) to `withStockLock` with separate writes. If the order-link update failed after the account was created, the password-less customer was left orphaned, breaking the R1B guarantee the test checks. Reason for the change is not recorded in the commit; no test evidence for it.
Fix: restored the pre-90108b1 body of `ensureConsentAccount` (import changed back to `atomic`). `withStockLock` is still exported/used elsewhere.
Evidence: `tsc` exit 0; receipt-reliability, pending-accounts, account-lifecycle, account-setup, cart-account-opt-in, payments, orders, manual-confirm: 102/102.
Caveat: if 90108b1 changed this deliberately (e.g. a SQLite transaction/lock problem), the owner should confirm. PostgreSQL: the transaction is the correct design there too.

## Part AO — 2026-12-17 — B04C started (adapter switch only)

Changed: `package.json`/lockfile (+`@payloadcms/db-postgres` 3.91.0; npm also reordered `nodemailer`), `src/payload.config.ts` (env-selected adapter, Postgres `push:false`, own `migrations-pg` dir), new `docs/b04c/B04C-plan.md` (remaining work and SQLite-only hotspots).
Evidence: `tsc` exit 0; SQLite path `rbac-role-config` 18/18. NOT done: no Postgres baseline, no PG test run. A disposable local Postgres (embedded-postgres in the scratchpad, installed there only) was blocked by the auto-mode classifier, so none exists here; docker is not available in WSL.
Next (needs a Postgres server, e.g. embedded or a disposable Neon branch the owner approves): baseline migration, fresh-DB run, concurrency tests, then replace `withStockLock`-style locks.

## Part AP — 2026-12-17 — B04C: first PostgreSQL run (disposable Docker postgres:16, localhost:54329, db satsuki_test)

Done: container `satsuki-pg-test` (user/password are throwaway test values). `payload migrate:create baseline_pg` on the EMPTY DB → `src/migrations-pg/20261217_192534_baseline_pg.ts` (+json, index.ts) — new PG baseline incl. B05 tables; `payload migrate` applied it to the fresh DB: 43 public tables, unique indexes on `role_config_versions` present. NOT yet: registering/reviewing the baseline for production, data-copy rehearsal from a SQLite backup, Neon specifics.
Code: `tests/helpers/harness.mts` honours `TEST_DATABASE_URI` (localhost + name containing "test" only; wiped with `migrateFresh` on start). `src/lib/rbac/audit-store/install.ts` now installs PostgreSQL append-only triggers (function `satsuki_append_only`, BEFORE UPDATE/DELETE on `audit_log` and `role_config_versions`) — previously SQLite-only, so Postgres had NO database-level protection. `rbac-role-config` test SQL helper is adapter-aware.
Evidence on Postgres (`TEST_DATABASE_URI=… node --import tsx --test --test-force-exit`): rbac-role-config 18/18 (incl. two concurrent publishes: one wins, unique key refuses duplicate; append-only triggers refuse UPDATE/DELETE); orders 20/20; rbac-staff 22/22; order-payment-permission 8/8; payments 16/19; rbac-audit-store 8/9; receipt-reliability 0/13. `tsc` exit 0; SQLite `test:rbac` still 117/117.
Failures analysed: payments (3) fail with "unable to open database file" and rbac-audit-store (1) with `client.execute` — test code opening SQLite files directly, adapter coupling. receipt-reliability injects faults via `p.db.drizzle.run`/`updateOne` (SQLite API) and all 13 fail on Postgres; not yet determined whether any is a real Postgres defect (test 5 returned 'error' instead of 'sent_unmarked'). These need adapter-neutral test helpers before they count as evidence.
Still open: replace `withStockLock`-style process locks, outbox claim, setup-token consume with Postgres-safe conditional updates and test them with two connections; least-privilege DB role; R2; scheduler; Neon/Render decisions.
The container is still running; remove with `docker.exe rm -f satsuki-pg-test` when done.

## Part AQ — 2026-12-17 — B04C: PostgreSQL test helpers and a real production defect

Real defect found by the Postgres run: `src/lib/receiptClaim.ts` called SQLite-only `drizzle.run` (claim, mark-sent, release of the receipt lease), so on Postgres every receipt claim errored (`claim_error`) and the order-received email would never send. Fixed: adapter-neutral executor (`run` on SQLite, `execute` on Postgres; rows changed read from `rowsAffected`/`changes`/`rowCount`).
Test helpers made adapter-neutral: new `tests/helpers/dbContains.mts` (used by setup-email, staff-setup-resend); `payments.test.mts` inline equivalent; `rbac-audit-store` raw-SQL helper; `receipt-reliability` fault injection (`run`→`execute` on Postgres) and the second-connection compare-and-set check (pg pool).
Evidence on disposable Postgres (`TEST_DATABASE_URI`): receipt-reliability 13/13, payments 19/19, rbac-audit-store 9/9, staff-setup-resend 7/7, account-setup 16/16, pending-accounts 6/6, cart-account-opt-in 8/8, customer-security 6/6, staff-notifications 22/22, order-notifications 10/10, order-closed-view 11/11, manual-confirm 8/8, pending-orders 10/10, rbac-role-config 18/18, orders 20/20, rbac-staff 22/22, order-payment-permission 8/8. SQLite: setup-email, staff-setup-resend, payments, receipt-reliability, rbac-audit-store 65/65; `tsc` exit 0.
STILL FAILING / UNRESOLVED ON POSTGRES (not claimed as passing):

1. `setup-email.test.mts`: test 15 ("UPI: without the tick…") hangs when run after test 14 (passes alone; DB shows no locks, all connections idle) → a JS-level wait, probably the process-local `withStockLock` queue or an un-awaited background receipt; the file never finishes (tests 1–14 pass). Needs diagnosis.
2. `account-lifecycle.test.mts`: 11/12; "T32 UPI … emailed link works" fails on `[passwordSet, emailVerified]` deepEqual — not yet investigated.

Both point at the same area (UPI confirm → background receipt) and at the single-process locks that B04C must replace.

## Part AR — 2026-12-17 — B04C: the two Postgres failures diagnosed and fixed (real defect)

Root cause (both): the `Orders` afterChange hook that sends the UPI receipt after staff manual confirmation runs BEFORE the surrounding transaction commits. It fires `afterOrderCreated` immediately; that code reads the order through another connection. On PostgreSQL (read committed) it still saw the order as unpaid and returned `not_paid`, which was never retried → no receipt, no setup email. SQLite hid this (timing/connection semantics). Verified with temporary logging (`DBG_RESULT 5 not_paid`); the failing tests passed alone only because a cold dynamic import delayed the read past the commit. Real-world effect on Postgres: UPI-confirmed customers could miss the receipt until the sweep (`retryPendingReceipts`) picked the order up.
Fix: `src/collections/Orders.ts` retries `afterOrderCreated` while it answers `not_paid` (0/150/300/600/1200/2500 ms), then stops; the receipt sweep remains the safety net. (A cleaner design — running post-commit — is still desirable when the locks are reworked.) Temporary debug edits and a temp test copy were removed.
Evidence: `tsc` exit 0. Postgres: account-lifecycle 12/12, setup-email 17/17, and manual-confirm, orders, order-notifications, staff-notifications, receipt-reliability all pass (73/73 in that batch). SQLite: same seven files 102/102.
Open B04C: replace process-local locks (`withStockLock`, outbox claim, setup-token consume), least-privilege DB role, data-copy rehearsal, R2, scheduler, Neon/Render decisions.

## Part AS — 2026-12-17 — B04C: process-local locks replaced by database locking (PostgreSQL)

Design: on PostgreSQL there is NO in-process queue (`withStockLock` is a pass-through; correctness is the database's). SQLite (local dev) keeps its queue. New `lockRows()` (`src/lib/inventory.ts`): `SELECT id … ORDER BY id FOR UPDATE` on the caller's transaction session (id order prevents deadlocks); no-op on SQLite.
Applied to: stock reserve/restore/retake (lock `products` rows) · `releaseOrderStock` (lock the order: double release restores once) · `manualConfirmation` (lock order, re-read `stockReserved`) · setup-token consume (lock row, re-check, single use) · staff-token consume (same) · "last active Super Admin" check (locks all Super Admin rows, so two simultaneous demotions serialise) · outbox `claimDue` on Postgres = one `UPDATE … FROM (SELECT … FOR UPDATE SKIP LOCKED) … RETURNING` (no shared rows between workers).
Found by removing the queue: two real races — `rbac-staff` "last Super Admin … two people at once" (4 !== 1) and invitation single use. Both fixed (rbac-staff 22/22 on Postgres).
New `tests/pg-concurrency.test.mts` (skipped on SQLite): no queue; 12 simultaneous checkouts for 3 units sell exactly 3; 8 simultaneous releases restore once; 6 simultaneous setup-code uses → one winner; 5 outbox workers never share a row and claim every due row. Negative control: with `lockRows` disabled, the stock, release and setup-code tests FAIL (so they detect the races). 5/5 pass with it.
Test helpers: `browser-setup`, `payments.debug` made adapter-neutral; `debug-credentials` (SQLite-only diagnostic) skipped on Postgres.
Evidence: `tsc` exit 0. SQLite: every test file rc 0, 0 failures (32 files). Postgres: pg-concurrency 5/5, rbac-staff 22/22, browser-setup 14/14, payments.debug 18/18 and rbac-identity, rbac-audit-store, rbac-role-config, staff-setup-resend, staff-notifications, account-setup, orders, receipt-reliability, setup-email, account-lifecycle all pass; earlier full-suite Postgres run had only the 4 now-fixed failures.
Known remaining (not claimed): outbox `save`/`adminUpdate` are read-then-write guarded by the lease token (not compare-and-set); real multi-PROCESS (not just multi-connection) test not run; other `withStockLock` callers (`receiptClaim`, `rbac/tx afterOperation`) are now unserialised on Postgres by design — receipt claim is a SQL compare-and-set; `afterOperation` side effects are independent. Least-privilege DB role, data-copy rehearsal, R2, scheduler, Neon/Render still open.

## Part AT — 2026-12-17 — B04C: least-privilege role and data-copy rehearsal

Role: `docs/b04c/db-roles.sql` — `satsuki_app` (LOGIN, NOSUPERUSER/CREATEDB/CREATEROLE): USAGE on public (no CREATE), SELECT/INSERT/UPDATE/DELETE on tables, sequences; UPDATE/DELETE/TRUNCATE revoked on `audit_log` and `role_config_versions`; no write to `payload_migrations`; owner installs the append-only triggers in the same script. `install.ts` now only VERIFIES the triggers exist (installs them only when the connected role is allowed to).
Evidence on the disposable Postgres: as `satsuki_app` — SELECT works; CREATE TABLE, DROP, TRUNCATE, ALTER, CREATE FUNCTION, DELETE/UPDATE on audit_log, write to payload_migrations all DENIED; inserting a role version is allowed and the trigger then refuses even the owner deleting it. Full app smoke as `satsuki_app`: Payload boots, triggers verified ("installed"), product create, checkout reservation, stock release succeed, audit delete denied.
Data copy: new `src/scripts/sqlite-to-postgres.ts` + `docs/b04c/data-copy-rehearsal.md`. Rehearsed on a COPY of `satsuki.db` into a fresh Postgres DB (`satsuki_rehearsal`) after the baseline: COMMITTED, all counts equal; Payload-level normalised hashes equal for orders, products, users, media, audit-log, payment-audit, staff-sessions, preferences and the populated globals. Owner's live `satsuki.db` was only copied, never opened for writing. First script run hung (one pooled connection used inside and outside its transaction) — fixed (pool of 2, transaction uses its own client). `tsc` exit 0.
Limits: dev data only (no customers/tokens/outbox/role versions), so production-copy rehearsal remains required. Open B04C: R2 storage (payment proofs on local disk), scheduler for expiry/outbox, Neon/Render decisions (pooled vs direct URL, region, SSL), backups/PITR + restore drill, deployment/rollback runbook.

## Part AU — 2026-12-17 — B04C: R2 object storage (credential-ready) and scheduler

Owner has not created R2 yet; everything below is implemented so that supplying the four R2 variables is enough.
Storage: `@payloadcms/storage-s3` 3.91.0 + `@aws-sdk/client-s3` (exact pins). `src/lib/storage.ts` enables it only when `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` are all set (else local disk as before); optional `R2_BUCKET_PROOFS` for a separate private bucket; R2 specifics handled (region auto, path style, checksum mode WHEN_REQUIRED). Media and payment proofs are streamed by the app (no public bucket needed); proofs keep the existing auth handler (payments.read, audited), which runs BEFORE the storage handler. `src/scripts/migrate-files-to-r2.ts` (`npm run files:migrate-r2`, dry run by default, `--apply`; never overwrites/deletes). `.env.example`, `docs/b04c/R2-and-scheduler-setup.md` added.
Scheduler: cron endpoint now also runs the receipt safety net (`retryPendingReceipts`, previously not scheduled — the "sweep" other code relied on never ran); response lists every job. New `GET /store/health` (ok/not ok only). `render.yaml` (web service with preDeploy migration as owner role + health check; cron job every minute) and `render-cron.Dockerfile` (curl with secret, retries). Drafts: nothing deployed.
Evidence: `tsc` exit 0; `npm run build` exit 0. `tests/storage-s3.test.mts` 6/6 (in-process S3 emulator s3rver, dev dependency): files land in the right buckets and not on local disk, media public via the app, proof refused to anonymous and to staff without payments.read, served (identical bytes) and audited for payments.read, migration script dry-run/apply/idempotent. `tests/scheduler.test.mts` 5/5 on SQLite and on PostgreSQL: 503 without secret, 401 bad secret, all jobs reported; with 3 simultaneous scheduler runs on Postgres exactly one receipt email and stock restored once. Regression: orders 20/20, payments 19/19, rbac-role-config 18/18, order-payment-permission 8/8.
Not verified: real Cloudflare R2 (emulator only; "anonymous bucket access refused" cannot be proven on the emulator — buckets must stay private), real Render cron, Docker image build of `render-cron.Dockerfile`, external alert for a stalled scheduler. A docker MinIO stand-in was not usable (image pull denied), hence s3rver.
Docs left: backups/PITR + restore drill, deployment/rollback runbook, Neon/Render decisions.

## Part AV — 2026-12-17 — B04C: storage provider selectable in the admin panel (runtime switch)

Replaces the env-only plugin of Part AU. New global `storage-settings` ("File storage", Super Administrator only, `src/globals/StorageSettings.ts`): provider auto | local | s3 (R2 or any S3-compatible), endpoint, region, media bucket, optional private proofs bucket, access key ID and secret (AES-GCM encrypted via `ENCRYPTION_KEY`, write-only, blank keeps). Saving an `s3` setting first writes/reads/deletes a test object in each bucket and refuses (nothing saved) on failure, on a non-https endpoint, or on incomplete input. `src/lib/storageSettings.ts` resolves the effective config at RUN time (cache 20 s, cleared on save; env R2_* is the "auto" default). `src/lib/storage.ts` is now one dynamic adapter on `@payloadcms/plugin-cloud-storage` for `media` and `payment-proofs`: uploads go to the active provider (local path or bucket), reads try active then the other provider (old files keep working), delete removes from both, files are always streamed by the app (payment screenshot handler with payments.read + audit still runs first), CSP/nosniff headers, proofs `private, no-store`. Schema now identical for every provider (`alwaysInsertFields`: `prefix`, `_objectkey` on media/payment_proofs) — fixes a latent problem where an env-gated plugin would have changed the schema per environment. `@payloadcms/storage-s3` removed; `@payloadcms/plugin-cloud-storage` pinned. Audit catalogue: `system.storage.change` (fields renamed to avoid the secret-looking-name guard).
Migrations CREATED (not applied to any owner database): `src/migrations/20261217_205503_storage_settings` (SQLite) and `src/migrations-pg/20261217_205507_storage_settings_pg`. Both additive (new table, 2 columns on 2 tables; old media rows get prefix 'media'). Applied and checked on COPIES only: SQLite copy and the Postgres rehearsal DB (5 existing media rows now carry prefix 'media'). OWNER ACTION: back up, then run `npx payload migrate` on the real SQLite DB.
Evidence: `tsc` 0; `npm run build` 0; types and import map regenerated. New `tests/storage-settings.test.mts` 8/8 on SQLite and on Postgres (default local; only Super Admin may read/change; wrong keys/bucket/endpoint refused and nothing changed; saved with encrypted secrets, not shown, audited without secrets; after switching, a Content Manager's upload lands in the bucket and is served; previously stored local file still resolves; product image URL works; switch back applies at once and the bucket object stays readable; delete removes it from storage). `storage-s3` 6/6 (SQLite and PG), `scheduler` 5/5 and `pg-concurrency` 5/5 on PG. Full SQLite suite: 431 passed, 0 failing files.
Limits: emulator only (no real R2); "any staff" = existing `staffOnly` rule on media (the finer `media.upload` permission is not wired to media yet; B06); other instances pick up a change within ~20 s; a bucket that is made public by mistake is outside the app's control.

## Part AW — 2026-12-17 — B04C: deployment, backup and rollback runbook

Wrote `docs/b04c/RUNBOOK.md` (topology, secrets, provisioning order, deploy, post-deploy checks, backups, restore/rollback, money-flow reminders, test procedures, incident table, known gaps), each step labelled TESTED or DRAFT. New evidence: a backup/restore drill on the rehearsal Postgres DB (`pg_dump -Fc` → `pg_restore` into a fresh database): row counts identical on orders, products, users, audit_log, media, staff_sessions, migrations; append-only triggers restored; one `transaction_timeout` warning from a client/server version mismatch (so the runbook says to use a matching client). Disposable DB `satsuki_restore` dropped.
Found and reverted: setting Payload `csrf`/`cors` to the site URL (a real hardening gap — the API has no origin allow-list) made 4 existing role-config tests fail because they call the API without an Origin header; reverted (role-config 18/18 again, tsc 0) and listed in the runbook as an owner-decision item needing a browser test.

## Part AX — 2026-12-18 — B08: shared approvals + staff email change (core)

New `staff-approvals` collection (server-written only; Super Admin read) and `src/lib/rbac/staffApprovals.ts`: request / approve / reject / cancel / verify / expire, generic `workflow` field (only `staff_email_change` operational). Flow: a staff member asks to change THEIR OWN email with a reason → one open request per person (new replaces old, old link dies) → a DIFFERENT Super Admin (`staff.manage`, no new permission) approves or rejects (reject needs a note) → on approval the NEW address gets a 24 h single-use link (new token purpose `staff_email_verify`; old address stays the sign-in until then) → opening `/staff/verify-email` only checks, the button executes: revalidates (still active, old address unchanged, new address still free), changes the email through the Users gate (`context.approvedEmailChange`, service only — every other path still refused), revokes sessions and tokens, emails the ORIGINAL address (no new address in it). Self-approval blocked for requester and subject; row-locked transitions (concurrent approve/reject/verify produce exactly one outcome); review window `REVIEW_WINDOW_MS` = 7 days (MY PROPOSAL, owner to confirm), verify window 24 h; overdue requests settle lazily and by the existing cron (`approvalsExpired` in the expire-orders response). Audit (fail-closed, domains only, never full addresses): `staff.emailChange.request/approve/reject/cancel/expire/complete`. Notification centre reused, nothing duplicated: new type `approval_requested` (permission `staff.manage`, one shared row per request, per-user read state as before, meta has no address/link); link "Open My Approvals". UI: admin view `/admin/approvals` (tabs Needs my review / My requests / History, request form, approve/reject/withdraw) and public page `/staff/verify-email`. REST: `/api/users/approvals`, `/email-change/request`, `/approvals/:id/approve|reject|cancel`, `/email-change/verify` (same-origin + signed-in for changes).
Migrations CREATED, not applied to any owner DB: `src/migrations/20261217_235905_staff_approvals`, `src/migrations-pg/20261217_235928_staff_approvals_pg` (additive: one table, two enum values). Applied to copies (SQLite copy, Postgres rehearsal DB).
Evidence: `tests/staff-approvals.test.mts` 14/14 on SQLite and on Postgres (direct-change refusal incl. service flag alone; request validation; replace-open; authority incl. wrong roles/self/inactive; full approve→verify with sessions revoked, old-address notice, replay refused, no full address in audit; reject; both expiries + sweep; revalidation (deactivated / address taken); token-purpose isolation; cancel; concurrency; My Approvals scoping; notification integration; REST same-origin and role checks). Updated `rbac-identity` message assertion. SQLite suite: 444 passed (all files rc 0 after that fix), `tsc` 0, `npm run build` 0; PG: rbac-staff 22, staff-notifications 22, scheduler 5, rbac-audit-store 9, rbac-role-config 18.
Not done / limits: screens not checked in a browser; no Super-Admin-initiated change for another person (spec lets staff request their own only); with a single Super Admin nobody can approve a Super Admin's own change (by design); separate "workflow permissions" were NOT added (needs owner approval — currently `staff.manage`); email changes by the emergency account refused; owner must back up then `npx payload migrate`.

Part AX addendum — 2026-12-18: owner CONFIRMED (a) the 7-day review window for staff email-change requests and (b) that approvers are Super Admins only via the existing `staff.manage` permission (no new workflow permission for now). The "proposal" wording above is superseded. Still open for B08: browser check of `/admin/approvals` and `/staff/verify-email`; applying the two new migrations to the owner DB after a backup.

## Part AY — 2026-12-18 — OBS-01: durable error capture + Google Sheets reporting (owner approved the plan 2026-12-18)

Built per `docs/obs01/OBS-01-plan.md`; setup in `docs/obs01/SETUP.md`. `src/lib/obs/`: `captureError()` (never throws/blocks: queued, bounded 200, 800 ms write timeout, re-entrancy guard, memory ring when the store is down), `redact.ts` (allow-listed context + scrubber for JWT/Stripe/AWS keys, auth headers, cookies, passwords/tokens, UTR/UPI refs, proof and signed URLs, query strings, emails, phones, long ids, private keys; stacks = frames only), fingerprinting, `store.ts` (one `error-events` row per fingerprint, counters, bounded recent sample, severity escalates, resolved→open on regression, info never sent, critical alert once/hour), `sheets.ts` (service-account JWT, no googleapis dependency; 13 tabs + headers; RAW values; append/update/find), `worker.ts` (atomic lease claim, `FOR UPDATE SKIP LOCKED` on Postgres, batching per tab, backoff 1/2/5/15/60 min (x4 for key/permission problems), 8 tries then dead-letter, duplicate check by fingerprint after unclear failures, outage reported to `SHEETS_DELIVERY_ERRORS`, watchdog alert, requeue, retention 90/180 days). Capture sites: Payload `afterError` hook, Next `instrumentation.ts` `onRequestError`, `withCapture` on checkout and the Stripe webhook, every scheduler step (replaced swallowed `catch`es), email outbox give-ups, browser errors via rate-limited `/store/client-error` + `ErrorReporter` in the storefront layout. Expected 4xx are never errors.
Owner-requested delivery settings: Super-Admin-only global "Error reporting (Google Sheets)": sheet link (validated https://docs.google.com/spreadsheets/d/…), service-account JSON key (write-only, encrypted, never shown), on/off, shows the service-account email to share the sheet with, last delivery status. Changes audited (`system.observability.change`, no link/key). `error-events` readable by Super Admin only; status ack/resolve and dead-letter requeue endpoints (same-origin, audited).
Notifications reuse the T38 centre (new type `system_error`, `staff.manage`, no details). Audit catalogue gained `system.error.status`, `system.error.requeue`, `system.observability.change`. AuthThrottle kind `client-error-ip` added.
Migrations CREATED, not applied to the owner DB: `src/migrations/20261218_003715_obs_error_events`, `src/migrations-pg/20261218_003720_obs_error_events_pg` (additive: 2 tables, enum values). Applied to copies only.
Evidence: `tests/obs.test.mts` 15/15 on SQLite and on Postgres (redaction fixtures; fingerprint; flood of 300 → one row; escalation/regression/info; throwing/hanging/missing sink never blocks; withCapture 4xx vs 5xx; settings access/validation/encryption/audit; fake Google token (JWT signature verified) + Sheets: tabs/headers, RAW formula-injection safety, in-place overview updates, 5-minute re-send gap, 429 backoff and recovery, outage reported in sheet, duplicate-after-lost-response, dead-letter + requeue + independent alert without error text, bad key, disabled = no calls, critical alert once, status endpoint authority, retention, two concurrent workers (Postgres) send each row once). Full SQLite suite 460 passed (all files rc 0), `tsc` 0, `npm run build` 0; PG: obs 15, payments 19, payments.debug 18, staff-approvals 14, scheduler 5.
Finding fixed on the way: the settings global's internal status writes blanked the stored key (write-only `afterRead` + merge); beforeChange now restores it. On SQLite errors wait in memory until the scheduler step (one shared connection would collide with the failing request's transaction; this caused a test hang); on Postgres they are written immediately on their own connection.
NOT verified / limits: real Google never contacted (owner must create the service account, share the sheet and paste the key: SETUP.md); `/store/client-error` route and `ErrorReporter` not browser-tested; no dashboard banner yet (alerts are in-app notification + email); capture coverage is checkout, webhook, scheduler, email outbox, Payload hook and Next unhandled errors, not every internal `catch`; sheet rows are not trimmed automatically; an error list screen beyond Payload's default list view was not built.

## Part AZ — 2026-12-18 — Storefront collections (many-to-many) + mobile banner/decor

New `product-collections` collection ("Collections", `src/collections/ProductCollections.ts`): title, slug (auto, unique, reserved words refused), status draft/published/archived, short description, cover image, list order, and home-page settings (show on home, home order, products shown). Products get a `collections` field (hasMany, several per product). No new permissions: creating/editing/archiving a collection needs `catalog.taxonomy.manage`; the three home-page fields need `content.site.edit` (field-level), both held by Super Admin, Store Manager and Content Manager by default; nobody can delete (archive instead); public reads published collections only.
Storefront: `/collections` (index tiles), `/collections/<slug>` (cover, description, its published products), `/shop` now shows the collection tiles above "All pieces", and the home page renders one section per collection marked "show on home" (in home order, each with its own product limit) with a "View collection →" link beside the collection name plus a "Browse all" link when there are several; with none marked it shows the classic "The Pieces" section as before. Reads in `src/lib/collections.ts` filter to published explicitly (Local API skips access rules). Empty collections are hidden from public lists.
Migrations (additive: 1 table + 2 relationship columns): `src/migrations/20261218_011859_product_collections`, `src/migrations-pg/20261218_011905_product_collections_pg`. Applied to copies, the Postgres rehearsal DB, and the owner's dev SQLite DB after a backup (`backups/satsuki-20261218-012022-pre-collections.db`). `src/scripts/seed-collection-one.ts` (idempotent, adds records only) created "Collection One" (published, shown on home) and put the 4 existing products in it.
Evidence: `tests/collections.test.mts` 7/7 on SQLite and Postgres (create/slug/reserved/duplicate; permissions and no delete; product in several collections; public REST sees published only; home featuring order/limit/archived skipped; permission checks; archive keeps membership); checked in the browser at 390px: home section with link beside the name, collections index, collection page.
Not done: cover images are optional and none are uploaded (tiles show a soft placeholder); collection links are not shown on the product page; header nav not changed; hero banner is still the single Home page setting (not per collection); STORE/B06 per-collection RBAC enforcement elsewhere still pending.

Data copy: `sqlite-to-postgres.ts` gained `--sync` (runs `payload migrate` on the target, adds missing columns, upserts by id, updates trigger-guarded tables like `audit_log` with the trigger disabled inside the transaction). New `src/scripts/postgres-to-postgres.ts` (`npm run db:copy-from-postgres`) does the same Postgres to Postgres. `import-from-old-db.mjs` reports columns the current database lacks. Home page content has a new Collections tab (`HomeCollectionsField`) for drag order / show / product count, plus explanatory notes on the Products section. `tsc` clean; the copy scripts have not been run against a live Postgres.



## Part BA — 2026-12-21 — SEO meta tags + PageSpeed fixes

Trigger: OG checker for the live site (66/100) then PageSpeed mobile/desktop reports. Full write-up: `docs/seo-and-performance.md`.

Changed: `seoMetadata` now takes `site` (image size/alt, `og:site_name`, `og:locale` en_IN, optional `twitter:site`); `theme-color` via `generateViewport`; `src/app/manifest.ts`; JSON-LD (`JsonLd.tsx`; Organization/WebSite on home, Product on product pages); optional "X / Twitter handle" field in Site settings → SEO with migration `20261221_074156_twitter_handle` (SQLite generated, Postgres hand-written). Caching: `src/lib/cache.ts` (`cachedRead`, tag `cms-content`, `dropCacheHook` on globals, media, products, collections); catalogue queries parallelised and cached 60 s. Speed: Payload `Critical-CH` limited to `/admin`; `prefetch={false}` on storefront links; hero through `getImageProps` with `localPatterns`; card `srcSet`; logo 359x80 with width/height; favicon fallback; 30-day cache headers and `images.minimumCacheTTL`. Health endpoint stays `/store/health` (a short-lived `/api/health` alias was added and removed). Docs: `deploy.md` 4.6 (manual deploy scheduler on cron-job.org), `guide.md` section 8, README index.

Run: `npx tsc --noEmit` clean after each step; `tests/seo.test.mts` 3/3; full suite 490/496 with 1 failure (RBAC identity test, "role, status, designation, permission version and history cannot be changed...") that fails identically without these changes, and `npm run test:all` itself fails on Node 22 (it passes a directory) so test files were run directly. Lighthouse (local, against production, mobile): 68 baseline, 89 then 95 on later deploys; desktop 96. Dev-server checks: tags, JSON-LD, manifest, srcSet, favicon, optimizer output.

NOT verified: cache drop on a real CMS save (needs an authenticated admin save); the Postgres migration (not run on a Postgres database); `next build`; scores after commits `6f63887` and `1e25ade`; hero appearance on phones after the optimizer change.

### 2026-12-25 — Site parked

The fixes were pushed and deployed; checked on https://satsuki-304l.onrender.com: home, `/shop`, `/collections`, `/store/health` returned 200, the hero is served as a 21 KB WebP (one first request got no response within 60 s). Owner then switched off the cron-job.org scheduler and the UptimeRobot monitor until the client confirms. Restart steps: `deploy.md` 4.7. Not done: PageSpeed re-run after the last commits.

### 2026-12-26 — Preloading restored (owner request)

Owner: turning prefetch off everywhere hurt the first tap; only cart and account should be excluded, and preloaded pages must not show old stock or price. Done: `StoreLink` (full preload after page load), `prefetch={false}` on cart/account links, `RefreshOnNavigate` (re-reads catalogue pages after a client-side open). Run: `npx tsc --noEmit` clean; `npx next build` succeeded; local `next start` watched in headless Chromium: preloads began after the load event, none for `/cart` or `/account`, product visible 44 ms after tap with 2 s latency, then one refresh request. Not run: phone devices, production, PageSpeed (site is parked).

### 2026-12-26 — Product photo carousel and zoom fix

The product page stacked every photo vertically and the full-screen viewer always opened at the first one. Added `src/components/ProductGallery.tsx` (CSS scroll-snap carousel, arrows, small thumbnails, resets per colour, only the first photo eager; no new library), `Lightbox` takes `start`, desktop size capped to the window height. Run: `npx tsc --noEmit` clean; headless Chromium on a temporary page with four photos (removed afterwards) at 1280x900 and 390x844: next, previous with wrap-around, thumbnail jump, zoom opens the tapped photo, no page overflow. Not run: a real swipe on a phone, changing colour on a real product with several photos (local products have one photo each), `next build`, production.

### 2026-12-26 — Back-in-stock requests (commit 2e84335) and smooth-scroll attribute (36bbf0c)

Documented from the code and tests. Sold-out colour on the product page shows `NotifyMe` (server action `app/actions/Restock.ts`, rate limited per email and IP, same reply whatever happened); cards show a Sold out badge and keep the price. Collections `restock-requests`, `restock-notices` and global `restock-settings` (`collections/Restock.ts`), logic in `lib/restock.ts`, permission `subscribers.manage`. The scheduler route runs `runRestock` before the outbox: one draft per product and colour, staff notification, manual send or automatic after `delayMinutes` (default 30, minimum 5) unless held. Sell-out before delivery cancels the email and re-queues the shopper. Stock changes at checkout now drop the content cache (`dropContentCacheAfterResponse` in `lib/inventory.ts`). Migrations in both folders: `restock_requests`, `restock_form_text`, `restock_email_template`. 36bbf0c adds `data-scroll-behavior="smooth"` to the storefront `<html>`. Docs: `guide.md` section 5, `deploy.md` 4.6/4.7, README, `docs/seo-and-performance.md`.


### 2026-12-26 — Admin previews

Staff-only draft preview in a resizable side panel (`PreviewButtons.tsx`, `lib/preview.ts`, `proxy.ts`, `DraftNotice.tsx`); fixed a Postgres error from filtering products on a missing `archived` status. Then live brand and sharing cards (`BrandPreview.tsx`, `SharePreview.tsx`) replaced the page buttons on the Site settings Brand and SEO tabs, and cards were added to products, collections and the Home page SEO tab. Run: `npx tsc --noEmit` clean; cards seen in headless Chrome on a throwaway SQLite database. Not run: the Site settings SEO tab again after the card component was shared, the account tabs after removing General's previews, production. Docs: `guide.md` sections 7 and 8, `docs/seo-and-performance.md`.

### 2026-12-26 — Back-in-stock settings merged into the emails screen

The two settings now sit above the list on **Back-in-stock emails** (`RestockSettingsPanel.tsx`, saved through the existing `restock-settings` global, so no database change); the global is hidden from the menu and dashboard. Run: `npx tsc --noEmit` clean; restock and RBAC engine tests passed; saved and reloaded in headless Chrome on a throwaway SQLite database. Not run: a non-Super-Admin account in the browser.
