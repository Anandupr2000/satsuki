import { notFound } from 'next/navigation'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { getPayloadClient } from '@/lib/payload'
import { isPreview, visible } from '@/lib/preview'
import { snap } from '@/lib/emergency/snapshot'
import { getSite } from '@/lib/site'
import { imageOf } from '@/lib/format'
import { seoMetadata } from '@/lib/seo'
import { getVariants } from '@/lib/variants'
import { cachedRead, CATALOGUE_SECONDS } from '@/lib/cache'
import { JsonLd } from '@/components/JsonLd'
import { siteBase } from '@/lib/seo'
import { ProductView } from '@/components/ProductView'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ v?: string }> }

async function getProduct(slug: string) {
  const draft = await isPreview()
  const docs = await snap(`product:${slug.slice(0, 100)}`, () => cachedRead(`product:${slug.slice(0, 100)}`, async () => {
    const payload = await getPayloadClient()
    const res = await payload.find({
      collection: 'products',
      draft,
      where: { and: [{ slug: { equals: slug } }, visible(draft)] },
      limit: 1,
      depth: 1,
    })
    return res.docs.length ? res.docs : null // a missing product is never remembered
  }, CATALOGUE_SECONDS))
  return docs?.[0]
}

export async function generateMetadata({ params }: Props) {
  const [p, site] = await Promise.all([getProduct((await params).slug), getSite()])
  if (!p) return { title: site.brandName }
  return seoMetadata({ seo: p.seo, title: `${p.title} — ${site.brandName}`, description: site.seo.description, image: (p.images as any[])?.[0], site, path: `/product/${p.slug}` })
}

export default async function ProductPage({ params, searchParams }: Props) {
  const [p, site, { v }] = await Promise.all([getProduct((await params).slug), getSite(), searchParams])
  if (!p) notFound()

  const variants = getVariants(p)

  const origin = siteBase()?.origin
  const photo = imageOf((p.images as any[])?.[0], 'full').src
  const inStock = variants.some((x) => x.stock > 0)
  const jsonLd = (
    <JsonLd data={{
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: p.title,
      ...(p.tagline ? { description: p.tagline } : {}),
      ...(photo ? { image: photo.startsWith('/') && origin ? origin + photo : photo } : {}),
      brand: { '@type': 'Brand', name: site.brandName },
      offers: { '@type': 'Offer', priceCurrency: 'INR', price: p.price, availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', ...(origin ? { url: `${origin}/product/${p.slug}` } : {}) },
    }} />
  )

  return (
    <>
    {jsonLd}
    <ProductView
      product={{ id: p.id, slug: p.slug!, title: p.title, tagline: p.tagline, price: p.price, compareAtPrice: p.compareAtPrice }}
      variants={variants}
      initialId={v}
    >
      {p.description && (
        <div className="product-description">
          <RichText data={p.description as any} />
        </div>
      )}
      {p.details && p.details.length > 0 && (
        <dl className="product-details">
          {p.details.map((d) => (
            <div key={d.id || d.label} className="product-details__row">
              <dt className="product-details__label">{d.label}</dt>
              <dd className="product-details__value">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </ProductView>
    </>
  )
}