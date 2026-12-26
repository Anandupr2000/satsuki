# SATSUKI

Online store for embroidered unstitched salwar suit sets. A Next.js storefront and a Payload CMS admin panel in one app, with Stripe and manual UPI checkout, role-based staff access, order and email workflows, and a production setup on Render, Neon (PostgreSQL) and Cloudflare R2.

## Features

**Storefront**
- Home page, shop, product pages with variants, collections, cart, checkout, order tracking and customer accounts.
- Back-in-stock requests on sold-out pieces: staff get a draft when stock returns and send it by hand, or let it send itself after a wait.
- Home page content is edited in the admin: hero, products section, **Collections** (drag the rows to set the order, tick which ones to show) and the email sign-up block.
- Payments: Stripe (INR) and direct UPI QR with manual confirmation. Razorpay is configuration only. The order shoppers see the methods in is set in the admin by dragging rows.

**Admin and operations**
- Payload admin at `/admin`: products, collections, orders, customers, staff, site and email settings, file storage and observability.
- Role-based access control (RBAC) with staff approvals, an audit log (append-only) and an emergency Super Admin account.
- Transactional emails with an outbox, retries and an email log.
- Error capture with delivery to a Google Sheet, and database health checks.
- Resilience: when the database is down, the storefront serves emergency snapshots from local disk and read-only pages keep working.

## Tech stack

| Area | Choice |
|---|---|
| App | Next.js 16, React 19, TypeScript |
| CMS and admin | Payload 3.91 |
| Database | SQLite for local development, PostgreSQL (Neon) for production |
| Files | Local disk in development, Cloudflare R2 in production |
| Payments | Stripe, direct UPI QR (Razorpay: configuration only) |
| Styling | Tailwind CSS 4 and SCSS |
| Hosting | Render (web service); the scheduler is a Render cron job, or cron-job.org on a manual deploy (see deploy.md 4.6) |

Requires **Node 20.9 or newer** (Render is pinned to 22).

> This project uses a Next.js version with breaking changes. Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (see `AGENTS.md`).

## Getting started

```bash
npm install
cp .env.example .env      # then fill in the values below
npm run dev               # http://localhost:3000, admin at /admin
```

Minimum `.env` for local development:

| Variable | Purpose |
|---|---|
| `PAYLOAD_SECRET` | Signs admin sessions |
| `NEXT_PUBLIC_SITE_URL` | Public address, e.g. `http://localhost:3000` |
| `DATABASE_URI` | Leave empty for local SQLite (`satsuki.db`). A `postgres://` URL switches to PostgreSQL |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional locally. Use **test** keys |

Production adds `MIGRATION_DATABASE_URI`, `ENCRYPTION_KEY`, `ORDER_LINK_SECRET`, `CRON_SECRET`, `APP_URL` and the `R2_*` variables. They are listed in `.env.example` and `render.yaml`.

On first run open `/admin`. The first-user screen creates the first **Super Administrator**.

Optional sample data:

```bash
npm run seed              # sample catalog
npm run seed:variants     # sample product variants
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Run, build and serve the app |
| `npm run generate:types` | Regenerate `src/payload-types.ts` after a schema change |
| `npm run generate:importmap` | Regenerate the admin import map after adding admin components |
| `npm run test:all` | Run every test (also `test:orders`, `test:payments`, `test:rbac`, `test:accounts`, `test:notifications`) |
| `npm run orders:expire` / `outbox:run` | Run order expiry and the email outbox by hand (in production the scheduler does this every minute: cron-job.org calling `/store/cron/expire-orders`) |
| `npm run rbac:provision-emergency` | Create the protected emergency Super Administrator |
| `npm run files:migrate-r2` | Move `media/` and `payment-proofs/` to Cloudflare R2 |
| `npm run db:copy-from-sqlite` | Copy a SQLite backup into PostgreSQL (add `--sync` to merge into a target that already has data) |
| `npm run db:copy-from-postgres` | Copy one PostgreSQL database into another (same `--sync` option) |

Type-check with `npx tsc --noEmit`.

## Database and migrations

- Local development uses SQLite. Production uses PostgreSQL. Payload's `push` is **not** used: every schema change ships as a reviewed migration.
- Each schema change needs **two** migrations: one in `src/migrations` (SQLite) and one in `src/migrations-pg` (PostgreSQL).
- Back up before migrating. Never run `migrate:down`, `migrate:reset` or `migrate:fresh` against a database that holds real data.
- Moving data between databases: see "Moving existing data into Neon" in [deploy.md](deploy.md).

## Project layout

```
src/
  app/(frontend)/   storefront pages (home, shop, product, collections, cart, account, track)
  app/(payload)/    Payload admin routes
  app/store/        API routes: checkout, webhook, health, cron, admin helpers
  collections/      Payload collections (products, orders, customers, users, ...)
  globals/          Payload globals (home page, site, payment, email settings, ...)
  components/       storefront and admin components
  lib/              business logic: orders, payments, email, RBAC, emergency snapshots
  migrations/       SQLite migrations
  migrations-pg/    PostgreSQL migrations
  scripts/          operational scripts (data copy, outbox, seeds, RBAC)
tests/              node:test suites
docs/               feature guides, RBAC, payments and production runbooks
```

## Deployment

Production runs on Render with Neon and Cloudflare R2. The full checklist (environment variables, first deploy, go-live, backups, rollback) is in **[deploy.md](deploy.md)**, and the Render blueprint is `render.yaml`. The scheduler (a Render cron job, or cron-job.org when the service was deployed by hand, see deploy.md 4.6) is required: it runs order expiry, email retries and error delivery.

## More documentation

- [guide.md](guide.md): day-to-day guide for the people who run the shop (no technical knowledge needed).
- [docs/DEVELOPING_FEATURES.md](docs/DEVELOPING_FEATURES.md): how to build a feature in this project, with a worked example.
- [docs/seo-and-performance.md](docs/seo-and-performance.md): page metadata, JSON-LD and manifest, how page reads are cached, and the speed fixes with how to measure them.
- [docs/emergency-workflow.md](docs/emergency-workflow.md): what happens when the database is down.
- [docs/rbac/](docs/rbac): RBAC reports and the emergency Super Admin guides.
- [docs/payments/](docs/payments): the payments specification.
- [docs/b04c/](docs/b04c): production runbook, R2 and scheduler setup, database roles, data-copy rehearsal.
- [PROGRESS.md](PROGRESS.md): running log of what has been built and verified.

## Working with AI agents

The RBAC work was delivered in controlled batches. Keep that process when using an AI agent here:

- `instructions.md` is the RBAC master and `AI-agent-handoff.md` records progress. Read both before each batch. Load other reference documents only as needed.
- Prompts in `prompts/` are staged templates, not authorization to run. After each batch, return the completion report to the owner and wait for explicit approval before continuing.
- The repository is authoritative for what is actually implemented. Do not deploy intermediate batches.
- Project rules: no new permissions without owner approval, no destructive operations on owner data, back up before migrating, never print secrets.
