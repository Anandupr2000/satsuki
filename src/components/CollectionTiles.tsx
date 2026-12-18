import Link from 'next/link'
import type { CollectionView } from '@/lib/collections'

// One tile per collection: cover image, name, short description, piece count. Used on /collections and on /shop.
export function CollectionTiles({ items }: { items: CollectionView[] }) {
  return (
    <div className="coll-grid">
      {items.map((c) => (
        <Link key={c.id} href={`/collections/${c.slug}`} className="coll-tile">
          <div className="coll-cover">{c.image ? <img src={c.image.src} alt={c.image.alt || c.title} loading="lazy" /> : <span aria-hidden="true" className="coll-blank" />}</div>
          <h3>{c.title}</h3>
          {c.intro && <p>{c.intro}</p>}
          <span className="eyebrow">{c.count} {c.count === 1 ? 'piece' : 'pieces'}</span>
        </Link>
      ))}
    </div>
  )
}
