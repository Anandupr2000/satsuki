import { captureError } from '@/lib/obs/capture'
import { clientIp, rateLimit } from '@/lib/rbac/loginThrottle'
import { getPayloadClient } from '@/lib/payload'

// OBS-01: browser error reports. Public by necessity, so it is strict: tiny JSON only, a fixed set of short fields,
// per-IP rate limit, redaction like every other event, and the same origin as the site. It can never reveal anything.
const MAX_BYTES = 4000
const ok = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })

export async function POST(req: Request) {
  try {
    const origin = req.headers.get('origin')
    const host = req.headers.get('host')
    if (origin) { try { if (new URL(origin).host !== host) return ok() } catch { return ok() } } // silently ignore other sites
    const len = Number(req.headers.get('content-length') || 0)
    if (len > MAX_BYTES) return ok()
    const text = await req.text()
    if (text.length > MAX_BYTES) return ok()
    let b: any; try { b = JSON.parse(text) } catch { return ok() }
    if (!b || typeof b !== 'object') return ok()
    const payload = await getPayloadClient()
    if (!(await rateLimit(payload, { kind: 'client-error-ip', value: clientIp(req.headers), max: 20, windowMs: 3600_000 }))) return ok()
    const where = typeof b.where === 'string' && /^[a-z-]{1,30}$/.test(b.where) ? b.where : 'storefront'
    captureError({
      category: 'frontend', severity: 'error', module: `browser:${where}`,
      operation: typeof b.path === 'string' ? b.path.split('?')[0].slice(0, 100) : '',
      message: typeof b.message === 'string' ? b.message.slice(0, 300) : 'Browser error',
      context: { route: typeof b.path === 'string' ? b.path.split('?')[0].slice(0, 100) : '' },
    })
  } catch { /* nothing can fail here visibly */ }
  return ok()
}
