import { getPayloadClient } from '@/lib/payload'
import { isPreview, visible } from '@/lib/preview'
import { snap } from '@/lib/emergency/snapshot'
import { cachedRead, CATALOGUE_SECONDS } from '@/lib/cache'
import { getHome, getSite } from '@/lib/site'
import { imageOf } from '@/lib/format'
import { seoMetadata } from '@/lib/seo'
import { getImageProps } from 'next/image'
import { JsonLd } from '@/components/JsonLd'
import { siteBase } from '@/lib/seo'
import { SmartLink } from '@/components/SmartLink'
import { SubscribeForm } from '@/components/SubscribeForm'
import { getVariants } from '@/lib/variants'
import { featuredCollections, listCollections } from '@/lib/collections'
import { ProductCard } from '@/components/ProductCard'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const [home, site] = await Promise.all([getHome(), getSite()])
  return seoMetadata({ seo: home.seo, title: site.seo.title, description: site.seo.description, image: home.heroImage, site, path: '/' })
}

export default async function Home() {
  const [home, site] = await Promise.all([getHome(), getSite()])
  const payload = await getPayloadClient()
  const draft = await isPreview()

  let docs: any[]
  if (home.featuredIds.length) {
    const res = await snap('home:featured-products', () => cachedRead('home:featured-products:' + home.featuredIds.join(','), () => payload.find({
      collection: 'products',
      draft,
      where: { and: [{ id: { in: home.featuredIds } }, visible(draft)] },
      depth: 1,
      limit: 50,
    }), CATALOGUE_SECONDS))
    docs = home.featuredIds.map((id) => res.docs.find((d: any) => d.id === id)).filter(Boolean)
  } else {
    const res = await snap('home:latest-products', () => cachedRead('home:latest-products:' + home.products.limit, () => payload.find({
      collection: 'products',
      draft,
      where: visible(draft),
      limit: home.products.limit,
      depth: 1,
      sort: 'createdAt',
    }), CATALOGUE_SECONDS))
    docs = res.docs
  }

  // Collections staff chose for the home page (each with a link beside its name); none chosen = the classic single products section.
  const [featured, allCollections] = await Promise.all([featuredCollections(payload), listCollections(payload)])

  // Hero photo: the one chosen in the CMS, else the Soft Peach piece, else the first product.
  const fallback = docs.find((p) => /peach/i.test(p.colour || p.title)) ?? docs[0]
  const fallbackPic = fallback ? getVariants(fallback)[0]?.pics[0] : undefined
  const hero = home.heroImage ? imageOf(home.heroImage, 'full') : { src: fallbackPic?.full || '', alt: fallbackPic?.alt || '' }

  // The CMS hero goes through Next's image optimizer (WebP, right-sized for the screen) and is loaded first; it is the page's largest element.
  const heroImg = home.heroImage?.width && home.heroImage?.height && hero.src
    ? getImageProps({ src: hero.src, alt: hero.alt || home.hero.heading, width: home.heroImage.width, height: home.heroImage.height, sizes: '(max-width: 800px) 50vw, 100vw', priority: true }).props
    : null

  return (
    <div className="home">
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Organization', name: site.brandName, url: siteBase()?.origin, logo: site.logoUrl.startsWith('/') ? (siteBase() ? siteBase()!.origin + site.logoUrl : undefined) : site.logoUrl, sameAs: site.footer.links.map((l) => l.url).filter((u) => /^https?:\/\//.test(u)) },
          { '@type': 'WebSite', name: site.brandName, url: siteBase()?.origin, description: site.seo.description },
        ],
      }} />
      <section className="home-hero">
        {heroImg ? <img className="home-hero__image" {...heroImg} /> : hero.src && <img className="home-hero__image" src={hero.src} alt={hero.alt || home.hero.heading} fetchPriority="high" />}
        <div className="home-hero__fade" />
        <div className="home-hero__content">
          {home.hero.eyebrow && <p className="eyebrow home-hero__eyebrow">{home.hero.eyebrow}</p>}
          <h1 className="home-hero__title">{home.hero.heading}</h1>
          <p className="home-hero__text">{home.hero.subheading}</p>
          {home.hero.buttonLabel && (
            <SmartLink href={home.hero.buttonUrl} className="btn home-hero__button">{home.hero.buttonLabel}</SmartLink>
          )}
        </div>
      </section>

      {featured.length > 0 ? (
        <>
          {featured.map(({ collection: c, products }) => (
            <section className="home-section" key={c.id}>
              <div className="home-section__head">
                <h2 className="home-section__title">{c.title}</h2>
                <SmartLink href={`/collections/${c.slug}`} className="home-section__view">View collection <span className="view-all__arrow">→</span></SmartLink>
              </div>
              <div className="home-grid">
                {products.map((p) => (
                  <ProductCard key={p.id} href={`/product/${p.slug}`} title={p.colour || p.title} tagline={p.tagline} price={p.price} compareAtPrice={p.compareAtPrice} variants={getVariants(p)} home />
                ))}
              </div>
            </section>
          ))}
          {allCollections.length > 1 && (
            <section className="home-section home-section--flush">
              <div className="home-section__head"><h2 className="home-section__title">All collections</h2><SmartLink href="/collections" className="home-section__view">Browse all <span className="view-all__arrow">→</span></SmartLink></div>
            </section>
          )}
        </>
      ) : (
      <section className="home-section">
        <div className="home-section__head">
          <h2 className="home-section__title">{home.products.title}</h2>
          {home.products.showCount && (
            <span className="eyebrow home-section__count">{String(docs.length).padStart(2, '0')} {home.products.countLabel}</span>
          )}
        </div>
        <div className="home-grid">
          {docs.slice(0, home.products.limit).map((p) => (
            <ProductCard
              key={p.id}
              href={`/product/${p.slug}`}
              title={p.colour || p.title}
              tagline={p.tagline}
              price={p.price}
              compareAtPrice={p.compareAtPrice}
              variants={getVariants(p)}
              home
            />
          ))}
        </div>
      </section>
      )}

      {home.notify.show && (
        <section id="notify" className="home-notify">
          <img src="/floral-notify.png" alt="" aria-hidden="true" loading="lazy" className="home-notify__floral" />
          <h2 className="home-notify__title">{home.notify.heading}</h2>
          <p className="home-notify__text hidden sm:block">{home.notify.body}</p>
          <SubscribeForm placeholder={home.notify.placeholder} buttonLabel={home.notify.buttonLabel} />
          <p className="home-notify__text block sm:hidden">{home.notify.body}</p>
        </section>
      )}
    </div>
  )
}