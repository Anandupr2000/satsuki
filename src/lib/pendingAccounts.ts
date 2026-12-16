import type { Payload } from 'payload'
import { can } from './rbac/engine'
import { setupProblem, type SetupProblem } from './setupTokens'

/**
 * T34. Read-only list of accounts made from an order (checkout opt-in) and what state their setup is in.
 * Changes nothing, sends nothing, issues nothing; the explicit resend action is T33.
 *
 * Which accounts: only `accountOrigin = order_opt_in`. Whether one is still waiting is decided by the same fields and the
 * same rule as the setup page (`passwordSet`, `setupCompletedAt`, and `setupProblem` for the order). An unverified email
 * or a missing password on any OTHER account never makes it "pending": self-registered and older accounts are not listed.
 *
 * Cost: three queries per page, however many rows (customers, then their orders, then their setup-code rows, each with
 * `customer in <page ids>`), all at depth 0 with only the needed fields. No raw code, tracking link, payment detail or
 * order history other than the single linked opt-in order is read or returned.
 */
export const PAGE_SIZE_DEFAULT = 25
export const PAGE_SIZE_MAX = 50

export type AccountFilter = 'pending' | 'completed' | 'all'
export type TokenState = 'none' | 'active' | 'expired' | 'used' | 'revoked'
export type PendingRow = {
  id: string | number
  name: string
  email: string
  createdAt: string
  state: 'pending_eligible' | 'pending_ineligible' | 'completed'
  problem: SetupProblem | null
  orderId: string | number | null
  orderNumber: string | null
  token: TokenState
  tokenExpiresAt: string | null
  lastIssuedAt: string | null
  canResend: boolean
}
export type PendingPage = { rows: PendingRow[]; page: number; totalPages: number; totalDocs: number; limit: number; filter: AccountFilter; q: string }

export class AccessDenied extends Error {
  status = 403
  constructor() { super('You do not have permission to do that.') }
}

const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)

function tokenState(row: any, now: number): TokenState {
  if (row.consumedAt) return 'used'
  if (row.revokedAt) return 'revoked'
  return row.expiresAt && new Date(row.expiresAt).getTime() > now ? 'active' : 'expired'
}

export async function listPendingAccounts(
  payload: Payload,
  user: unknown,
  input: { page?: number; limit?: number; filter?: AccountFilter; q?: string; now?: number } = {},
): Promise<PendingPage> {
  if (!can(user, 'customers.read')) throw new AccessDenied() // checked on the server on every call
  const now = input.now ?? Date.now()
  const limit = Math.min(PAGE_SIZE_MAX, Math.max(1, Math.floor(Number(input.limit)) || PAGE_SIZE_DEFAULT))
  const page = Math.max(1, Math.floor(Number(input.page)) || 1)
  const filter: AccountFilter = input.filter === 'completed' || input.filter === 'all' ? input.filter : 'pending'
  const q = String(input.q ?? '').trim().slice(0, 100)
  const mayResend = can(user, 'customers.setup.resend')

  const and: any[] = [{ accountOrigin: { equals: 'order_opt_in' } }]
  if (filter === 'pending') and.push({ passwordSet: { equals: false } }, { setupCompletedAt: { exists: false } })
  if (filter === 'completed') and.push({ setupCompletedAt: { exists: true } })
  if (q) and.push({ or: [{ email: { like: q } }, { name: { like: q } }] })

  const res: any = await payload.find({
    collection: 'customers', depth: 0, page, limit, sort: '-createdAt', where: { and } as any,
    select: { email: true, name: true, createdAt: true, passwordSet: true, accountOrigin: true, setupCompletedAt: true },
  })
  const customers: any[] = res.docs
  const ids = customers.map((c) => c.id)
  const empty = { page: res.page ?? page, totalPages: res.totalPages ?? 1, totalDocs: res.totalDocs ?? 0, limit, filter, q }
  if (!ids.length) return { rows: [], ...empty }

  const [orders, tokens]: any[] = await Promise.all([
    payload.find({
      collection: 'orders', depth: 0, pagination: false, sort: '-createdAt',
      where: { and: [{ customer: { in: ids } }, { accountOptIn: { equals: true } }] } as any,
      select: { orderNumber: true, customer: true, customerEmail: true, customerType: true, status: true, paidAt: true, statusHistory: true, accountOptIn: true, accountOptInHandledAt: true, createdAt: true },
    }),
    payload.find({
      collection: 'account-setup-tokens' as any, depth: 0, pagination: false, sort: '-createdAt',
      where: { and: [{ customer: { in: ids } }, { purpose: { equals: 'email_setup' } }] } as any,
      select: { customer: true, expiresAt: true, consumedAt: true, revokedAt: true, createdAt: true },
    }),
  ])
  const ordersBy = new Map<string, any[]>()
  for (const o of orders.docs) { const k = String(idOf(o.customer)); ordersBy.set(k, [...(ordersBy.get(k) ?? []), o]) }
  const tokenBy = new Map<string, any>() // newest first, so the first one seen is the latest
  for (const t of tokens.docs) { const k = String(idOf(t.customer)); if (!tokenBy.has(k)) tokenBy.set(k, t) }

  const rows: PendingRow[] = customers.map((c) => {
    const mine = ordersBy.get(String(c.id)) ?? []
    const eligible = mine.find((o) => !setupProblem(c, o))
    const shown = eligible ?? mine[0] ?? null
    const done = c.passwordSet !== false || Boolean(c.setupCompletedAt)
    const problem = done ? null : eligible ? null : shown ? setupProblem(c, shown) : 'order_not_linked'
    const t = tokenBy.get(String(c.id))
    return {
      id: c.id,
      name: c.name || '',
      email: c.email || '',
      createdAt: c.createdAt,
      state: done ? 'completed' : eligible ? 'pending_eligible' : 'pending_ineligible',
      problem,
      orderId: shown?.id ?? null,
      orderNumber: shown?.orderNumber ?? null,
      token: t ? tokenState(t, now) : 'none',
      tokenExpiresAt: t?.expiresAt ?? null,
      lastIssuedAt: t?.createdAt ?? null,
      canResend: mayResend && !done && Boolean(eligible),
    }
  })
  return { rows, ...empty }
}
