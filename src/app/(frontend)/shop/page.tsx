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

  return (
    <section className="section">
      <h1 className="page-title">{site.text.shopTitle}</h1>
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