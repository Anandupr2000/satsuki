# SEO and performance (December 2026)

What the storefront sends to search engines and social platforms, how page reads are cached, and what was done to speed pages up. Written after a PageSpeed / OG-score review of the live site (OG score 66; Lighthouse mobile 68, later 95; desktop 96).

## 1. Page metadata (`src/lib/seo.ts`)

`seoMetadata({ seo, title, description, image, site, path })` builds every page's metadata. Callers pass the whole `site` (from `getSite()`); the default sharing image, brand name and X handle come from it.

| Tag | Source |
|---|---|
| `og:image` + `og:image:width/height/alt` | og image, then meta image, then the page's own photo (`image`, a media object or a URL), then the site default image. Width, height and alt come from the media record. A bare URL has no size; alt falls back to the page title |
| `og:site_name` | `site.brandName` |
| `og:locale` | `en_IN` (fixed) |
| `twitter:site` | Site settings → SEO → **X / Twitter handle** (optional; emitted only when set; `@` added if missing) |
| `theme-color` | `generateViewport()` in `src/app/(frontend)/layout.tsx`, from the brand colour |
| Web manifest | `src/app/manifest.ts` → `/manifest.webmanifest` (name, colours from Site settings; icons `/site-icon/192` and `/512` when a site icon is set) |
| JSON-LD | `src/components/JsonLd.tsx` (escapes `<`). Home: `Organization` + `WebSite`. Product page: `Product` + `Offer` (INR, in/out of stock). The Organization logo is omitted when `NEXT_PUBLIC_SITE_URL` is not set |

**Admin sharing cards:** `src/components/admin/SharePreview.tsx` repeats these fallbacks in the browser so staff can see the card while editing (site, home, product, collection). It does not call `seoMetadata`, so **change both together**, including each page's own title, description and photo passed in by its `generateMetadata`.

**Content to keep right (not code):** the default sharing image should be **1200×630**. The old one was 1376×768.

### Migration for the X handle
`twitter_handle`: SQLite `src/migrations/20261221_074156_twitter_handle` (generated) and Postgres `src/migrations-pg/20261221_074156_twitter_handle_pg` (hand-written, snapshot patched from the previous one; review before running on production). Adds `seo_twitter_handle` to `site_settings` and `version_seo_twitter_handle` to `_site_settings_v`.

## 2. Caching of CMS reads (`src/lib/cache.ts`)

Pages stay `force-dynamic`, but the public reads inside them are remembered between requests with `unstable_cache`:

- `cachedRead(key, load, seconds)` wraps a read. Outside a Next request (scripts, tests) it just runs the read. Errors are never cached.
- Everything shares one tag, `cms-content`. `dropContentCache()` / `dropCacheHook` call `revalidateTag('cms-content', { expire: 0 })`, so the next view is fresh.
- Hooked (`afterChange`, and `afterDelete` where listed): the Site settings, Home page and Account settings globals; collections `media`, `products`, `product-collections`.
- Cached: site settings, home page, account text (safety-net window **300 s**); catalogue reads for home, shop, collections and product pages (**60 s**, `CATALOGUE_SECONDS`).
- The emergency snapshot fallback (`snap`) wraps the cache, so an outage still serves the last good copy.
- Not cached: anything per-customer, checkout, orders, accounts.
- Stock changes made by checkout bypass Payload hooks, so `lib/inventory.ts` calls `dropContentCacheAfterResponse()`: the cache is dropped after the response, once the transaction has committed. Checkout always checks real stock.

Catalogue queries also run in parallel now (`src/lib/collections.ts`: one count and one products query per collection used to run one after another; the shop and home pages used to await each read in turn).

**Draft preview** (`src/lib/preview.ts`, `src/proxy.ts`): `?preview=1` from signed-in staff reads the latest drafts. `cachedRead` and `snap` are bypassed, so drafts never enter the cache or the public fallback snapshots. Products have no `archived` status, and Postgres rejects filtering on it (SQLite does not), so check new queries against Postgres.

## 3. Speed changes and why

Measured with Lighthouse against production (details in section 5).

| Problem found | Change |
|---|---|
| Payload adds `Critical-CH: Sec-CH-Prefers-Color-Scheme` to every path; Chrome answers by loading the page twice (~1 s) | `next.config.mjs` limits Payload's client-hint headers to `/admin/:path*`. Keep this wrapper when upgrading Payload |
| Link prefetches started while the page was still loading | Storefront links use `StoreLink` (`src/components/StoreLink.tsx`): nothing is fetched until the page's `load` event, then the **whole** target page is preloaded as the link comes on screen. `/cart` and `/account/*` are never preloaded (`prefetch={false}`). Use `StoreLink` for new public links. (Replaced, on 26 December, the earlier `prefetch={false}` on every link) |
| Hero not prioritised, 71 KB JPEG | Home hero uses `getImageProps` (Next image optimizer, `priority`) with a plain `<img>` so the CSS is unchanged. Needs `images.localPatterns` for `/api/media/file/**` (`?prefix=media`) in `next.config.mjs`. Falls back to a plain `<img fetchPriority="high">` if the media has no dimensions |
| Product cards served 800 px images | `srcSet` thumb 400w / card 800w with `sizes` |
| Logo 51 KB, unsized | `public/satsuki-logo.png` is 359×80 (9 KB, palette PNG, about 2× its display size); header/footer logos carry `width`/`height` (`logoWidth/logoHeight` on `SiteData`; default 359×80) |
| `/favicon.ico` 404 took seconds when no icon set | Falls back to the shop logo as a 48 px PNG |
| Short image cache | `Cache-Control` 30 days + stale-while-revalidate for `/api/media/file/*`, `/satsuki-logo.png`, `/floral-notify.png`; `images.minimumCacheTTL` 30 days |
| `/api/health` | Briefly added as an alias, then removed. The health endpoint is **`/store/health`** |

Effects on quality and behaviour: hero is re-encoded at quality 75; the logo may look slightly soft on 3× screens; a replaced media file under the *same* file name can look stale for up to 30 days (new uploads get new names).

**Preloading and freshness:** a preloaded page can sit in the browser for up to 5 minutes (Next's minimum setting is 30 s, so it cannot be turned off). `RefreshOnNavigate` (in the storefront layout) therefore shows the preloaded page at once and immediately calls `router.refresh()` on catalogue pages, swapping in current stock and prices. Cost: one server request per visible link, plus one per page opened. Checked with a local production build and a 2 s network delay: the product page appeared in 44 ms, then refreshed.

## 4. Hosting notes

> **Parked since 25 December 2026:** the cron-job.org job and the UptimeRobot monitor are off until the client confirms (deploy.md 4.7). The next two bullets about them describe the live setup.

- Render web service (Singapore) and Neon (ap-southeast-1) share a region.
- The service was created manually (not from `render.yaml`). The scheduler is a **cron-job.org** job, every minute, `POST /store/cron/expire-orders` with `Authorization: Bearer <CRON_SECRET>` (deploy.md 4.6). Because it queries the database each minute, it also keeps Neon from suspending.
- UptimeRobot monitors `/store/health` (a real DB query).
- Lighthouse's "server response time" can read ~20 ms because Render/Cloudflare send a `103 Early Hints` first; the real HTML can take much longer. Time the full response (`curl -w '%{time_total}'`), not just TTFB.

## 5. Measuring
- PageSpeed Insights' API is rate-limited without a key. Run Lighthouse locally against production instead.
- In WSL, `chrome-launcher` mistakes the environment for Windows. Start Chromium yourself, then point Lighthouse at it:

```bash
chromium --headless=new --no-sandbox --remote-debugging-port=9333 --user-data-dir=/tmp/lh-profile about:blank &
npx lighthouse https://YOUR-SITE --port=9333 --only-categories=performance --form-factor=mobile --output=json --output-path=lh.json
```
- Scores vary by about ±3 between runs; compare two or three runs.

## 6. Left as is (and why)
- Unused / legacy JavaScript (~29 KiB / ~14 KiB): Next and React runtime. A custom `browserslist` does not remove it.
- Render-blocking CSS (~150 ms mobile, ~7 ms desktop): the only fix, `experimental.inlineCss`, would also inline the admin's large stylesheet.
- SVG favicon tip: the site icon is an uploaded raster.
- Hero is not cropped to Payload's `card` size (3:4 crop would change the banner).

## 7. Results (production, Lighthouse)
| Run | Performance | Speed Index | LCP |
|---|---|---|---|
| Baseline (mobile) | 68 | 16.6 s | 5.7 s |
| After SEO + caching deploys (mobile) | 89 | 11.3 s | 2.3 s |
| After speed fixes (mobile) | 95 | 5.5 s | 2.0 s |
| Same deploy (desktop) | 96 | 2.0 s | 0.4 s |

Not yet re-measured: the 30-day cache, smaller logo and hero-optimizer commits (`6f63887`, `1e25ade`).
