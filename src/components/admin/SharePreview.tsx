'use client'

import { useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { useMedia } from './useMedia'

/** Which screen the preview sits on. */
export type ShareKind = 'site' | 'home' | 'product' | 'collection'

type Card = { page: string; path?: string; title: string; description: string; image?: unknown }

const SEO_KEYS = ['metaTitle', 'metaDescription', 'metaImage', 'ogTitle', 'ogDescription', 'ogImage']
const text = (...values: unknown[]) => String(values.find((v) => typeof v === 'string' && v.trim()) || '').trim()
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v)

/** A page's own SEO group over its fallbacks. Same order as lib/seo.ts. */
const card = (page: string, path: string | undefined, seo: any, own: { title: string; description: string; image?: unknown }, siteImage: unknown): Card => ({
  page,
  path,
  title: text(seo?.ogTitle, seo?.metaTitle, own.title),
  description: text(seo?.ogDescription, seo?.metaDescription, own.description),
  image: seo?.ogImage || seo?.metaImage || own.image || siteImage,
})

const useGlobal = (slug: string, wanted: boolean) => {
  const [doc, setDoc] = useState<any>(null)
  useEffect(() => {
    if (!wanted) return
    fetch(`/api/globals/${slug}?depth=1&draft=true`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then(setDoc)
      .catch(() => {})
  }, [slug, wanted])
  return doc
}

/** Takes the user to the "SEO and sharing" fields, opening their tab first when they are on one (Home page). */
const editSeo = () => {
  const go = () => {
    const section = document.getElementById('field-seo')
    if (!section) return false
    section.style.scrollMarginTop = '80px' // clear of the sticky Save bar, so the section heading shows
    section.scrollIntoView({ behavior: 'smooth', block: 'start' })
    section.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true })
    return true
  }
  if (go()) return
  Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs-field__tab-button')).find((b) => b.textContent?.trim() === 'SEO')?.click()
  let tries = 20
  const timer = setInterval(() => { if (go() || !--tries) clearInterval(timer) }, 100)
}

const ShareCard = ({ c, host, onEdit }: { c: Card; host: string; onEdit?: () => void }) => {
  const image = useMedia(c.image)?.url
  return (
    <figure style={{ margin: 0 }}>
      <figcaption style={{ marginBottom: 4 }}>{c.page}</figcaption>
      <div
        {...(onEdit ? { role: 'button', tabIndex: 0, title: 'Edit SEO and sharing', onClick: onEdit, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit() } } } : {})}
        style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 8, overflow: 'hidden', background: 'var(--theme-elevation-50)', cursor: onEdit ? 'pointer' : undefined }}
      >
        {image
          ? <img src={image} alt="" style={{ display: 'block', width: '100%', aspectRatio: '1200 / 630', objectFit: 'cover' }} />
          : <div style={{ display: 'grid', placeItems: 'center', aspectRatio: '1200 / 630', opacity: 0.6 }}>No sharing image</div>}
        <div style={{ padding: '8px 12px' }}>
          <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</div>
          <div style={{ fontSize: 12, opacity: 0.8, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.description}</div>
          <div style={{ fontSize: 11, opacity: 0.6, marginTop: 4 }}>{host}{c.path}</div>
        </div>
      </div>
    </figure>
  )
}

/** The card shown when a link is shared (WhatsApp, Facebook, X). Follows unsaved edits on the current screen. */
export function SharePreview({ kind = 'site' }: { kind?: ShareKind }) {
  // Only the fields the cards use, as one string so typing elsewhere does not redraw them.
  const form = JSON.parse(useFormFields(([f]) => {
    const get = (path: string) => f[path]?.value
    const seo = (prefix: string) => Object.fromEntries(SEO_KEYS.map((k) => [k, get(`${prefix}.${k}`)]))
    return JSON.stringify({
      brand: get('brandName'), siteTitle: get('seo.title'), siteDescription: get('seo.description'), siteImage: get('seo.ogImage'), shopTitle: get('text.shopTitle'),
      shop: seo('seo.shop'), collections: seo('seo.collections'), seo: seo('seo'),
      title: get('title'), slug: get('slug'), intro: get('intro'), image: get('image'), images: get('images'), hero: get('hero.image'),
    })
  }))
  const savedSite = useGlobal('site-settings', kind !== 'site')
  const savedHome = useGlobal('home-page', kind === 'site')
  const [host, setHost] = useState('')
  useEffect(() => setHost(window.location.host), [])

  // Site-wide values come from this form on Site settings, and from the saved settings everywhere else.
  const onSite = kind === 'site'
  const brand = text(onSite ? form.brand : savedSite?.brandName, 'SATSUKI')
  const site = { title: text(onSite ? form.siteTitle : savedSite?.seo?.title, brand), description: text(onSite ? form.siteDescription : savedSite?.seo?.description) }
  const siteImage = onSite ? form.siteImage : savedSite?.seo?.ogImage
  const named = (name: unknown) => `${text(name, 'Untitled')} — ${brand}`

  let cards: Card[]
  let note = onSite ? 'How the link looks when shared. Each app crops and trims a little differently.' : 'How the link looks when shared. Click the card to edit it.'
  if (kind === 'home') {
    cards = [card('Home page', '', form.seo, { ...site, image: form.hero }, siteImage)]
  } else if (kind === 'product') {
    cards = [card('Product page', form.slug ? `/product/${form.slug}` : '', form.seo, { title: named(form.title), description: site.description, image: first(form.images) }, siteImage)]
  } else if (kind === 'collection') {
    cards = [card('Collection page', form.slug ? `/collections/${form.slug}` : '', form.seo, { title: named(form.title), description: text(form.intro), image: form.image }, siteImage)]
  } else {
    const h = savedHome?.seo
    cards = [
      card('Home page', '', h, { ...site, image: savedHome?.hero?.image }, siteImage),
      card('Shop page', '/shop', form.shop, { title: named(text(form.shopTitle, 'Collection One')), description: site.description }, siteImage),
      card('Collections list', '/collections', form.collections, { title: `Collections — ${brand}`, description: site.description }, siteImage),
    ]
    note += ' Home page wording is edited under Home page.'
  }

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      <strong>Sharing preview</strong>
      <p style={{ opacity: 0.7, margin: '0.25rem 0 0.75rem' }}>{note}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '1rem', maxWidth: cards.length === 1 ? 360 : undefined }}>
        {cards.map((c) => <ShareCard key={c.page} c={c} host={host} onEdit={onSite ? undefined : editSeo} />)}
      </div>
    </div>
  )
}
