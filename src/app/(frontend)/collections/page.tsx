import Link from 'next/link'
import { CollectionTiles } from '@/components/CollectionTiles'
import { listCollections } from '@/lib/collections'
import { getPayloadClient } from '@/lib/payload'
import { getSite } from '@/lib/site'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const site = await getSite()
  return { title: `Collections — ${site.brandName}` }
}

// The collections index. Every published collection with pieces to show.
export default async function Collections() {
  const payload = await getPayloadClient()
  const items = await listCollections(payload)
  return (
    <section className="section">
      <h1 className="page-title">Collections</h1>
      {items.length === 0 ? <p className="catalog-empty">No collections are available right now. <Link href="/shop">Browse all pieces</Link>.</p> : <CollectionTiles items={items} />}
      {items.length > 0 && <p className="catalog-more"><Link href="/shop" className="view-all">All pieces <span className="view-all__arrow">→</span></Link></p>}
    </section>
  )
}
