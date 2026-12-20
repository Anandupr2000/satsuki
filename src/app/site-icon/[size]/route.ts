import { ICON_SIZES, iconResponse, siteIconPng } from '@/lib/siteIcon'

// /site-icon/32 (or /site-icon/32.png): the icon chosen in Site settings, resized. 404 when none is set.
export async function GET(request: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size.replace(/\.png$/i, ''))
  if (!ICON_SIZES.includes(n as (typeof ICON_SIZES)[number])) return new Response('Not found', { status: 404 })
  return iconResponse(await siteIconPng(n, new URL(request.url).origin))
}
