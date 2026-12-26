'use client'
import { StoreLink } from '@/components/StoreLink'
import { useState } from 'react'
import { inr } from '@/lib/format'

import { Lightbox } from './LightBox'
import { Swatches } from './Swatches'
import { useSite } from './SiteProvider'
import { defaultVariantIndex, totalStock, VariantView } from '@/lib/variants'

type Props = {
  href: string
  title: string
  tagline?: string | null
  price: number
  compareAtPrice?: number | null
  variants: VariantView[],
  showEnlargeIcon?:boolean
  /** True on the home page, where cards are a little tighter and square-ish. */
  home?: boolean
}

export function ProductCard({ href, title, tagline, price, compareAtPrice, variants,showEnlargeIcon, home }: Props) {
  const { text } = useSite()
  const [selectedId, setSelectedId] = useState(variants[defaultVariantIndex(variants)]?.id ?? 'base')
  const [zoom, setZoom] = useState(false)

  const current = variants.find((v) => v.id === selectedId) ?? variants[0]
  const pic = current?.pics[0]
  const multi = variants.length > 1
  // Link to the product page with this colour already chosen.
  const target = multi && current ? `${href}?v=${encodeURIComponent(current.id)}` : href
  const soldOut = multi ? current.stock <= 0 : totalStock(variants) <= 0

  const preload = (id: string) => {
    const src = variants.find((v) => v.id === id)?.pics[0]?.card
    if (src) new Image().src = src
  }

  return (
    <article className={`product-card group/card ${home ? 'product-card--home' : 'product-card--grid'}`}>
      <div className="product-card__media group/img">
        <StoreLink href={target} tabIndex={-1} aria-hidden="true" className="product-card__link">
          {pic?.card && <img src={pic.card} {...(pic.thumb && pic.thumb !== pic.card ? { srcSet: `${pic.thumb} 400w, ${pic.card} 800w`, sizes: '(min-width: 1024px) 25vw, 50vw' } : {})} alt={pic.alt || title} className="product-card__img" />}
        </StoreLink>
        {soldOut && <span className="product-card__badge">{text.soldOut}</span>}
        {
        !!showEnlargeIcon && pic?.full && (
          <button type="button" className="product-card__enlarge" aria-label={text.enlargeImage} onClick={() => setZoom(true)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>

      <div className="product-card__meta">
        <Swatches home={home} variants={variants} selectedId={selectedId} onSelect={setSelectedId} onPreload={preload} />
        {multi && current?.name && <span className="product-card__variant">{current.name}</span>}
      </div>

      <h3 className="product-card__title"><StoreLink href={target} className="product-card__title-link">{title}</StoreLink></h3>
      {tagline && <p className="product-card__tagline">{tagline}</p>}
      <div className="product-card__foot">
        <span className="product-card__price">
          {inr(price)}
          {compareAtPrice ? <s className="product-card__compare">{inr(compareAtPrice)}</s> : null}
        </span>
        <StoreLink className="product-card__go" href={target} aria-label={`View ${title}`}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </StoreLink>
      </div>

      {zoom && current && <Lightbox pics={current.pics} onClose={() => setZoom(false)} />}
    </article>
  )
}