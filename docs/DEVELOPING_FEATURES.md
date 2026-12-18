# How to build a feature in this project (Payload + Next.js)

A hands-on guide for any developer, with or without AI help. It uses a real feature, **storefront Collections**, as the worked example, so every step points at real files you can open.

## 0. Know the stack and the rules first

- Payload 3.91 (CMS, admin panel, API) inside Next ^16 (storefront), React 19, TypeScript.
- Dev database is SQLite (`satsuki.db`). Production is PostgreSQL. **Both need a migration** for every schema change (`src/migrations` and `src/migrations-pg`).
- `AGENTS.md` warns that this Next.js differs from what you may know. Read `node_modules/next/dist/docs/` before writing Next code.
- Project rules: no new permissions without owner approval, no destructive operations on owner data, back up before migrating, never print secrets, never use Payload `push` instead of reviewed migrations.

## 1. The loop

1. Decide the data model (what is stored, who may read/write it).
2. Add or edit a **collection** (many records) or **global** (one settings record) in `src/collections` or `src/globals`.
3. Register it in `src/payload.config.ts`.
4. Regenerate types, then create **two migrations** (SQLite + Postgres).
5. Write storefront reads in `src/lib/*.ts` and pages in `src/app/(frontend)/`.
6. Write tests, run them on SQLite and Postgres.
7. Check it in a browser, then update `PROGRESS.md` / docs.

## 2. Data model: a collection

Open `src/collections/ProductCollections.ts`. The pattern:

- `slug` is the internal name and the API path (`product-collections`). Avoid the plain word "collections" (confusing with Payload's own).
- `fields`: `text`, `textarea`, `select`, `checkbox`, `number`, `upload` (to `media`), `relationship`.
- `admin`: `group` (sidebar section), `useAsTitle`, `defaultColumns`, field `description` text for editors.
- `hooks.beforeValidate`: derive/clean data, e.g. build the slug from the title and reject reserved words by throwing an `Error`.
- `unique: true, index: true` on slugs; `index: true` on fields you filter by.

### Many-to-many
In `src/collections/Products.ts` add a `relationship` field with `relationTo: 'product-collections'` and `hasMany: true`. A product then holds a list of collection ids. Filtering from the other side works: `where: { collections: { equals: id } }`.

### One-off settings
Use a global (see `src/globals/HomePage.ts`, `SiteSettings.ts`). The site reads them via `getSite()` / `getHome()` in `src/lib/site.ts`, which merge saved values over `SITE_DEFAULTS` / `HOME_DEFAULTS` so a blank field never shows blank on the site. When you add a global field, **also add its default in `site.ts`**. Example: the footer `copyright` field (with `{year}` replaced at render time).

## 3. Access control and permissions

Payload does not protect anything unless you write access functions.

- Collection `access`: `read`, `create`, `update`, `delete`. Return `true`, `false`, or a **query** (e.g. `{ status: { equals: 'published' } }`) to filter rows. Collections do public-read-published-only this way.
- Field `access` (`create`, `update`) restricts individual fields. Collections use it so only people with `content.site.edit` can change the "show on home page" fields.
- Helpers: `isStaffUser`, `staffOnly` (`src/lib/access.ts`), `can(user, 'permission.id')` (`src/lib/rbac/engine.ts`).
- Permissions are defined in `src/lib/rbac/registry.ts`. **Reuse existing ones** (`catalog.taxonomy.manage`, `content.site.edit`). Adding one needs owner approval.
- Prefer "archive" over delete: `delete: () => false`.
- **The Local API (`payload.find` in server code) skips access rules by default.** So storefront reads must filter explicitly (`status = published`). See `src/lib/collections.ts`.

## 4. Register, types, migrations

1. Add the collection to the array in `src/payload.config.ts` (plus its import).
2. Regenerate types: `npm run generate:types`; then `npx tsc --noEmit`. A type error such as "not assignable to CollectionSlug" just means types are stale.
3. `npm run generate:importmap` only if you added admin UI components.
4. Migrations (never use `push`):
   - SQLite, on a **copy** of the dev DB:
     `cp satsuki.db /tmp/copy.db && DATABASE_URI=file:/tmp/copy.db DB_PUSH=false npx payload migrate:create my_feature`
   - Postgres (needs the test container running):
     `yes "" | DATABASE_URI=postgres://sat:sat@localhost:54329/satsuki_rehearsal npx payload migrate:create my_feature_pg`
     (`yes ""` answers the interactive prompt.)
   - Read the generated SQL. Additive changes are safe; anything that drops or rewrites tables needs a decision.
5. Apply to the dev DB **only after** `cp satsuki.db backups/satsuki-$(date +%Y%m%d-%H%M%S)-pre-<name>.db`, then `DB_PUSH=false npx payload migrate`.
6. For existing data, add an idempotent seed script (`src/scripts/seed-collection-one.ts`: creates the collection, assigns products only if they have none). Run with `npx payload run <file>`.

Postgres test container (if missing): `docker run -d --name satsuki-pg-test -e POSTGRES_USER=sat -e POSTGRES_PASSWORD=sat -p 54329:5432 postgres:16`.

## 5. Storefront

- Reads live in `src/lib/collections.ts`: small functions (`listCollections`, `getCollection`, `productsOf`, `featuredCollections`) taking a `payload` client. Validate any URL param (the slug is regex-checked) and always filter `published`.
- Pages are server components under `src/app/(frontend)/`: `collections/page.tsx` (index), `collections/[slug]/page.tsx` (note `params` is a Promise in this Next version: `await params`), `shop/page.tsx`, home `page.tsx`. Use `export const dynamic = 'force-dynamic'` for CMS-driven pages and call `notFound()` for unknown slugs.
- Shared UI: `components/CollectionTiles.tsx`, `ProductCard`. Styles are plain CSS in `src/styles/_legacy.scss` (old rules) and Tailwind utilities in the markup; mobile rules sit in the `@media (max-width: 600px)` block.
- Home page behaviour: sections for collections marked "show on home" (ordered, each with its own product limit), a link beside each name, falling back to the old section when none are marked. Fall back gracefully whenever CMS data may be empty.

## 6. Tests

- File: `tests/collections.test.mts`. Run: `node --import tsx --test --test-force-exit tests/collections.test.mts`.
- `startHarness()` (`tests/helpers/harness.mts`) boots Payload on a throwaway DB; `signedIn` (`tests/helpers/roleConfig.mts`) builds a user per role.
- Test the rules, not just the happy path: each role allowed/denied, public sees only published, nobody can delete, reserved/duplicate slugs refused, ordering and limits, archiving hides but keeps data. Use `overrideAccess: false` plus `user` to exercise access, and `handleEndpoints` for the public REST view.
- Run on Postgres too: `TEST_DATABASE_URI=postgres://sat:sat@localhost:54329/satsuki_test node --import tsx ...` (the harness wipes that DB).
- SQLite uses one connection: do not run concurrent writes inside one test.
- Before finishing: `npx tsc --noEmit`, the full suite, `npm run build`.

## 7. Check it for real

Start `npm run dev`, open the page, check the admin form, try a user without permission. For mobile look, view the page in a 390px-wide iframe or browser devtools.

## 8. Checklist

- [ ] Fields, access, hooks defined; defaults added in `site.ts` if a global changed
- [ ] Registered in `payload.config.ts`; types regenerated; `tsc` clean
- [ ] SQLite and Postgres migrations generated, reviewed, dev DB backed up before applying
- [ ] Existing data handled (seed script, idempotent)
- [ ] Storefront reads filter by published and validate input
- [ ] No new permission unless the owner approved
- [ ] Tests on SQLite and Postgres, full suite, build
- [ ] `PROGRESS.md` / `PROGRESS_COMPACT.md` updated

## 9. Working with an AI assistant

Give it: the goal, the rules in section 0, and the file to imitate ("follow `ProductCollections.ts`"). Ask it to make a plan first, back up before migrations, and show test output. Read the generated migration SQL yourself; that is the step most worth a human eye.
