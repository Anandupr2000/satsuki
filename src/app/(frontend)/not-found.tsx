import Link from 'next/link'

// Shown inside the storefront layout when a page calls notFound() (unknown product, collection or order).
export default function NotFound() {
  return (
    <section className="mx-auto grid max-w-xl justify-items-center gap-4 px-6 py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="text-[2.4rem]">This page could not be found</h1>
      <p className="m-0 text-muted">The link may be old, or the piece is no longer available.</p>
      <Link href="/shop" className="btn mt-2">Browse the shop</Link>
    </section>
  )
}
