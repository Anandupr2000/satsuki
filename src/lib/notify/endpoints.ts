import type { PayloadHandler } from 'payload'
import { list, markAllRead, NotifyError, setRead } from './core'
import { payloadNotify } from './payloadStore'

const H = { 'Cache-Control': 'no-store' }
// The staff member is always `req.user`, checked on the server. A user id, role or notification scope sent by the browser is ignored.
const wrap = (fn: (req: any) => Promise<unknown>): PayloadHandler => async (req) => {
  try { return Response.json({ ok: true, ...(await fn(req) as object) }, { headers: H }) }
  catch (e) {
    if (e instanceof NotifyError) return Response.json({ ok: false, code: e.code }, { status: e.status, headers: H })
    console.error('Notification request failed')
    return Response.json({ ok: false, code: 'FAILED' }, { status: 500, headers: H })
  }
}
export const listHandler = wrap((req) => {
  const q = new URL(req.url ?? 'http://localhost').searchParams
  return list(payloadNotify(req.payload), req.user, { page: Number(q.get('page')) || 1, limit: Number(q.get('limit')) || 20, type: q.get('type') || undefined, unread: q.get('unread') === '1' })
})
export const markAllHandler = wrap(async (req) => {
  const body: any = await (req.json?.() ?? Promise.resolve({})).catch(() => ({}))
  return markAllRead(payloadNotify(req.payload), req.user, typeof body?.type === 'string' ? body.type : undefined)
})
export const readHandler = (read: boolean) => wrap((req) => setRead(payloadNotify(req.payload), req.user, req.routeParams?.id, read))
