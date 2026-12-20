import sharp from 'sharp'
import { getSite } from './site'

/** Sizes the site offers: browser tabs (16, 32, 48, 96), Android/PWA (192, 512) and the iPhone home-screen icon (180). */
export const ICON_SIZES = [16, 32, 48, 96, 180, 192, 512] as const
const cache = new Map<string, Buffer>()

/** The site icon from the CMS as a square PNG of the requested size, or null when none is set. One upload makes every size. */
export async function siteIconPng(size: number, requestOrigin?: string): Promise<Buffer | null> {
  const site = await getSite()
  if (!site.faviconUrl) return null
  const key = `${site.faviconVersion}:${size}`
  const hit = cache.get(key)
  if (hit) return hit
  const bases = [`http://127.0.0.1:${process.env.PORT || 3000}`, requestOrigin].filter(Boolean) as string[]
  let source: Buffer | null = null
  for (const base of bases) {
    try {
      const res = await fetch(new URL(site.faviconUrl, base), { signal: AbortSignal.timeout(8000) })
      if (res.ok) { source = Buffer.from(await res.arrayBuffer()); break }
    } catch { /* try the next address */ }
  }
  if (!source) return null
  const png = await sharp(source).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  if (cache.size > 40) cache.clear()
  cache.set(key, png)
  return png
}

export const iconResponse = (png: Buffer | null, type = 'image/png') =>
  png
    ? new Response(new Uint8Array(png), { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' } })
    : new Response('No site icon has been set.', { status: 404, headers: { 'Cache-Control': 'no-store' } })
