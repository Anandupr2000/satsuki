// T38. Staff notification centre: rules only. Pure (no Payload), so it is tested with an in-memory store.
//  - One shared notification per event (deduplicated by a stable key); read/unread is PER STAFF MEMBER, in its own rows.
//  - Visibility follows the existing RBAC permissions. No new permission names, no parallel RBAC.
//  - Nothing sensitive is stored: no UTR, no proof, no tokens, no links, no customer details. Titles and messages are fixed
//    text chosen by `type` at read time; the row keeps only the type, the order reference and a tiny safe `meta`.
import { can } from '../rbac/engine'
import { staffIdentity } from '../rbac/identity'

export type NotificationType = 'upi_reference_submitted' | 'upi_proof_uploaded' | 'order_needs_review' | 'email_delivery_failed' | 'approval_requested' | 'system_error' | 'restock'
// Flood control (approved): each type is either INDIVIDUAL (one row per event; each needs its own action) or GROUPED
// (events of the same group inside `windowMs` raise the count of one open row instead of adding rows).
// UPI items stay individual, so their short-window need is met by the summary line (`summaryAbove`) instead of merging.
export const HOUR = 3_600_000
export const GROUP_WINDOW_MS = 2 * HOUR            // routine types
export const UPI_SUMMARY_ABOVE = 5                // more unread UPI items than this => a summary line is shown above the list
export const UNREAD_CAP = 200                     // per type per 24 h; beyond this new events only raise the newest row's count
export const TYPES: Record<NotificationType, { label: string; permission: string; grouped: boolean; summaryAbove?: number }> = {
  upi_reference_submitted: { label: 'UPI reference submitted', permission: 'payments.read', grouped: false, summaryAbove: UPI_SUMMARY_ABOVE },
  upi_proof_uploaded: { label: 'UPI proof uploaded', permission: 'payments.read', grouped: false, summaryAbove: UPI_SUMMARY_ABOVE },
  order_needs_review: { label: 'Order needs review', permission: 'orders.read', grouped: true },
  email_delivery_failed: { label: 'Email not delivered', permission: 'orders.read', grouped: true },
  // B08: reuses this centre. Visible to whoever holds staff.manage (Super Admins by default); the server still decides who may act.
  approval_requested: { label: 'Approval needed', permission: 'staff.manage', grouped: false },
  // OBS-01: a critical error or a stuck error-report delivery. Super Admins only; carries a category tag, never details.
  system_error: { label: 'System error', permission: 'staff.manage', grouped: true },
  // Back-in-stock drafts. Merged, so a big restock shows as one line with a count.
  restock: { label: 'Back-in-stock email', permission: 'subscribers.manage', grouped: true },
}
/** Why a customer email gave up. One provider problem should be one notification, not one per order. */
export type EmailCause = 'setup' | 'provider' | 'unclear' | 'recipient'
export function emailFailureCause(row: { state?: string; lastFailure?: string | null; lastError?: string | null }): EmailCause {
  if (row.lastFailure === 'config') return 'setup'
  if (row.state === 'failed' && row.lastFailure === 'permanent') return 'recipient' // a bad address or a rejected message: about one order
  if (/not set up|missing|api key|app password|unknown provider|daily send limit/i.test(row.lastError ?? '')) return 'setup'
  if (row.lastFailure === 'ambiguous') return 'unclear'
  return 'provider'
}
const TEXT: Record<string, { one: [string, string]; many: (n: number) => [string, string] }> = {
  upi_reference_submitted: { one: ['UPI reference submitted', 'A shopper submitted a UPI reference. Open the order and check it against the bank statement. A reference alone does not confirm payment.'], many: (n) => [`${n} UPI references submitted`, 'Open each order and check it against the bank statement. A reference alone does not confirm payment.'] },
  upi_proof_uploaded: { one: ['UPI payment proof uploaded', 'A shopper uploaded payment proof. Review it on the order. A screenshot alone does not confirm payment.'], many: (n) => [`${n} payment proofs uploaded`, 'Review each on its order. A screenshot alone does not confirm payment.'] },
  order_needs_review: { one: ['Order needs review', 'An order is flagged for staff review. Open it to see why.'], many: (n) => [`${n} orders need review`, 'Orders are flagged for staff review. Filter the order list by "needs review".'] },
  system_error: { one: ['A critical error was recorded', 'Open Errors in the admin for details. This notice never shows the error text.'], many: (n) => [`${n} critical error notices`, 'Open Errors in the admin for details.'] },
  restock: { one: ['Back-in-stock email ready', 'A piece shoppers asked about is back. Check the draft and send it.'], many: (n) => [`${n} back-in-stock emails ready`, 'Check the drafts and send them.'] },
  'restock:auto': { one: ['A back-in-stock email will send soon', 'It sends by itself after the waiting time. To change or stop it, open the draft before then.'], many: (n) => [`${n} back-in-stock emails will send soon`, 'They send by themselves after the waiting time. To change or stop one, open its draft before then.'] },
  approval_requested: { one: ['Approval needed', 'A staff member asked to change their sign-in email address. Another Super Administrator must review it in My Approvals.'], many: (n) => [`${n} approvals need review`, 'Staff requests are waiting in My Approvals.'] },
  'email_delivery_failed:recipient': { one: ['An email could not be delivered', 'The mail provider rejected a customer email (for example a wrong address). Check the email outbox.'], many: (n) => [`${n} emails could not be delivered`, 'The mail provider rejected these emails. Check the email outbox.'] },
  'email_delivery_failed:setup': { one: ['Emails are not going out', 'Email is not set up or the provider rejected the settings. Fix Email settings: held emails send by themselves within about 15 minutes (they wait up to 7 days).'], many: (n) => [`Emails are not going out (${n} affected)`, 'Email is not set up or the provider rejected the settings. Fix Email settings: held emails send by themselves within about 15 minutes (they wait up to 7 days).'] },
  'email_delivery_failed:provider': { one: ['An email could not be delivered', 'The mail provider kept failing after retries. Check the email outbox.'], many: (n) => [`The mail provider is failing (${n} emails affected)`, 'These emails kept failing after retries. Check the provider status and the email outbox.'] },
  'email_delivery_failed:unclear': { one: ['An email may or may not have been delivered', 'The provider did not give a clear answer. Check the provider log before resending.'], many: (n) => [`${n} emails with an unclear result`, 'The provider did not give clear answers. Check the provider log before resending.'] },
}
export const isType = (t: unknown): t is NotificationType => typeof t === 'string' && Object.prototype.hasOwnProperty.call(TYPES, t)

export type Notification = { id: string | number; type: NotificationType; dedupeKey: string; orderId?: string | number | null; orderNumber?: string | null; meta?: Record<string, string> | null; createdAt: string; count: number; groupKey?: string | null; closed?: boolean; lastEventAt: string; seen?: string[] }
export type NewNotification = { type: NotificationType; dedupeKey: string; orderId?: string | number | null; orderNumber?: string | null; meta?: Record<string, string>; groupKey?: string | null; count?: number; /** event time (ISO); the store uses it for createdAt/lastEventAt when it can */ at?: string }
export type PageQuery = { types: NotificationType[]; type?: NotificationType; excludeIds?: string[]; page: number; limit: number }

export interface NotifyStore {
  insertIfAbsent(n: NewNotification, ctx?: unknown): Promise<{ created: boolean }>
  /** Newest row of this group that is still open (not closed by a read) and was created at or after `since`. */
  findOpenGroup(groupKey: string, since: Date, ctx?: unknown): Promise<Notification | null>
  latest(type: NotificationType, ctx?: unknown): Promise<Notification | null>
  recentCount(type: NotificationType, since: Date, ctx?: unknown): Promise<number>
  /** Adds one event to a row: count + 1, lastEventAt = at, remembers the event key (bounded). */
  bump(id: string | number, eventKey: string, at: Date, ctx?: unknown): Promise<void>
  /** Marks a group row closed so the next event starts a fresh row. */
  closeGroup(id: string | number): Promise<void>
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
export function describe(n: Pick<Notification, 'type' | 'meta'> & { count?: number }) {
  const key = n.type === 'email_delivery_failed' ? `email_delivery_failed:${n.meta?.cause ?? 'provider'}` : n.meta?.cause ? `${n.type}:${n.meta.cause}` : n.type
  const t = TEXT[key] ?? TEXT[n.type] ?? TEXT['email_delivery_failed:provider']
  const [title, message] = (n.count ?? 1) > 1 ? t.many(n.count!) : t.one
  return { title, message, label: TYPES[n.type].label }
}

export function viewer(user: unknown): { id: string; types: NotificationType[] } {
  const who = staffIdentity(user)
  if (!who) throw new NotifyError(401, 'STAFF_ONLY') // visitors, shoppers, inactive or role-less staff
  const types = (Object.keys(TYPES) as NotificationType[]).filter((t) => can(user, TYPES[t].permission))
  if (!types.length) throw new NotifyError(403, 'FORBIDDEN')
  return { id: String(who.id), types }
}

/** Idempotent and flood-controlled. Called from hooks and the outbox runner.
 *  - same event key twice => nothing;
 *  - grouped type: an open row of the same group created within the window gets count + 1 instead of a new row;
 *  - over the per-type cap in 24 h: the newest row's count is raised instead of adding rows. */
export async function notify(store: NotifyStore, n: NewNotification, ctx?: unknown, now: Date = new Date()) {
  if (!isType(n.type) || !n.dedupeKey) throw new NotifyError(400, 'INVALID_NOTIFICATION')
  const meta: Record<string, string> = {}
  for (const [k, v] of Object.entries(n.meta ?? {})) if (/^[a-z]{1,20}$/i.test(k)) meta[k] = String(v).slice(0, 40)
  const groupKey = TYPES[n.type].grouped ? (n.groupKey ?? (meta.cause ? `${n.type}:${meta.cause}` : n.type)) : null
  // Bad-recipient failures are about one order each, so they are not merged.
  const single = n.type === 'email_delivery_failed' && meta.cause === 'recipient'
  if (groupKey && !single) {
    const open = await store.findOpenGroup(groupKey, new Date(now.getTime() - GROUP_WINDOW_MS), ctx)
    if (open) {
      if (open.dedupeKey === n.dedupeKey || open.seen?.includes(n.dedupeKey)) return { created: false } // replay of an event already counted
      await store.bump(open.id, n.dedupeKey, now, ctx)
      return { created: false, grouped: true }
    }
  }
  if (await store.recentCount(n.type, new Date(now.getTime() - 24 * HOUR), ctx) >= UNREAD_CAP) {
    const newest = await store.latest(n.type, ctx)
    if (newest && newest.dedupeKey !== n.dedupeKey && !newest.seen?.includes(n.dedupeKey)) { await store.bump(newest.id, n.dedupeKey, now, ctx); return { created: false, grouped: true } }
  }
  const r = await store.insertIfAbsent({ ...n, meta, groupKey: single ? null : groupKey, at: now.toISOString() }, ctx)
  return { ...r, grouped: false }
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
  // Summary line for individual types with a pile of unread items (a count only; the rows themselves stay separate).
  const summary: { type: NotificationType; label: string; unread: number }[] = []
  if (!type && page === 1) {
    const readAll = excludeIds ?? await store.readIds(v.id, 2000)
    for (const t of v.types) {
      const above = TYPES[t].summaryAbove
      if (!above) continue
      const unread = (await store.page({ types: [t], excludeIds: readAll, page: 1, limit: 1 })).totalDocs
      if (unread > above) summary.push({ type: t, label: TYPES[t].label, unread })
    }
  }
  return { page, limit, totalDocs: res.totalDocs, totalPages: res.totalPages, unreadTotal, summary, docs: res.docs.map((d) => ({ id: d.id, type: d.type, orderId: d.orderId ?? null, orderNumber: d.orderNumber ?? null, createdAt: d.createdAt, lastEventAt: d.lastEventAt ?? d.createdAt, count: d.count ?? 1, read: read.has(String(d.id)), ...describe(d) })) }
}

const ID = /^[0-9]{1,15}$/
async function visibleOrThrow(store: NotifyStore, v: ReturnType<typeof viewer>, rawId: unknown) {
  if (typeof rawId !== 'string' && typeof rawId !== 'number') throw new NotifyError(400, 'INVALID_ID')
  const id = String(rawId)
  if (!ID.test(id)) throw new NotifyError(400, 'INVALID_ID')
  const n = await store.get(id)
  // Not found and not-permitted look the same, so restricted notifications are not revealed.
  if (!n || !v.types.includes(n.type)) throw new NotifyError(404, 'NOT_FOUND')
  return { id, n }
}
export async function setRead(store: NotifyStore, user: unknown, rawId: unknown, read: boolean) {
  const v = viewer(user)
  const { id, n } = await visibleOrThrow(store, v, rawId)
  await store.setRead(v.id, id, read) // only this staff member's own row
  if (read && n.groupKey) await store.closeGroup(n.id) // seen: the next event starts a fresh row, so it cannot hide in a read group
  return { id, read }
}
/** Marks the caller's own unread, visible notifications as read. Scoped to what they can see; capped per call. */
export async function markAllRead(store: NotifyStore, user: unknown, type?: string) {
  const v = viewer(user)
  if (type && (!isType(type) || !v.types.includes(type))) throw new NotifyError(400, 'INVALID_TYPE')
  const res = await store.page({ types: v.types, type: type as NotificationType | undefined, excludeIds: await store.readIds(v.id, 2000), page: 1, limit: 200 })
  for (const n of res.docs) { await store.setRead(v.id, String(n.id), true); if (n.groupKey) await store.closeGroup(n.id) }
  return { marked: res.docs.length, more: res.totalDocs > res.docs.length }
}

export const RETENTION_DAYS = 90
export const purgeOld = (store: NotifyStore, now = new Date(), days = RETENTION_DAYS) => store.purgeBefore(new Date(now.getTime() - days * 86_400_000))
