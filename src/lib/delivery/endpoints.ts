import type { PayloadHandler } from 'payload'
import { can } from '../rbac/engine'
import { staffIdentity } from '../rbac/identity'
import { OutboxError, resendRow } from './core'
import { payloadOutbox } from './payloadStore'
import { captureError } from '../obs/capture'

const H = { 'Cache-Control': 'no-store' }
/** POST /api/email-outbox/:id/resend  { confirmDuplicateRisk?: boolean }
 *  Server-side RBAC (`email.transport.manage`, Super Admin only). The row id comes from the URL and is validated; the actor is req.user. */
export const resendHandler: PayloadHandler = async (req) => {
  try {
    const who = staffIdentity(req.user)
    if (!who) return Response.json({ ok: false, code: 'STAFF_ONLY' }, { status: 401, headers: H })
    if (!can(req.user, 'email.transport.manage')) return Response.json({ ok: false, code: 'FORBIDDEN' }, { status: 403, headers: H })
    const id = String(req.routeParams?.id ?? '')
    if (!/^[0-9]{1,15}$/.test(id)) return Response.json({ ok: false, code: 'INVALID_ID' }, { status: 400, headers: H })
    const body: any = await (req.json?.() ?? Promise.resolve({})).catch(() => ({}))
    const by = String((req.user as any)?.email || who.id)
    const r = await resendRow(payloadOutbox(req.payload), id, { by, confirmDuplicateRisk: body?.confirmDuplicateRisk === true })
    return Response.json({ ok: true, ...r }, { headers: H })
  } catch (e) {
    if (e instanceof OutboxError) return Response.json({ ok: false, code: e.code }, { status: e.status, headers: H })
    console.error('Email resend failed')
    captureError({ category: 'email', severity: 'error', module: 'email-outbox', operation: 'resend', error: e })
    return Response.json({ ok: false, code: 'FAILED' }, { status: 500, headers: H })
  }
}
