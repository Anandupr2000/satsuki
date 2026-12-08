import { createHmac, timingSafeEqual } from 'crypto'

function secret() {
  const s = process.env.ORDER_LINK_SECRET || process.env.PAYLOAD_SECRET
  if (!s) throw new Error('ORDER_LINK_SECRET (or PAYLOAD_SECRET) is not set')
  return s
}
const mac = (msg: string) => createHmac('sha256', secret()).update(msg).digest('base64url')
const same = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// Private order-progress link: nothing is stored, the code can be rebuilt any time.
// Raising an order's linkVersion cancels the old link.
export const orderToken = (orderNumber: string, version = 1) => mac(`order:${orderNumber}:${version}`).slice(0, 32)
export const verifyOrderToken = (orderNumber: string, version: number | null | undefined, token?: string | null) =>
  !!token && same(orderToken(orderNumber, version ?? 1), token)

// Time-limited links (email confirmation).
export function signExpiring(purpose: string, subject: string, ttlMs: number) {
  const exp = Date.now() + ttlMs
  return `${exp}.${mac(`${purpose}:${subject}:${exp}`).slice(0, 32)}`
}
export function verifyExpiring(purpose: string, subject: string, token?: string | null) {
  if (!token) return false
  const [exp, sig] = token.split('.')
  const e = Number(exp)
  if (!e || e < Date.now()) return false
  return same(mac(`${purpose}:${subject}:${e}`).slice(0, 32), sig || '')
}

// Stored one-time codes (account setup). Only this hash is ever saved, never the code itself.
// The purpose is part of what is hashed, so a code made for one purpose can never be looked up under another,
// and none of these ever match a private tracking link or a pending-order code (they use different inputs).
export const hashSetupToken = (purpose: string, token: string) =>
  createHmac('sha256', secret()).update(`setup-token:${purpose}:${token}`).digest('hex')
