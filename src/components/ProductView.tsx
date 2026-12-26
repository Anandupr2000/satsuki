'use client'
import { useState } from 'react'
import { inr } from '@/lib/format'

import { AddToCart } from './AddToCart'
import { NotifyMe } from './NotifyMe'
import { cartKey } from './CartProvider'
import { Lightbox } from './LightBox'
import { ProductGallery } from './ProductGallery'
import { Swatches } from './Swatches'
import { useSite } from './SiteProvider'
import { defaultVariantIndex, type VariantView } from '@/lib/variants'

type Props = {
  product: { id: number; slug: string; title: string; tagline?: string | null; price: number; compareAtPrice?: number | null }
  variants: VariantView[]
  /** Variant id from ?v= in the URL, if any. */
  initialId?: string
  /** Description and details, rendered on the server. */
  children?: React.ReactNode
}

export function ProductView({ product, variants, initialId, children }: Props) {
  const { text } = useSite()
  const start = variants.find((v) => v.id === initialId)?.id ?? variants[defaultVariantIndex(variants)]?.id ?? 'base'
  const [selectedId, setSelectedId] = useState(start)
  /** Index of the photo open full screen, or null when closed. */
  const [zoom, setZoom] = useState<number | null>(null)

  const current = variants.find((v) => v.id === selectedId) ?? variants[0]
  const multi = variants.length > 1
  const stock = current?.stock ?? 0
  const status = stock <= 0 ? text.soldOut : stock <= 3 ? text.lowStock.replace('{n}', String(stock)) : text.inStock

  const pick = (id: string) => {
    setSelectedId(id)
    // Keep the address in step so the link can be shared. Plain history call: no re-render, no scroll.
    const url = new URL(window.location.href)
    url.searchParams.set('v', id)
    window.history.replaceState(null, '', url)
  }

  return (
    <section className="section product-view">
      {current && <ProductGallery key={current.id} pics={current.pics} title={product.title} onZoom={setZoom} />}

      <div className="product-view__info">
        <h1 className="product-view__title">{product.title}</h1>
        <p className="product-view__tagline">{product.tagline}</p>
        <p className="product-view__price">
          {inr(product.price)}
          {product.compareAtPrice ? <s className="product-view__compare">{inr(product.compareAtPrice)}</s> : null}
        </p>

        {multi && (
          <div className="product-view__colour">
            <p className="product-view__colour-label">{text.colourLabel}: <strong className="product-view__colour-name">{current?.name}</strong></p>
            <Swatches variants={variants} selectedId={selectedId} onSelect={pick} />
          </div>
        )}

        <p className="product-view__status">{text.productNote ? `${status} · ${text.productNote}` : status}</p>

        {current && (
          <AddToCart
            item={{
              key: cartKey(product.id, current.id),
              id: product.id,
              variantId: current.id,
              variantName: multi ? current.name : '',
              slug: product.slug,
              title: product.title,
              price: product.price,
              image: current.pics[0]?.thumb || '',
              stock: current.stock,
            }}
          />
        )}

        {current && stock <= 0 && <NotifyMe key={current.id} productId={product.id} variantId={current.id} />}

        {children}
      </div>

      {zoom !== null && current && <Lightbox pics={current.pics} start={zoom} onClose={() => setZoom(null)} />}
    </section>
  )
}