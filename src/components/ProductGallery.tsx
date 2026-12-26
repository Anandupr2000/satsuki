'use client'
import { useRef, useState } from 'react'
import { useSite } from './SiteProvider'
import type { Pic } from '@/lib/variants'

/**
 * Product photos as a carousel: swipe (native scroll snapping), arrows and thumbnails. Give it a `key` per colour so a new
 * colour starts at its first photo. Only the first photo loads straight away.
 */
export function ProductGallery({ pics, title, onZoom }: { pics: Pic[]; title: string; onZoom: (index: number) => void }) {
  const { text } = useSite()
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const many = pics.length > 1

  const show = (n: number) => {
    const el = track.current
    if (el) el.scrollTo({ left: el.clientWidth * ((n + pics.length) % pics.length) })
  }

  return (
    <div className="product-view__gallery">
      <div className="product-gallery">
        <div
          ref={track}
          className="product-gallery__track"
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / (e.currentTarget.clientWidth || 1)))}
        >
          {pics.map((p, n) => (
            <button key={n} type="button" className="product-view__zoom product-gallery__slide" aria-label={text.enlargeImage} tabIndex={n === index ? 0 : -1} onClick={() => onZoom(n)}>
              <img src={p.full} alt={p.alt || title} className="product-view__image" loading={n ? 'lazy' : 'eager'} fetchPriority={n ? 'auto' : 'high'} />
            </button>
          ))}
        </div>
        {many && (
          <>
            <button type="button" className="product-gallery__arrow product-gallery__arrow--prev" aria-label={text.previousImage} onClick={() => show(index - 1)}>‹</button>
            <button type="button" className="product-gallery__arrow product-gallery__arrow--next" aria-label={text.nextImage} onClick={() => show(index + 1)}>›</button>
          </>
        )}
      </div>
      {many && (
        <div className="product-gallery__thumbs">
          {pics.map((p, n) => (
            <button key={n} type="button" className="product-gallery__thumb" aria-label={`${n + 1} / ${pics.length}`} aria-current={n === index} onClick={() => show(n)}>
              <img src={p.thumb || p.full} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
