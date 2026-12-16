'use client'
import Link from 'next/link'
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
}

export function ProductCard({ href, title, tagline, price, compareAtPrice, variants,showEnlargeIcon }: Props) {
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
    <article className="card">
      <div className="card-img">
        <Link href={target} tabIndex={-1} aria-hidden="true">
          {pic?.card && <img src={pic.card} alt={pic.alt || title} />}
        </Link>
        {
        !!showEnlargeIcon && pic?.full && (
          <button type="button" className="enlarge" aria-label={text.enlargeImage} onClick={() => setZoom(true)}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>

      <div className="card-colours">
        <Swatches variants={variants} selectedId={selectedId} onSelect={setSelectedId} onPreload={preload} />
        {multi && current?.name && <span className="muted">{current.name}</span>}
      </div>

      <h3><Link href={target}>{title}</Link></h3>
      {tagline && <p>{tagline}</p>}
      <div className="card-meta-row">
        <span className="price">
          {soldOut ? text.soldOut : inr(price)}
          {!soldOut && compareAtPrice ? <s>{inr(compareAtPrice)}</s> : null}
        </span>
        <Link className="card-view-link" href={target} aria-label={`View ${title}`}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      </div>

      {zoom && current && <Lightbox pics={current.pics} onClose={() => setZoom(false)} />}
    </article>
  )
}