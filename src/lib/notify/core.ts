// T38. Staff notification centre: rules only. Pure (no Payload), so it is tested with an in-memory store.
//  - One shared notification per event (deduplicated by a stable key); read/unread is PER STAFF MEMBER, in its own rows.
//  - Visibility follows the existing RBAC permissions. No new permission names, no parallel RBAC.
//  - Nothing sensitive is stored: no UTR, no proof, no tokens, no links, no customer details. Titles and messages are fixed
//    text chosen by `type` at read time; the row keeps only the type, the order reference and a tiny safe `meta`.
import { can } from '../rbac/engine'
import { staffIdentity } from '../rbac/identity'

export type NotificationType = 'upi_reference_submitted' | 'upi_proof_uploaded' | 'order_needs_review' | 'email_delivery_failed'
export const TYPES: Record<NotificationType, { label: string; permission: string; title: string; message: string }> = {
  upi_reference_submitted: { label: 'UPI reference submitted', permission: 'payments.read', title: 'UPI reference submitted', message: 'A shopper submitted a UPI reference. Open the order and check it against the bank statement. A reference alone does not confirm payment.' },
  upi_proof_uploaded: { label: 'UPI proof uploaded', permission: 'payments.read', title: 'UPI payment proof uploaded', message: 'A shopper uploaded payment proof. Review it on the order. A screenshot alone does not confirm payment.' },
  order_needs_review: { label: 'Order needs review', permission: 'orders.read', title: 'Order needs review', message: 'An order is flagged for staff review. Open it to see why.' },
  email_delivery_failed: { label: 'Email not delivered', permission: 'orders.read', title: 'An email could not be delivered', message: 'A customer email failed after retries or was rejected. Check the email outbox.' },
}
export const isType = (t: unknown): t is NotificationType => typeof t === 'string' && Object.prototype.hasOwnProperty.call(TYPES, t)

export type Notification = { id: string | number; type: NotificationType; dedupeKey: string; orderId?: string | number | null; orderNumber?: string | null; meta?: Record<string, string> | null; createdAt: string }
export type NewNotification = { type: NotificationType; dedupeKey: string; orderId?: string | number | null; orderNumber?: string | null; meta?: Record<string, string> }
export type PageQuery = { types: NotificationType[]; type?: NotificationType; excludeIds?: string[]; page: number; limit: number }

export interface NotifyStore {
  insertIfAbsent(n: NewNotification, ctx?: unknown): Promise<{ created: boolean }>
  page(q: PageQuery): Promise<{ docs: Notification[]; totalDocs: number; totalPages: number }>
  get(id: string): Promise<Notification | null>
  /** Which of these notification ids has this staff member read? */
  readAmong(userId: string, ids: string[]): Promise<Set<string>>
  /** This staff member's read ids, newest first, capped (retention keeps the set small). */
  readIds(userId: string, cap: number): Promise<string[]>
  setRead(userId: string, id: string, read: boolean): Promise<void>
  purgeBefore(cutoff: Date): Promise<number>
}

export class NotifyError extends Error { constructor(public status: number, public code: string) { super(code) } }

/** Stable, safe description for the UI. */
export const describe = (n: Pick<Notification, 'type'>) => ({ title: TYPES[n.type].title, message: TYPES[n.type].message, label: TYPES[n.type].label })

export function viewer(user: unknown): { id: string; types: NotificationType[] } {
  const who = staffIdentity(user)
  if (!who) throw new NotifyError(401, 'STAFF_ONLY') // visitors, shoppers, inactive or role-less staff
  const types = (Object.keys(TYPES) as NotificationType[]).filter((t) => can(user, TYPES[t].permission))
  if (!types.length) throw new NotifyError(403, 'FORBIDDEN')
  return { id: String(who.id), types }
}

/** Idempotent. Called from hooks and the outbox. A repeat of the same event (same key) creates nothing. */
export async function notify(store: NotifyStore, n: NewNotification, ctx?: unknown) {
  if (!isType(n.type) || !n.dedupeKey) throw new NotifyError(400, 'INVALID_NOTIFICATION')
  const meta: Record<string, string> = {}
  for (const [k, v] of Object.entries(n.meta ?? {})) if (/^[a-z]{1,20}$/i.test(k)) meta[k] = String(v).slice(0, 40)
  return store.insertIfAbsent({ ...n, meta }, ctx)
}

const MAX_LIMIT = 50
export async function list(store: NotifyStore, user: unknown, q: { page?: number; limit?: number; type?: string; unread?: boolean } = {}) {
  const v = viewer(user)
  let type: NotificationType | undefined
  if (q.type) { if (!isType(q.type)) throw new NotifyError(400, 'INVALID_TYPE'); if (!v.types.includes(q.type)) throw new NotifyError(403, 'FORBIDDEN'); type = q.type }
  const page = Math.max(1, Math.floor(Number(q.page) || 1)), limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(Number(q.limit) || 20)))
  const excludeIds = q.unread ? await store.readIds(v.id, 2000) : undefined
  const res = await store.page({ types: v.types, type, excludeIds, page, limit })
  const read = await store.readAmong(v.id, res.docs.map((d) => String(d.id)))
  const unreadTotal = q.unread ? res.totalDocs : undefined
  return { page, limit, totalDocs: res.totalDocs, totalPages: res.totalPages, unreadTotal, docs: res.docs.map((d) => ({ id: d.id, type: d.type, orderId: d.orderId ?? null, orderNumber: d.orderNumber ?? null, createdAt: d.createdAt, read: read.has(String(d.id)), ...describe(d) })) }
}

const ID = /^[0-9]{1,15}$/
async function visibleOrThrow(store: NotifyStore, v: ReturnType<typeof viewer>, rawId: unknown) {
  if (typeof rawId !== 'string' && typeof rawId !== 'number') throw new NotifyError(400, 'INVALID_ID')
  const id = String(rawId)
  if (!ID.test(id)) throw new NotifyError(400, 'INVALID_ID')
  const n = await store.get(id)
  // Not found and not-permitted look the same, so restricted notifications are not revealed.
  if (!n || !v.types.includes(n.type)) throw new NotifyError(404, 'NOT_FOUND')
  return id
}
export async function setRead(store: NotifyStore, user: unknown, rawId: unknown, read: boolean) {
  const v = viewer(user)
  const id = await visibleOrThrow(store, v, rawId)
  await store.setRead(v.id, id, read) // only this staff member's own row
  return { id, read }
}
/** Marks the caller's own unread, visible notifications as read. Scoped to what they can see; capped per call. */
export async function markAllRead(store: NotifyStore, user: unknown, type?: string) {
  const v = viewer(user)
  if (type && (!isType(type) || !v.types.includes(type))) throw new NotifyError(400, 'INVALID_TYPE')
  const res = await store.page({ types: v.types, type: type as NotificationType | undefined, excludeIds: await store.readIds(v.id, 2000), page: 1, limit: 200 })
  for (const n of res.docs) await store.setRead(v.id, String(n.id), true)
  return { marked: res.docs.length, more: res.totalDocs > res.docs.length }
}

export const RETENTION_DAYS = 90
export const purgeOld = (store: NotifyStore, now = new Date(), days = RETENTION_DAYS) => store.purgeBefore(new Date(now.getTime() - days * 86_400_000))
