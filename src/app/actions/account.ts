'use server'

import { redirect } from 'next/navigation'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { verifyOrderToken } from '@/lib/orderToken'
import {
  clearAuthCookie,
  findCustomerByEmail,
  getCustomer,
  linkGuestOrders,
  markVerified,
  safeNext,
  sendResetEmail,
  sendVerifyEmail,
  setAuthCookie,
} from '@/lib/customer'

export type FormState = { message?: string; ok?: boolean; exists?: boolean; email?: string } | null

const EMAIL_RE = /^\S+@\S+\.\S+$/
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim()

/** Is this (order, token) pair a valid private link from an email we sent? Returns the order if so. */
async function orderFromLink(payload: any, orderNumber: string, token: string) {
  if (!orderNumber || !token) return null
  const res = await payload.find({ collection: 'orders', where: { orderNumber: { equals: orderNumber } }, limit: 1, depth: 0 })
  const order = res.docs[0]
  return order && verifyOrderToken(order.orderNumber, order.linkVersion, token) ? order : null
}

export async function loginAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).login
  const email = str(fd, 'email').toLowerCase()
  const password = String(fd.get('password') ?? '')
  const next = safeNext(str(fd, 'next'))
  const payload = await getPayloadClient()

  // An account made from an order has no password until the shopper chooses one. Same answer as a wrong password.
  const existing: any = await findCustomerByEmail(payload, email)
  if (existing && existing.passwordSet === false) return { message: t.error, email }

  let result: any
  try {
    result = await payload.login({ collection: 'customers', data: { email, password } })
  } catch (e: any) {
    return { message: /locked/i.test(String(e?.message)) ? t.locked : t.error, email }
  }
  if (!result?.token) return { message: t.error, email }
  await setAuthCookie(payload, result.token, result.exp)

  // Logging in from an emailed order link proves the shopper owns that mailbox.
  const order = await orderFromLink(payload, str(fd, 'order'), str(fd, 't'))
  if (order && String(order.customerEmail).toLowerCase() === email) await markVerified(payload, result.user)

  redirect(next || '/account')
}

export async function registerAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).register
  const payload = await getPayloadClient()
  const password = String(fd.get('password') ?? '')
  const name = str(fd, 'name')
  const phone = str(fd, 'phone')

  // From an emailed link the email comes from the order, not from the form.
  const order = await orderFromLink(payload, str(fd, 'order'), str(fd, 't'))
  const email = (order ? String(order.customerEmail) : str(fd, 'email')).toLowerCase()
  const fromLink = Boolean(order)

  if (!EMAIL_RE.test(email) || !name) return { message: t.invalid, email }
  if (password.length < 8) return { message: t.weakPassword, email }

  if (await findCustomerByEmail(payload, email)) return { message: t.exists, exists: true, email }

  let customer: any
  try {
    customer = await payload.create({
      collection: 'customers',
      data: { email, password, name, phone, emailVerified: fromLink },
    })
  } catch {
    return { message: t.invalid, email }
  }

  if (fromLink) await linkGuestOrders(payload, customer.id, email)
  else await sendVerifyEmail(payload, customer) // best effort; failures are logged, not shown

  try {
    const result: any = await payload.login({ collection: 'customers', data: { email, password } })
    if (result?.token) await setAuthCookie(payload, result.token, result.exp)
  } catch {}
  redirect('/account')
}

export async function logoutAction() {
  const payload = await getPayloadClient()
  await clearAuthCookie(payload)
  redirect('/')
}

export async function forgotAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).forgot
  const email = str(fd, 'email').toLowerCase()
  const sentMsg = { ok: true, message: t.sent }
  if (!EMAIL_RE.test(email)) return sentMsg // same answer either way, so addresses cannot be discovered

  const payload = await getPayloadClient()
  const customer = await findCustomerByEmail(payload, email)
  if (customer) {
    try {
      const token = await payload.forgotPassword({ collection: 'customers', data: { email }, disableEmail: true })
      if (token) await sendResetEmail(payload, customer, token as string)
    } catch (e) {
      console.error('forgotPassword failed:', e)
    }
  }
  return sentMsg
}

export async function resetAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).reset
  const token = str(fd, 'token')
  const password = String(fd.get('password') ?? '')
  if (password.length < 8) return { message: t.weakPassword }
  const payload = await getPayloadClient()
  let result: any
  try {
    result = await payload.resetPassword({ collection: 'customers', data: { token, password }, overrideAccess: true })
  } catch {
    return { message: t.invalidLink }
  }
  // A reset link goes to the mailbox, so using it is a way of choosing a password for an account made from an order.
  const who = result?.user
  if (who?.id && who.passwordSet === false) {
    await payload.update({ collection: 'customers', id: who.id, depth: 0, data: { passwordSet: true, setupCompletedAt: new Date().toISOString() } })
  }
  if (result?.token) await setAuthCookie(payload, result.token)
  redirect('/account')
}

export async function resendVerificationAction(): Promise<FormState> {
  const t = (await getAccountSettings()).account
  const customer = await getCustomer()
  if (!customer) return { message: t.emailProblem }
  const payload = await getPayloadClient()
  const res = await sendVerifyEmail(payload, customer)
  return { ok: res.ok, message: res.ok ? t.resendDone : t.emailProblem }
}