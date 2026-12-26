'use client'
import { useEffect, useRef, useState } from 'react'
import { useSite } from './SiteProvider'
import type { Pic } from '@/lib/variants'

/** Full-size photo viewer built on the native <dialog>: Escape closes it and focus stays inside. */
export function Lightbox({ pics, start = 0, onClose }: { pics: Pic[]; start?: number; onClose: () => void }) {
  const { text } = useSite()
  const ref = useRef<HTMLDialogElement>(null)
  const [i, setI] = useState(start)
  const many = pics.length > 1
  const go = (d: number) => setI((n) => (n + d + pics.length) % pics.length)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const pic = pics[i]
  if (!pic) return null

  return (
    <dialog
      ref={ref}
      className="lightbox"
      aria-label={pic.alt}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
      onKeyDown={(e) => {
        if (!many) return
        if (e.key === 'ArrowLeft') go(-1)
        if (e.key === 'ArrowRight') go(1)
      }}
    >
      <img src={pic.full} alt={pic.alt} className="lightbox__image" />
      <button type="button" className="lightbox__btn lightbox__btn--close" aria-label={text.closeImage} onClick={() => ref.current?.close()}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
      {many && (
        <>
          <button type="button" className="lightbox__btn lightbox__btn--prev" aria-label={text.previousImage} onClick={() => go(-1)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" className="lightbox__btn lightbox__btn--next" aria-label={text.nextImage} onClick={() => go(1)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </>
      )}
    </dialog>
  )
}