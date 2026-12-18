import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { atomic, lockRows } from '../inventory'
import { hashSetupToken } from '../orderToken'

/**
 * One-time codes for staff invitations (24 h) and password resets (30 min). Same guarantees as the shopper setup codes:
 * only a hash is stored (purpose included), a code works once (consumed inside a transaction), issuing a new one for the
 * same person and purpose cancels the old one, and a code is bound to one staff account.
 */
export type StaffTokenPurpose = 'staff_invite' | 'staff_reset' | 'staff_email_verify'
export const STAFF_TOKEN_TTL_MS: Record<StaffTokenPurpose, number> = { staff_invite: 24 * 3600_000, staff_reset: 30 * 60_000, staff_email_verify: 24 * 3600_000 }
const SHAPE = /^[A-Za-z0-9_-]{43}$/
type Id = string | number
const hash = (purpose: StaffTokenPurpose, token: string) => hashSetupToken('staff:' + purpose, token)
const col = 'staff-tokens' as any

export async function issueStaffToken(payload: Payload, input: { purpose: StaffTokenPurpose; userId: Id; now?: number; req?: any }) {
  const now = input.now ?? Date.now()
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now + STAFF_TOKEN_TTL_MS[input.purpose]).toISOString()
  const run = async (req: any) => {
    await payload.update({ collection: col, req, depth: 0, where: { and: [{ purpose: { equals: input.purpose } }, { user: { equals: input.userId } }, { consumedAt: { exists: false } }, { revokedAt: { exists: false } }] } as any, data: { revokedAt: new Date(now).toISOString() } as any })
    await payload.create({ collection: col, req, depth: 0, data: { tokenHash: hash(input.purpose, token), purpose: input.purpose, user: input.userId, expiresAt } as any })
  }
  if (input.req) await run(input.req)
  else await atomic(payload, run)
  return { token, expiresAt }
}

async function find(payload: Payload, req: any, purpose: StaffTokenPurpose, token: string, now: number) {
  if (typeof token !== 'string' || !SHAPE.test(token)) return null
  const { docs } = await payload.find({ collection: col, req, depth: 0, limit: 1, where: { tokenHash: { equals: hash(purpose, token) } } as any })
  const row: any = docs[0]
  if (!row || row.purpose !== purpose || row.consumedAt || row.revokedAt || !row.expiresAt || new Date(row.expiresAt).getTime() <= now) return null
  return row
}

/** Is the code good right now? Changes nothing. Returns the staff account id it is bound to. */
export async function checkStaffToken(payload: Payload, purpose: StaffTokenPurpose, token: string, now = Date.now(), req?: any) {
  const row = await find(payload, req, purpose, token, now)
  return row ? (typeof row.user === 'object' ? row.user.id : row.user) as Id : null
}

/** Uses the code up inside the caller's transaction. Null for anything wrong, and always null the second time. */
export async function consumeStaffTokenIn(payload: Payload, req: any, purpose: StaffTokenPurpose, token: string, now = Date.now()) {
  const row = await find(payload, req, purpose, token, now)
  if (!row) return null
  // B04C: single use across instances. Lock the row, then look again: whoever committed first wins.
  await lockRows(payload, req, 'staff_tokens', [row.id])
  if (!(await find(payload, req, purpose, token, now))) return null
  await payload.update({ collection: col, req, id: row.id, depth: 0, data: { consumedAt: new Date(now).toISOString() } as any })
  return (typeof row.user === 'object' ? row.user.id : row.user) as Id
}

export async function revokeStaffTokens(payload: Payload, userId: Id, opts: { purpose?: StaffTokenPurpose; req?: any } = {}) {
  const and: any[] = [{ user: { equals: userId } }, { consumedAt: { exists: false } }, { revokedAt: { exists: false } }]
  if (opts.purpose) and.push({ purpose: { equals: opts.purpose } })
  const run = (req: any) => payload.update({ collection: col, req, depth: 0, where: { and } as any, data: { revokedAt: new Date().toISOString() } as any })
  if (opts.req) await run(opts.req)
  else await atomic(payload, run)
}
