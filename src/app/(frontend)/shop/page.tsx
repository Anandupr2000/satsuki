import { StoreLink } from '@/components/StoreLink'
import { CollectionTiles } from '@/components/CollectionTiles'
import { listCollections } from '@/lib/collections'
import { ProductCard } from '@/components/ProductCard'
import { getPayloadClient } from '@/lib/payload'
import { isPreview, visible } from '@/lib/preview'
import { snap } from '@/lib/emergency/snapshot'
import { cachedRead, CATALOGUE_SECONDS } from '@/lib/cache'
import { getSite } from '@/lib/site'
import { seoMetadata } from '@/lib/seo'
import { getVariants } from '@/lib/variants'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const site = await getSite()
  return seoMetadata({ seo: site.shopSeo, title: `${site.text.shopTitle} — ${site.brandName}`, description: site.seo.description, site, path: '/shop' })
}

export default async function Shop() {
  const [site, payload] = await Promise.all([getSite(), getPayloadClient()])
  const draft = await isPreview()
  const [{ docs }, collections] = await Promise.all([
    snap('shop:products', () => cachedRead('shop:products', () => payload.find({
      collection: 'products',
      draft,
      where: visible(draft),
      limit: 100,
      depth: 1,
      sort: 'createdAt',
    }), CATALOGUE_SECONDS)),
    listCollections(payload),
  ])
  return (
    <section className="section">
      {collections.length > 0 && (
        <>
          <div className="section-head"><h2 className="section-title">Collections</h2><StoreLink href="/collections" className="view-all">All collections <span className="view-all__arrow">→</span></StoreLink></div>
          <CollectionTiles items={collections} />
          <h1 className="page-title page-title--spaced">All pieces</h1>
        </>
      )}
      {collections.length === 0 && <h1 className="page-title">{site.text.shopTitle}</h1>}
      {docs.length === 0 ? (
        <p className="catalog-empty">{site.text.shopEmpty}</p>
      ) : (
        <div className="product-grid">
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