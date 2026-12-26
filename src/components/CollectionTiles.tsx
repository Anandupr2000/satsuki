import { StoreLink } from '@/components/StoreLink'
import type { CollectionView } from '@/lib/collections'

// One tile per collection: cover image, name, short description, piece count. Used on /collections and on /shop.
export function CollectionTiles({ items }: { items: CollectionView[] }) {
  return (
    <div className="collection-tiles">
      {items.map((c) => (
        <StoreLink key={c.id} href={`/collections/${c.slug}`} className="collection-tile group">
          <div className="collection-tile__media">{c.image ? <img src={c.image.src} alt={c.image.alt || c.title} loading="lazy" className="collection-tile__image" /> : <span aria-hidden="true" className="collection-tile__placeholder" />}</div>
          <h3 className="collection-tile__title">{c.title}</h3>
          {c.intro && <p className="collection-tile__intro">{c.intro}</p>}
          <span className="eyebrow">{c.count} {c.count === 1 ? 'piece' : 'pieces'}</span>
        </StoreLink>
      ))}
    </div>
  )
}
