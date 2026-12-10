// Guard for privileged payment endpoints: administrator session, same-origin request, simple rate limit.
import { headers } from 'next/headers'
import type { Payload } from 'payload'
import { isAdminUser } from '../access'
import { siteUrl } from '../orderLinks'

const hits = new Map<string, number[]>()
const LIMIT = 20
const WINDOW_MS = 60_000

export async function requireAdmin(payload: Payload, req: Request, opts: { mutating: boolean }): Promise<{ ok: true; user: any } | { ok: false; status: number; message: string }> {
  const { user } = await payload.auth({ headers: await headers() })
  if (!isAdminUser(user)) return { ok: false, status: 403, message: 'Not allowed.' }
  if (opts.mutating) {
    // CSRF: browsers always send Origin on POST; it must be this site.
    const origin = req.headers.get('origin')
    const allowed = new Set([new URL(siteUrl()).origin, new URL(req.url).origin])
    if (!origin || !allowed.has(origin)) return { ok: false, status: 403, message: 'Request origin not allowed.' }
    const key = `${(user as any).id}`
    const now = Date.now()
    const recent = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS)
    if (recent.length >= LIMIT) return { ok: false, status: 429, message: 'Too many requests. Wait a minute.' }
    hits.set(key, [...recent, now])
  }
  return { ok: true, user }
}
