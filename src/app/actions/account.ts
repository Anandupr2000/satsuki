'use server'

import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { verifyOrderToken } from '@/lib/orderToken'
import { atomic } from '@/lib/inventory'
import { allowForgot, allowRegister, allowSetupAttempt } from '@/lib/customerLimits'
import { clientIp } from '@/lib/rbac/loginThrottle'
import { checkPassword } from '@/lib/rbac/passwordPolicy'
import { activateBrowserSetup } from '@/lib/browserSetup'
import { SETUP_PROOF_COOKIE, removeSetupProof } from '@/lib/setupProof'
import { consumeSetupTokenIn, loadSetupSubject, revokeSetupTokensIn } from '@/lib/setupTokens'
import { captureError, swallow } from '@/lib/obs/capture'
import {
  clearAuthCookie,
  endCurrentCustomerSession,
  findCustomerByEmail,
  getCustomer,
  linkGuestOrders,
  markVerified,
  mailboxUnproven,
  sendMailboxConfirmation,
  verifyAfterPasswordReset,
  safeNext,
  sendResetEmail,
  sendVerifyEmail,
  setAuthCookie,
} from '@/lib/customer'

export type FormState = { message?: string; ok?: boolean; exists?: boolean; email?: string } | null

/** The caller's network address, or "unknown" when it cannot be read (no proxy trust set, or outside a request). */
async function requestIp(): Promise<string> {
  try { return clientIp(await headers()) } catch { return 'unknown' }
}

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
  if (!(await allowRegister(payload, { ip: await requestIp() }))) return { message: t.invalid } // too many tries from one address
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
  } catch (e) { swallow('auth', 'account', 'autoLoginAfterSignup')(e) }
  redirect('/account')
}

export async function logoutAction() {
  const payload = await getPayloadClient()
  // T35: end the session on the server first; a failure must never stop the browser from being logged out.
  try { await endCurrentCustomerSession(payload, await headers()) } catch { /* the cookie is still removed below */ }
  await clearAuthCookie(payload)
  redirect('/')
}

export async function forgotAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).forgot
  const email = str(fd, 'email').toLowerCase()
  const sentMsg = { ok: true, message: t.sent }
  if (!EMAIL_RE.test(email)) return sentMsg // same answer either way, so addresses cannot be discovered

  const payload = await getPayloadClient()
  // T35: limited per email and per address; the answer is the same whether or not a limit applied.
  if (!(await allowForgot(payload, { email, ip: await requestIp() }))) return sentMsg
  const customer = await findCustomerByEmail(payload, email)
  if (customer) {
    try {
      const token = await payload.forgotPassword({ collection: 'customers', data: { email }, disableEmail: true })
      if (token) await sendResetEmail(payload, customer, token as string)
    } catch (e) {
      console.error('forgotPassword failed:', e)
      captureError({ category: 'auth', severity: 'error', module: 'account', operation: 'customer-forgot-password', error: e })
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
  // An account made from an order, still unverified, whose password may have been chosen in a browser: this reset
  // proves the mailbox and replaced that password, so verify it, link older orders and end every earlier login.
  // The shopper then logs in with the new password; nothing is signed in automatically.
  if (who?.id && (await mailboxUnproven(payload, who.id))) {
    await verifyAfterPasswordReset(payload, who.id, who.email)
    redirect('/account/login')
  }
  if (result?.token) await setAuthCookie(payload, result.token)
  redirect('/account')
}

class SetupRefused extends Error {}
class SetupWeak extends Error {}

/**
 * T25. Chooses a password for an account made from an order, from the emailed link.
 * Everything is re-checked here (nothing from the page is trusted) and happens in ONE transaction: the code is consumed
 * and the account activated together, or neither happens. The request lock serialises two simultaneous submissions, so
 * the second finds the code already used. It never signs the shopper in: they are sent to the normal login page.
 */
export async function setupPasswordAction(_p: FormState, fd: FormData): Promise<FormState> {
  const t = (await getAccountSettings()).setup
  const token = String(fd.get('token') ?? '').trim()
  const password = String(fd.get('password') ?? '')
  const confirm = String(fd.get('confirm') ?? '')
  if (password !== confirm) return { message: t.mismatch }
  // Same password policy as staff (lib/rbac/passwordPolicy). Checked first without account details, then again inside
  // the transaction with the account's email and name, so a password built from them is refused too.
  const policy = await checkPassword(password)
  if (!policy.ok) return { message: policy.problems.join(' ') }

  const payload = await getPayloadClient()
  if (!(await allowSetupAttempt(payload, { ip: await requestIp() }))) return { message: t.error }
  let done = false
  try {
    done = await atomic(payload, async (req) => {
      const grant = await consumeSetupTokenIn(payload, req, 'email_setup', token)
      if (!grant) return false
      const subject = await loadSetupSubject(payload, req, grant)
      if (!subject) throw new SetupRefused() // rolls back, so the code is not used up by an account that cannot activate
      const { customer, order } = subject
      const again = await checkPassword(password, { email: customer.email, name: customer.name })
      if (!again.ok) throw new SetupWeak(again.problems.join(' ')) // rolls back, so the code is not used up
      const now = new Date().toISOString()
      // Every call below carries `req` (one transaction) and stockHandled (the Orders hooks must not take the lock again).
      await payload.update({
        collection: 'customers', id: customer.id, req, depth: 0, context: { stockHandled: true },
        data: { password, passwordSet: true, setupCompletedAt: now, emailVerified: true },
      })
      await payload.update({
        collection: 'orders', id: order.id, req, depth: 0, context: { stockHandled: true },
        data: { customerType: 'account', linkVersion: (order.linkVersion ?? 1) + 1 },
      })
      await linkGuestOrders(payload, customer.id, customer.email, { req, bumpLinkVersion: true })
      await revokeSetupTokensIn(payload, req, { customerId: customer.id })
      return true
    })
  } catch (e) {
    if (e instanceof SetupRefused) return { message: t.invalidLink }
    if (e instanceof SetupWeak) return { message: e.message }
    console.error('Account setup failed') // nothing from the request is logged: no password, no code
    captureError({ category: 'auth', severity: 'error', module: 'account', operation: 'account-setup', message: `Account setup failed: ${e instanceof Error ? e.name : 'unknown'}` }) // the error type only: it could echo the request
    return { message: t.error }
  }
  if (!done) return { message: t.invalidLink }
  redirect('/account/login') // never signed in automatically
}

/**
 * T31. Chooses a password on the thank-you page, in the browser that started the checkout (T27).
 * Needs BOTH the one-time browser code from the form and this browser's proof cookie. Never signs the shopper in,
 * never verifies the email, never links other orders (see lib/browserSetup.ts).
 */
export async function browserSetupAction(_p: FormState, fd: FormData): Promise<FormState> {
  const all = await getAccountSettings()
  const t = all.setup
  const token = String(fd.get('token') ?? '').trim()
  const password = String(fd.get('password') ?? '')
  const confirm = String(fd.get('confirm') ?? '')
  if (password !== confirm) return { message: t.mismatch }
  const policy = await checkPassword(password)
  if (!policy.ok) return { message: policy.problems.join(' ') }

  const jar = await cookies()
  const cookieValue = jar.get(SETUP_PROOF_COOKIE)?.value ?? null
  const setupPayload = await getPayloadClient()
  if (!(await allowSetupAttempt(setupPayload, { ip: await requestIp() }))) return { message: t.error }
  const res = await activateBrowserSetup(setupPayload, { token, password, cookieValue })
  if (!res.ok) return { message: res.reason === 'invalid' ? t.invalidLink : res.reason === 'weak' ? res.message : t.error }

  // The proof is used up for this order. Other orders' proofs in the same cookie stay.
  const rest = removeSetupProof(cookieValue, res.orderNumber)
  if (rest) jar.set(SETUP_PROOF_COOKIE, rest, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 26 })
  else jar.delete(SETUP_PROOF_COOKIE)
  return { ok: true, message: all.confirm.setupDone } // not signed in: the form then points to the log in page
}

export async function resendVerificationAction(): Promise<FormState> {
  const t = (await getAccountSettings()).account
  const customer = await getCustomer()
  if (!customer) return { message: t.emailProblem }
  const payload = await getPayloadClient()
  const res = await sendMailboxConfirmation(payload, customer)
  return { ok: res.ok, message: res.ok ? t.resendDone : t.emailProblem }
}