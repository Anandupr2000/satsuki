import type { MetadataRoute } from 'next'
import { getSite } from '@/lib/site'

export const dynamic = 'force-dynamic'

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const site = await getSite()
  const v = site.faviconVersion ? `?v=${encodeURIComponent(site.faviconVersion)}` : ''
  return {
    name: site.brandName,
    short_name: site.brandName,
    description: site.seo.description,
    start_url: '/',
    display: 'standalone',
    background_color: site.theme.paper,
    theme_color: site.theme.brand,
    ...(site.faviconUrl ? { icons: [192, 512].map((n) => ({ src: `/site-icon/${n}${v}`, sizes: `${n}x${n}`, type: 'image/png' })) } : {}),
  }
}
