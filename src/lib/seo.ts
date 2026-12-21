import type { Metadata } from 'next'
import { imageOf } from './format'
import type { SiteData } from './site'

/** The SEO group editors fill in (see src/fields/seo.ts). Images arrive as media objects (depth 1) or ids. */
export type SeoGroup = { metaTitle?: string | null; metaDescription?: string | null; metaImage?: any; ogTitle?: string | null; ogDescription?: string | null; ogImage?: any } | null | undefined

const clean = (s?: string | null) => (s || '').trim()
const urlOf = (m: any) => imageOf(m, 'full').src
type Img = { url: string; width?: number; height?: number; alt?: string }
const imgOf = (m: any): Img | null => {
  const url = urlOf(m)
  if (!url) return null
  return { url, ...(m.width && m.height ? { width: m.width, height: m.height } : {}), alt: clean(m.alt) || undefined }
}

/**
 * Builds page metadata. Fallback chain (first non-empty wins):
 *   title        meta title -> the page's own title
 *   description  meta description -> the page's own description
 *   og title     og title -> meta title -> the page's own title
 *   og desc      og description -> meta description -> the page's own description
 *   og image     og image -> meta image -> the page's own photo -> the site-wide default sharing image
 */
export function seoMetadata(o: { seo?: SeoGroup; title: string; description?: string; image?: string | Record<string, any> | null; site?: SiteData; path?: string }): Metadata {
  const s = o.seo || {}
  const site = o.site
  const title = clean(s.metaTitle) || o.title
  const description = clean(s.metaDescription) || clean(o.description) || undefined
  const ogTitle = clean(s.ogTitle) || title
  const ogDescription = clean(s.ogDescription) || description
  const metaImage = urlOf(s.metaImage)
  const chosen: Img | null =
    imgOf(s.ogImage) || imgOf(s.metaImage) || (typeof o.image === 'string' ? (o.image ? { url: o.image } : null) : imgOf(o.image)) ||
    (site?.ogImageUrl ? { url: site.ogImageUrl, width: site.ogImageWidth || undefined, height: site.ogImageHeight || undefined, alt: site.ogImageAlt || undefined } : null)
  const image = chosen && { ...chosen, alt: chosen.alt || ogTitle }
  const handle = clean(site?.twitterHandle)
  return {
    title,
    description,
    ...(o.path ? { alternates: { canonical: o.path } } : {}),
    ...(metaImage ? { other: { image: metaImage } } : {}),
    openGraph: {
      title: ogTitle, description: ogDescription, type: 'website', locale: 'en_IN',
      ...(site ? { siteName: site.brandName } : {}),
      ...(o.path ? { url: o.path } : {}),
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary', title: ogTitle, description: ogDescription,
      ...(handle ? { site: '@' + handle.replace(/^@/, '') } : {}),
      ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}),
    },
  }
}

/** Absolute base so relative image and canonical URLs resolve. Falls back to nothing if the site URL is not set or invalid. */
export function siteBase(): URL | undefined {
  try { return process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL) : undefined } catch { return undefined }
}
