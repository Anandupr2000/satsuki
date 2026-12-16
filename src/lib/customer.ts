import { randomBytes } from 'node:crypto'
import { atomic, wasPaid } from './inventory'
import { cookies, headers } from 'next/headers'
import { getPayloadClient } from './payload'
import { signExpiring } from './orderToken'
import { siteUrl } from './orderLinks'
import { getTemplates, sendTemplated } from './email'

/** The logged-in shopper, or null. Staff logged into /admin are NOT treated as shoppers. */
export async function getCustomer() {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  return user && (user as any).collection === 'customers' ? (user as any) : null
}

export async function setAuthCookie(payload: any, token: string, exp?: number) {
  const prefix = payload.config.cookiePrefix || 'payload'
  const seconds = payload.collections?.customers?.config?.auth?.tokenExpiration || 60 * 60 * 24 * 7
  const expires = exp ? new Date(exp * 1000) : new Date(Date.now() + seconds * 1000)
  ;(await cookies()).set(`${prefix}-token`, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires,
  })
}

export async function clearAuthCookie(payload: any) {
  const prefix = payload.config.cookiePrefix || 'payload'
  ;(await cookies()).delete(`${prefix}-token`)
}

/** T35. Logging out must end the session on the server, not only delete the browser cookie: otherwise a copied cookie
 *  keeps working until it expires. Removes just the session this browser holds (other devices stay signed in).
 *  Returns whether a session was removed. */
export async function endCurrentCustomerSession(payload: any, requestHeaders: Headers): Promise<boolean> {
  const { user } = await payload.auth({ headers: requestHeaders })
  const sid = (user as any)?._sid
  if (!user || (user as any).collection !== 'customers' || !sid) return false
  const doc: any = await payload.findByID({ collection: 'customers', id: user.id, depth: 0, overrideAccess: true })
  const sessions = (doc?.sessions || []).filter((s: any) => s.id !== sid)
  if (sessions.length === (doc?.sessions || []).length) return false
  await payload.update({ collection: 'customers', id: user.id, depth: 0, overrideAccess: true, data: { sessions } as any })
  return true
}

export async function findCustomerByEmail(payload: any, email: string) {
  const e = email.trim().toLowerCase()
  const res = await payload.find({ collection: 'customers', where: { email: { like: e } }, limit: 20, depth: 0 })
  return res.docs.find((c: any) => String(c.email).toLowerCase() === e) || null
}

/** Links every guest order with this email to the account. Call only for a verified email.
 *  Options (T25): `req` joins a transaction the caller already holds; `bumpLinkVersion` raises each linked order's
 *  linkVersion so its old private tracking link stops working. Both default to the earlier behaviour. */
export async function linkGuestOrders(
  payload: any,
  customerId: number | string,
  email: string,
  opts: { req?: any; bumpLinkVersion?: boolean } = {},
) {
  const { req, bumpLinkVersion = false } = opts
  const e = email.trim().toLowerCase()
  const res = await payload.find({
    collection: 'orders',
    where: { customerEmail: { like: e } },
    limit: 500,
    depth: 0,
    ...(req ? { req } : {}),
  })
  let linked = 0
  for (const o of res.docs) {
    if (String(o.customerEmail).toLowerCase() !== e) continue
    if (o.customer || !wasPaid(o)) continue
    await payload.update({
      collection: 'orders',
      id: o.id,
      data: { customer: customerId, customerType: 'account', ...(bumpLinkVersion ? { linkVersion: (o.linkVersion ?? 1) + 1 } : {}) },
      ...(req ? { req, depth: 0, context: { stockHandled: true } } : {}),
    })
    linked++
  }
  return linked
}

/**
 * An account made from an order whose email is still unverified may have had its password chosen by whoever placed that
 * order (T31, in their own browser), not by the mailbox owner. For such an account a plain "confirm your email" click
 * proves nothing about who knows the password, so it must not verify the account or link older orders. Only a
 * fresh email that also sets a NEW password does (verifyAfterPasswordReset). Reads the stored record: field access
 * rules can hide `accountOrigin` from a logged-in shopper's own session object.
 */
export async function mailboxUnproven(payload: any, customerId: number | string): Promise<boolean> {
  const c: any = await payload.findByID({ collection: 'customers', id: customerId, depth: 0 })
  return c?.accountOrigin === 'order_opt_in' && !c?.emailVerified
}

export async function markVerified(payload: any, customer: { id: number | string; email: string }) {
  if (await mailboxUnproven(payload, customer.id)) return 0 // see mailboxUnproven: refused, nothing changes
  await payload.update({ collection: 'customers', id: customer.id, data: { emailVerified: true } })
  return linkGuestOrders(payload, customer.id, customer.email)
}

/**
 * The mailbox owner has just chosen a new password through an emailed reset link, which proves the mailbox AND replaces
 * any password chosen earlier in a browser. Verifies the account, links older guest orders (cancelling their old private
 * links, as the emailed setup link does) and ends every earlier login, so a session opened with the old password dies.
 */
export async function verifyAfterPasswordReset(payload: any, customerId: number | string, email: string) {
  await payload.update({ collection: 'customers', id: customerId, depth: 0, data: { emailVerified: true } })
  const linked = await linkGuestOrders(payload, customerId, email, { bumpLinkVersion: true })
  await payload.update({ collection: 'customers', id: customerId, depth: 0, overrideAccess: true, data: { sessions: [] } as any })
  return linked
}

export type ConsentResult =
  | { status: 'created'; customerId: number | string }
  | { status: 'existing' | 'skipped' | 'already-handled'; reason?: string }

const MAIL_RE = /^\S+@\S+\.\S+$/

/**
 * T24. Turns a shopper's "create an account for me" tick into an account, once, after a successful payment.
 *
 * - Only with the tick (order.accountOptIn) and only for an order that was paid. Never for an abandoned,
 *   failed or expired checkout (those never reach this function, and it re-checks anyway).
 * - If the email already has an account (verified or not) nothing is created, no password is touched and the
 *   order is not attached here. The existing rules for verified and logged-in accounts still apply.
 * - A new account gets a random password nobody sees, is not verified and is marked "password not chosen"
 *   until the shopper sets one (T25/T31). It cannot be logged in to before that.
 * - Only this order is attached (customer set, customerType kept as "guest"): older guest orders join only after
 *   the mailbox is verified (linkGuestOrders), and the private tracking link keeps working until activation.
 * - Safe to call many times at once: one lock, a durable "handled" marker, and the unique email as a last guard.
 */
export async function ensureConsentAccount(payload: any, orderId: number | string): Promise<ConsentResult> {
  const markHandled = (id: number | string, req?: any) =>
    payload.update({ collection: 'orders', id, depth: 0, ...(req ? { req } : {}), data: { accountOptInHandledAt: new Date().toISOString() }, context: { stockHandled: true } })
  try {
    // R1B: creating the account and attaching it to the order happen in ONE transaction (atomic also takes the stock lock).
    // If either write fails, both are undone: no password-less account is left behind without its order link.
    return await atomic(payload, async (req): Promise<ConsentResult> => {
      const order: any = await payload.findByID({ collection: 'orders', id: orderId, depth: 0, req })
      const done = async (result: ConsentResult) => {
        await markHandled(order.id, req)
        return result
      }
      if (!order.accountOptIn) return { status: 'skipped', reason: 'no-consent' }
      if (order.accountOptInHandledAt) return { status: 'already-handled' }
      if (!wasPaid(order) || order.status === 'refunded') return { status: 'skipped', reason: 'not-paid' } // not marked handled: a later payment may still qualify
      if (order.customer) return done({ status: 'skipped', reason: 'already-linked' })
      const email = String(order.customerEmail || '').trim().toLowerCase()
      if (!MAIL_RE.test(email)) return done({ status: 'skipped', reason: 'no-email' })
      if (await findCustomerByEmail(payload, email)) return done({ status: 'existing' })
      const customer: any = await payload.create({
        collection: 'customers',
        req,
        data: {
          email,
          password: randomBytes(32).toString('base64url'), // never shown or sent: the shopper chooses their own later
          name: order.customerName || undefined,
          phone: order.customerPhone || undefined,
          emailVerified: false,
          passwordSet: false,
          accountOrigin: 'order_opt_in',
        },
      })
      await payload.update({ collection: 'orders', id: order.id, depth: 0, req, data: { customer: customer.id, accountOptInHandledAt: new Date().toISOString() }, context: { stockHandled: true } })
      return { status: 'created', customerId: customer.id }
    })
  } catch {
    // The transaction was rolled back, so nothing half-done remains. Either another request won the same email
    // (whoever won owns it: treat it as an existing account) or this really failed and can be retried.
    try {
      const order: any = await payload.findByID({ collection: 'orders', id: orderId, depth: 0 })
      if (order.accountOptInHandledAt) return { status: 'already-handled' }
      const email = String(order.customerEmail || '').trim().toLowerCase()
      if (MAIL_RE.test(email) && (await findCustomerByEmail(payload, email))) {
        await markHandled(order.id)
        return { status: 'existing' }
      }
    } catch {
      /* fall through to a retryable failure */
    }
    return { status: 'skipped', reason: 'create-failed' }
  }
}

export const verifyPath = (email: string) =>
  `/account/verify?e=${encodeURIComponent(email)}&x=${encodeURIComponent(signExpiring('verify', email.toLowerCase(), 3 * 24 * 3600 * 1000))}`

export async function sendVerifyEmail(payload: any, customer: { email: string; name?: string | null }) {
  const tpl = (await getTemplates(payload)).verifyEmail
  return sendTemplated(payload, {
    to: customer.email,
    kind: 'verify-email',
    subject: tpl.subject,
    body: tpl.body,
    vars: { name: customer.name || 'there', verifyLink: siteUrl() + verifyPath(customer.email) },
  })
}

/**
 * The "please confirm your email" email. For an account whose password may have been chosen in a browser it is instead
 * a reset-password email: the link proves the mailbox and sets a new password in one step.
 */
export async function sendMailboxConfirmation(payload: any, customer: { id: number | string; email: string; name?: string | null }) {
  if (await mailboxUnproven(payload, customer.id)) {
    const token = await payload.forgotPassword({ collection: 'customers', data: { email: customer.email }, disableEmail: true })
    return sendResetEmail(payload, customer, token as string)
  }
  return sendVerifyEmail(payload, customer)
}

export async function sendResetEmail(payload: any, customer: { email: string; name?: string | null }, token: string) {
  const tpl = (await getTemplates(payload)).passwordReset
  return sendTemplated(payload, {
    to: customer.email,
    kind: 'password-reset',
    subject: tpl.subject,
    body: tpl.body,
    vars: { name: customer.name || 'there', resetLink: `${siteUrl()}/account/reset-password?token=${encodeURIComponent(token)}` },
  })
}

/** Only allow redirects to pages on this site. */
export const safeNext = (n?: string | null) => (n && n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') ? n : '')