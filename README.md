# SATSUKI store: Payload CMS + Next.js ecommerce

A storefront and admin for SATSUKI's embroidered unstitched salwar suit sets.

- **Admin panel** (`/admin`): products, images, stock, orders, early-access subscribers.
- **Storefront**: home, shop, product pages, bag, order confirmation.
- **Checkout**: Stripe Checkout in INR, India shipping address and phone collected.
  Prices and stock are always read from the database on the server.
- **Orders**: created by the Stripe webhook, which also reduces stock. Idempotent.
- **Early-access list**: the "Join the list" form saves to the Subscribers collection.

## Setup

```bash
npm install
cp .env.example .env        # set PAYLOAD_SECRET + Stripe keys
npm run dev                 # http://localhost:3000
```

1. Open `http://localhost:3000/admin` and create the first admin user.
2. `npm run generate:importmap` (re-run if you add custom admin components).
3. `npm run seed` loads the 4 Collection One pieces using photos from the current site.
   **Prices (₹2,499) and stock (10) are placeholders. Edit them in the admin.**

## Stripe webhook (local)

```bash
stripe listen --forward-to localhost:3000/store/webhook
```
Copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET`. In production, add an endpoint
`https://YOUR-DOMAIN/store/webhook` for the `checkout.session.completed` event.

## Before going live

- Switch the database to Postgres (`@payloadcms/db-postgres`) and media to cloud storage
  (`@payloadcms/storage-s3` or Vercel Blob): SQLite and local files don't suit serverless hosting.
- Set `NEXT_PUBLIC_SITE_URL` to your real domain.
- Add shipping charges (Stripe `shipping_options` in `src/app/store/checkout/route.ts`), GST handling, and
  order-confirmation emails (e.g. Payload `email` adapter with Resend).
- Use Razorpay instead of Stripe if you prefer UPI-first checkout: only `store/checkout` and `store/webhook` change.

## Structure

```
src/collections/   Users, Media, Products, Orders, Subscribers
src/app/(payload)/ admin + REST API (Payload)
src/app/(frontend)/ storefront pages and styles
src/app/store/     checkout, webhook, subscribe endpoints
src/seed.ts        loads Collection One
```
