import { PREVIEW_PARAM, visible } from '../../lib/preview'
import { PreviewButtons } from './PreviewButtons'

export type PreviewLink = { label: string; href: string }

/** Stands for "a real product page": the newest product. */
export const ANY_PRODUCT = ':product'

/** The page of the product or collection being edited. */
export type SelfPage = { base: string }

/** Buttons that open the storefront pages a settings tab controls. They show saved drafts, to staff only. */
export async function PagePreview({ payload, data, links = [], note, self }: { payload: any; req?: any; data?: any; links?: PreviewLink[]; note?: string; self?: SelfPage }) {
  let product = ''
  if (links.some((l) => l.href === ANY_PRODUCT)) {
    const res = await payload.find({ collection: 'products', draft: true, where: visible(true), sort: '-createdAt', limit: 1, depth: 0 })
    if (res.docs[0]?.slug) product = `/product/${res.docs[0].slug}`
  }
  const shown = links.map((l) => (l.href === ANY_PRODUCT ? { ...l, href: product } : l)).filter((l) => l.href)
  if (self) {
    if (data?.slug) shown.push({ label: 'page', href: `${self.base}/${encodeURIComponent(data.slug)}` })
    else note = 'Save a draft to preview it (reload after the first save).'
  }
  const previews = shown.map((l) => ({ ...l, href: `${l.href}?${PREVIEW_PARAM}=1` }))

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      {previews.length > 0 && <PreviewButtons links={previews} />}
      <p style={{ opacity: 0.7, margin: '0.5rem 0 0' }}>{note || 'Shows saved drafts to staff. Click Save draft to see your latest changes.'}</p>
    </div>
  )
}
