import type { Endpoint } from 'payload'

/**
 * REST endpoints on /api/customers/*.
 *
 * T35: Payload's own login, forgot-password, reset-password, unlock and refresh-token endpoints are closed for shoppers.
 * The storefront never uses them (it uses server actions), and left open they would skip the checks the actions make
 * (accounts still waiting for a password, the mailbox-proof rules after a reset, the rate limits). Custom endpoints are
 * matched before Payload's built-in ones, so these refusals take their place. `payload.login()` and friends still work
 * for server code.
 *
 * T33: POST /api/customers/:id/resend-setup, for authorized staff (checked again inside resendSetupLink).
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const closed = () => json({ message: 'Not available.' }, 404)

export const RESEND_HTTP: Record<string, number> = {
  sent: 200, forbidden: 403, not_found: 404, ineligible: 409, busy: 409, cooldown: 429, email_failed: 502, audit_unavailable: 503,
}
export const RESEND_MESSAGE: Record<string, string> = {
  sent: 'The setup link was sent.',
  forbidden: 'You do not have permission to do that.',
  not_found: 'That customer was not found.',
  ineligible: 'This account cannot be sent a setup link.',
  busy: 'A request for this customer is already running.',
  cooldown: 'A setup link was sent recently. Try again later.',
  email_failed: 'The email could not be sent. The earlier link, if any, still works.',
  audit_unavailable: 'The action was stopped because it could not be recorded.',
}

export const customerEndpoints: Endpoint[] = [
  ...(['login', 'forgot-password', 'reset-password', 'unlock', 'refresh-token'] as const).map(
    (path): Endpoint => ({ path: `/${path}`, method: 'post', handler: async () => closed() }),
  ),
  {
    path: '/:id/resend-setup',
    method: 'post',
    handler: async (req) => {
      // Loaded on demand: the email code reaches the Payload client, which imports this config.
      const { resendSetupLink } = await import('./setupResend')
      const id = (req as any).routeParams?.id
      const out = await resendSetupLink(req.payload, req.user, id)
      return json({ ok: out.status === 'sent', status: out.status, message: RESEND_MESSAGE[out.status], retryAt: out.retryAt, expiresAt: out.expiresAt }, RESEND_HTTP[out.status] ?? 400)
    },
  },
]
