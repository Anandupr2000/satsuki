import Link from 'next/link'
import { CollectionTiles } from '@/components/CollectionTiles'
import { listCollections } from '@/lib/collections'
import { ProductCard } from '@/components/ProductCard'
import { getPayloadClient } from '@/lib/payload'
import { getSite } from '@/lib/site'
import { getVariants } from '@/lib/variants'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const site = await getSite()
  return { title: `${site.text.shopTitle} — ${site.brandName}` }
}

export default async function Shop() {
  const site = await getSite()
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'products',
    where: { status: { equals: 'published' } },
    limit: 100,
    depth: 1,
    sort: 'createdAt',
  })

  const collections = await listCollections(payload)
  return (
    <section className="section">
      {collections.length > 0 && (
        <>
          <div className="section-head"><h2>Collections</h2><Link href="/collections" className="view-all-link">All collections <span>→</span></Link></div>
          <CollectionTiles items={collections} />
          <h1 className="page-title" style={{ marginTop: '3rem' }}>All pieces</h1>
        </>
      )}
      {collections.length === 0 && <h1 className="page-title">{site.text.shopTitle}</h1>}
      {docs.length === 0 ? (
        <p className="muted">{site.text.shopEmpty}</p>
      ) : (
        <div className="grid">
          {docs.map((p) => (
            <ProductCard
              key={p.id}
              href={`/product/${p.slug}`}
              title={p.title}
              tagline={p.tagline}
              price={p.price}
              compareAtPrice={p.compareAtPrice}
              variants={getVariants(p)}
              showEnlargeIcon
            />
          ))}
        </div>
      )}
    </section>
  )
}