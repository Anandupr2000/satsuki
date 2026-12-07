import { wasPaid } from './inventory'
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

export async function findCustomerByEmail(payload: any, email: string) {
  const e = email.trim().toLowerCase()
  const res = await payload.find({ collection: 'customers', where: { email: { like: e } }, limit: 20, depth: 0 })
  return res.docs.find((c: any) => String(c.email).toLowerCase() === e) || null
}

/** Links every guest order with this email to the account. Call only for a verified email. */
export async function linkGuestOrders(payload: any, customerId: number | string, email: string) {
  const e = email.trim().toLowerCase()
  const res = await payload.find({
    collection: 'orders',
    where: { customerEmail: { like: e } },
    limit: 500,
    depth: 0,
  })
  let linked = 0
  for (const o of res.docs) {
    if (String(o.customerEmail).toLowerCase() !== e) continue
    if (o.customer || !wasPaid(o)) continue
    await payload.update({ collection: 'orders', id: o.id, data: { customer: customerId, customerType: 'account' } })
    linked++
  }
  return linked
}

export async function markVerified(payload: any, customer: { id: number | string; email: string }) {
  await payload.update({ collection: 'customers', id: customer.id, data: { emailVerified: true } })
  return linkGuestOrders(payload, customer.id, customer.email)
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