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
- Footer, collection tiles, collection page.
## Not done
- Header (and its open mobile menu), home page, shop/product cards, product page, cart/checkout, account forms, order pages, UPI pages, toasts, the four `*.module.css` files; then enable Tailwind preflight and remove `_legacy.scss`.
