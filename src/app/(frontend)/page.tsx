import { getPayloadClient } from '@/lib/payload'
import { getHome, getSite } from '@/lib/site'
import { imageOf } from '@/lib/format'
import { SmartLink } from '@/components/SmartLink'
import { SubscribeForm } from '@/components/SubscribeForm'
import { getVariants } from '@/lib/variants'
import { ProductCard } from '@/components/ProductCard'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const [home, site] = await Promise.all([getHome(), getSite()])
  const payload = await getPayloadClient()

  let docs: any[]
  if (home.featuredIds.length) {
    const res = await payload.find({
      collection: 'products',
      where: { and: [{ id: { in: home.featuredIds } }, { status: { equals: 'published' } }] },
      depth: 1,
      limit: 50,
    })
    docs = home.featuredIds.map((id) => res.docs.find((d: any) => d.id === id)).filter(Boolean)
  } else {
    const res = await payload.find({
      collection: 'products',
      where: { status: { equals: 'published' } },
      limit: home.products.limit,
      depth: 1,
      sort: 'createdAt',
    })
    docs = res.docs
  }

  // Hero photo: the one chosen in the CMS, else the Soft Peach piece, else the first product.
  const fallback = docs.find((p) => /peach/i.test(p.colour || p.title)) ?? docs[0]
  const fallbackPic = fallback ? getVariants(fallback)[0]?.pics[0] : undefined
  const hero = home.heroImage ? imageOf(home.heroImage, 'full') : { src: fallbackPic?.full || '', alt: fallbackPic?.alt || '' }

  return (
    <>
      <section className="hero">
        {hero.src && <img className="hero-img" src={hero.src} alt={hero.alt || home.hero.heading} />}
        <div className="hero-fade" />
        <div className="hero-copy">
          {home.hero.eyebrow && <p className="eyebrow">{home.hero.eyebrow}</p>}
          <h1>{home.hero.heading}</h1>
          <p className="hero-sub">{home.hero.subheading}</p>
          {home.hero.buttonLabel && (
            <SmartLink href={home.hero.buttonUrl} className="btn">{home.hero.buttonLabel}</SmartLink>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>{home.products.title}</h2>
          {home.products.showCount && (
            <span className="eyebrow">{String(docs.length).padStart(2, '0')} {home.products.countLabel}</span>
          )}
        </div>
        <div className="grid">
          {docs.slice(0, home.products.limit).map((p) => (
            <ProductCard
              key={p.id}
              href={`/product/${p.slug}`}
              title={p.colour || p.title}
              tagline={p.tagline}
              price={p.price}
              compareAtPrice={p.compareAtPrice}
              variants={getVariants(p)}
            />
          ))}
        </div>
      </section>

      {home.notify.show && (
        <section className="notify" id="notify">
          <h2>{home.notify.heading}</h2>
          <p>{home.notify.body}</p>
          <SubscribeForm placeholder={home.notify.placeholder} buttonLabel={home.notify.buttonLabel} />
        </section>
      )}
    </>
  )
}