import { StoreLink } from '@/components/StoreLink'
import { notFound } from 'next/navigation'
import { ProductCard } from '@/components/ProductCard'
import { getCollection, productsOf } from '@/lib/collections'
import { getPayloadClient } from '@/lib/payload'
import { seoMetadata } from '@/lib/seo'
import { getSite } from '@/lib/site'
import { getVariants } from '@/lib/variants'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [site, c] = await Promise.all([getSite(), getPayloadClient().then((p) => getCollection(p, slug))])
  return c ? seoMetadata({ seo: c.seo, title: `${c.title} — ${site.brandName}`, description: c.intro, image: c.image?.src, site, path: `/collections/${c.slug}` }) : { title: site.brandName }
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const payload = await getPayloadClient()
  const c = await getCollection(payload, slug)
  if (!c) notFound()
  const products = await productsOf(payload, c.id)
  return (
    <>
      <section className="section collection-hero">
        <p className="eyebrow"><StoreLink href="/collections">Collections</StoreLink></p>
        <div className="collection-hero__body">
          {c.image && <img className="collection-hero__image" src={c.image.src} alt={c.image.alt || c.title} />}
          <div>
            <h1 className="page-title collection-hero__title">{c.title}</h1>
            {c.intro && <p className="collection-hero__intro">{c.intro}</p>}
          </div>
        </div>
      </section>
      <section className="section">
        {products.length === 0 ? <p className="catalog-empty">No pieces in this collection right now.</p> : (
          <div className="product-grid">
            {products.map((p) => (
              <ProductCard key={p.id} href={`/product/${p.slug}`} title={p.title} tagline={p.tagline} price={p.price} compareAtPrice={p.compareAtPrice} variants={getVariants(p)} showEnlargeIcon />
            ))}
          </div>
        )}
      </section>
    </>
  )
}
