import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ProductCard } from '@/components/ProductCard'
import { getCollection, productsOf } from '@/lib/collections'
import { getPayloadClient } from '@/lib/payload'
import { getSite } from '@/lib/site'
import { getVariants } from '@/lib/variants'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const [site, c] = await Promise.all([getSite(), getPayloadClient().then((p) => getCollection(p, slug))])
  return c ? { title: `${c.title} — ${site.brandName}`, description: c.intro || undefined } : { title: site.brandName }
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const payload = await getPayloadClient()
  const c = await getCollection(payload, slug)
  if (!c) notFound()
  const products = await productsOf(payload, c.id)
  return (
    <>
      <section className="section" style={{ paddingBottom: 0 }}>
        <p className="eyebrow"><Link href="/collections">Collections</Link></p>
        <div className="mt-2 grid grid-cols-1 items-center gap-6 min-[800px]:grid-cols-[5fr_6fr]">
          {c.image && <img className="max-h-[22rem] w-full rounded-[.8rem] object-cover" src={c.image.src} alt={c.image.alt || c.title} />}
          <div>
            <h1 className="page-title" style={{ marginBottom: '.75rem' }}>{c.title}</h1>
            {c.intro && <p className="muted" style={{ maxWidth: '38rem' }}>{c.intro}</p>}
          </div>
        </div>
      </section>
      <section className="section">
        {products.length === 0 ? <p className="muted">No pieces in this collection right now.</p> : (
          <div className="grid">
            {products.map((p) => (
              <ProductCard key={p.id} href={`/product/${p.slug}`} title={p.title} tagline={p.tagline} price={p.price} compareAtPrice={p.compareAtPrice} variants={getVariants(p)} showEnlargeIcon />
            ))}
          </div>
        )}
      </section>
    </>
  )
}
