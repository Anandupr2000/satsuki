# Tailwind + SCSS migration: status and method

Branch: `tailwind-migration`.

## Layout
- `src/styles/tailwind.css` (plain CSS through PostCSS): Tailwind theme + utilities, colour tokens bridged to the CMS variables (`bg-paper`, `text-brand`, ...). No preflight yet (old reset still in use).
- `src/styles/globals.scss`: wraps `_legacy.scss` in `@layer components`, so utilities override it. CMS "Custom CSS" is unlayered and wins over both.
- `src/styles/_legacy.scss`: the old hand-written rules. It was de-duplicated (323 identical repeated rules removed, 1509 -> 765 lines) with no change to computed styles on 6 pages x 2 widths.

## Converting a component
1. List its effective rules: every rule (all media queries) that mentions its classes, later rules win.
2. Replace classNames with utilities; keep exact values with arbitrary values (`text-[.95rem]`, `max-[800px]:...`).
3. Delete the now-unused rules from `_legacy.scss`.
4. Compare computed styles before/after in the browser (see below); expect zero differences.

## Visual-equality check
In Chrome on the running dev site, run a script that loads each page in 390px and 1280px iframes, hashes the computed style of every element, stores it in `localStorage` (`cap_before`), then re-runs after the change (`cap_after`) and lists elements whose hash differs. Interactive states (open mobile menu, lightbox, hover) are not covered: check those by hand.

## Done
- Footer, collection tiles, collection page, header (incl. mobile menu).
## Not done
- Home page, shop/product cards, product page, cart/checkout, account forms, order pages, UPI pages, toasts, the four `*.module.css` files; then enable Tailwind preflight and remove `_legacy.scss`.

## Final status: migration complete

- `_legacy.scss` is deleted. `src/styles/_base.scss` holds only the CSS variables, element defaults, focus ring and the dialog scroll lock, in `@layer base`.
- Every storefront component, page and form uses Tailwind utilities. The four `*.module.css` files and the unused `Decor.tsx` are removed.
- Shared class strings live in `src/lib/ui.ts` (buttons, fields, transactional "tx" style, auth forms). Use `cn()` to merge.
- The CMS Custom CSS is unlayered, so it still overrides everything.
- Verified: `tsc` clean, `npm run build` OK, 470 SQLite tests passing, style-snapshot diffs show only the intended changes (footer now single column, transactional inputs and buttons use the plain `.tx` sizing).
- Not exercised in a browser: order-complete, track, pay/upi and account order pages (they need real orders), the lightbox, and the unfinished-order toast. Check these by hand.

## Styling convention (final): class names in markup, Tailwind in one SCSS file

All storefront styles are in `src/styles/globals.scss` (like the old global.css). Markup uses readable class names; the utilities are applied with `@apply`:

```tsx
<h1 className="page-title">...</h1>
```
```scss
.page-title { @apply mb-10 text-[clamp(2.6rem,5vw,4.2rem)]; }
```

- The file is sectioned: base (variables, element defaults), shared classes (.btn, .section, .page-title, .field ...), then Layout, Home, Catalog, Product, Checkout, Order, Account. `@reference './tailwind.css'` makes `@apply` work.
- To add styling, add a class in the matching section and use it in the TSX. Later rules win, so a local class placed after a shared one overrides it.
- `src/lib/ui.ts` only exports `cn()` for joining conditional class names.
