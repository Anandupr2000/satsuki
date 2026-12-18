import Link from 'next/link'
import type { CollectionView } from '@/lib/collections'

// One tile per collection: cover image, name, short description, piece count. Used on /collections and on /shop.
export function CollectionTiles({ items }: { items: CollectionView[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] sm:gap-x-6 sm:gap-y-8">
      {items.map((c) => (
        <Link key={c.id} href={`/collections/${c.slug}`} className="group flex flex-col gap-1.5">
          <div className="aspect-[4/3] overflow-hidden rounded-[.6rem] bg-band">{c.image ? <img src={c.image.src} alt={c.image.alt || c.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-[600ms] group-hover:scale-[1.03]" /> : <span aria-hidden="true" className="block h-full w-full bg-[linear-gradient(135deg,var(--band),color-mix(in_srgb,var(--brand)_14%,var(--paper)))]" />}</div>
          <h3 className="mt-3 text-[1.15rem] sm:text-[1.7rem]">{c.title}</h3>
          {c.intro && <p className="m-0 text-[.75rem] text-muted sm:text-[.95rem]">{c.intro}</p>}
          <span className="eyebrow">{c.count} {c.count === 1 ? 'piece' : 'pieces'}</span>
        </Link>
      ))}
    </div>
  )
}
