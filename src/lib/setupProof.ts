import { signExpiring, verifyExpiring } from './orderToken'
import { readCookie } from './pendingOrders'

// T30. Browser-bound setup proof.
// When a shopper ticks "create an account" and starts a Stripe payment, THIS browser is given a signed, HttpOnly code for
// that one order. Only a browser holding it may be offered the "choose your password" form on the thank-you page, so
// someone who merely learns the order number, the Stripe session id or the shopper's email gets nothing from it.
// The cookie holds no personal data and no setup code. The stored one-time code (purpose browser_setup, 30 minutes) is
// made later, on the thank-you page, after the payment is confirmed. Nothing here is a login.
export const SETUP_PROOF_COOKIE = 'satsuki-setup-proof'
export const MAX_SETUP_PROOFS = 5
const PURPOSE = 'setup-proof'
const SAFE_ORDER_NUMBER = /^SAT-[0-9A-Z-]{1,60}$/

type Entry = { orderNumber: string; token: string }

/** The genuine, unexpired proofs held in a cookie value. */
export function parseSetupProofs(value?: string | null): Entry[] {
  if (!value) return []
  const out: Entry[] = []
  for (const part of value.split('~').slice(0, 20)) {
    const i = part.indexOf(':')
    if (i < 1) continue
    const orderNumber = part.slice(0, i)
    const token = part.slice(i + 1)
    if (!SAFE_ORDER_NUMBER.test(orderNumber)) continue
    if (verifyExpiring(PURPOSE, orderNumber, token)) out.push({ orderNumber, token })
  }
  return out
}

/** Does this browser hold a genuine proof for exactly this order? */
export const hasSetupProof = (value: string | null | undefined, orderNumber: string) =>
  parseSetupProofs(value).some((e) => e.orderNumber === orderNumber)

const join = (entries: Entry[]) => entries.map((e) => `${e.orderNumber}:${e.token}`).join('~')

export function addSetupProof(value: string | null | undefined, orderNumber: string, expiresAtMs: number) {
  const ttl = Math.max(0, expiresAtMs - Date.now())
  const kept = parseSetupProofs(value).filter((e) => e.orderNumber !== orderNumber)
  kept.push({ orderNumber, token: signExpiring(PURPOSE, orderNumber, ttl) })
  return join(kept.slice(-MAX_SETUP_PROOFS))
}

/** The cookie value without this order's proof (used up once the password is chosen). May be empty. */
export const removeSetupProof = (value: string | null | undefined, orderNumber: string) =>
  join(parseSetupProofs(value).filter((e) => e.orderNumber !== orderNumber))

/** Everything the checkout needs to set the cookie on its response. */
export function setupProofCookie(existingHeader: string | null | undefined, orderNumber: string, expiresAtMs: number, secure: boolean) {
  return {
    name: SETUP_PROOF_COOKIE,
    value: addSetupProof(readCookie(existingHeader, SETUP_PROOF_COOKIE), orderNumber, expiresAtMs),
    options: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure,
      path: '/',
      maxAge: Math.max(60, Math.ceil((expiresAtMs - Date.now()) / 1000) + 60),
    },
  }
}