// PAY-01: the server-side gate every NEW checkout must pass BEFORE any order, stock hold or provider call.
// The browser's view of availability is only a convenience; this check is repeated on every submission.
import type Stripe from 'stripe'
import type { Payload } from 'payload'
import { METHOD_IDS, type Mode, type MethodId, normalizeSettings, unavailableContent } from './model'
import { contactFallback, loadState, stripeForNewCheckout } from './server'

export type Gate =
  | { ok: true; method: 'stripe'; stripe: Stripe; mode: Mode; revisionId: number | null }
  | { ok: true; method: 'upi_qr'; upi: { upiId: string; payeeName: string; verifyHoldHours: number; payHoldMinutes: number } }
  | { ok: false; status: number; body: { code: string; message: string; unavailable?: ReturnType<typeof unavailableContent> } }

export async function checkoutGate(payload: Payload, requested: unknown): Promise<Gate> {
  const state = await loadState(payload)
  const content = async () => unavailableContent(state?.settings ?? normalizeSettings({}), await contactFallback(payload))
  const unavailable = async (): Promise<Gate> => {
    const unavailable = await content()
    return { ok: false, status: 503, body: { code: 'checkout_unavailable', message: unavailable.message, unavailable } }
  }
  // Unreadable settings, master switch off, or nothing ready and visible: no checkout, no fallback to anything else.
  if (!state || !state.availability.checkoutAvailable) return unavailable()

  // The shopper's choice is honoured or refused, never silently replaced.
  let method: MethodId | undefined
  if (requested === undefined || requested === null) method = state.availability.checkoutMethods[0]
  else if (typeof requested !== 'string' || !(METHOD_IDS as string[]).includes(requested)) return { ok: false, status: 400, body: { code: 'invalid_method', message: 'Choose a payment method.' } }
  else if (!state.availability.checkoutMethods.includes(requested as MethodId)) return { ok: false, status: 409, body: { code: 'method_unavailable', message: 'That payment method is not available. Please choose another.' } }
  else method = requested as MethodId
  if (method === 'upi_qr') {
    // Direct UPI QR: no provider credentials, the payee comes from the saved settings only.
    const u = state.settings.upi
    return { ok: true, method: 'upi_qr', upi: { upiId: u.upiId, payeeName: u.payeeName, verifyHoldHours: u.verifyHoldHours, payHoldMinutes: u.payHoldMinutes } }
  }
  if (method !== 'stripe') return { ok: false, status: 409, body: { code: 'method_unavailable', message: 'That payment method is not available. Please choose another.' } }

  const s = await stripeForNewCheckout(payload, state.settings)
  if (!s) return unavailable() // missing/invalid credentials fail before any side effect
  return { ok: true, method: 'stripe', stripe: s.stripe, mode: s.mode, revisionId: s.revisionId }
}
