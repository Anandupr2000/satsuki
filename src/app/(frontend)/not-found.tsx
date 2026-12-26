import { StoreLink } from '@/components/StoreLink'

// Shown inside the storefront layout when a page calls notFound() (unknown product, collection or order).
export default function NotFound() {
  return (
    <section className="not-found">
      <p className="eyebrow">404</p>
      <h1 className="not-found__title">This page could not be found</h1>
      <p className="not-found__text">The link may be old, or the piece is no longer available.</p>
      <StoreLink href="/shop" className="btn not-found__button">Browse the shop</StoreLink>
    </section>
  )
}
