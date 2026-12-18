import type { Endpoint, PayloadRequest } from 'payload'
import { siteUrl } from '../orderLinks'
import * as R from './roleConfig'

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** Browsers always send Origin on POST; it must be this site. */
export function sameOrigin(req: PayloadRequest) {
  const origin = req.headers.get('origin')
  if (!origin) return false
  return [siteUrl(), req.url ?? ''].some((u) => { try { return new URL(u).origin === origin } catch { return false } })
}

const post = (path: string, run: (req: PayloadRequest, body: any) => Promise<unknown>): Endpoint => ({
  path, method: 'post',
  handler: async (req) => {
    // Permission first, for a uniform answer; every service function checks again.
    if (!req.user || !sameOrigin(req)) return json({ ok: false, code: 'FORBIDDEN' }, 403)
    let body: any
    try { body = await (req as any).json() } catch { return json({ ok: false, code: 'BAD_REQUEST' }, 400) }
    try { return json({ ok: true, ...(await run(req, body ?? {}) as object) }) } catch (e: any) {
      const known = typeof e?.code === 'string' && typeof e?.status === 'number'
      if (!known) console.error('[rbac] role configuration request failed')
      return json(known ? { ok: false, code: e.code, message: e.message, problems: e.problems } : { ok: false, code: 'FAILED', message: 'Nothing was changed. Please try again.' }, known ? e.status : 500)
    }
  },
})

export const roleConfigEndpoints: Endpoint[] = [
  post('/draft', (req, b) => R.saveDraft(req.payload, req.user, b)),
  post('/discard', (req, b) => R.discardDraft(req.payload, req.user, b)),
  post('/review', (req, b) => R.reviewChange(req.payload, req.user, b)),
  post('/publish', (req, b) => R.publishDraft(req.payload, req.user, b)),
  post('/restore', (req, b) => R.restoreVersion(req.payload, req.user, b)),
  post('/reset', (req, b) => R.resetToDefault(req.payload, req.user, b)),
]
