// Back-in-stock requests, drafts and sending. Server only; callers check permissions.
import { createHash } from 'node:crypto'
import { getVariants } from './variants'
import { getTemplates } from './email'
import { EMAIL_DEFAULTS } from './emailTemplates'
import { queueEmail } from './delivery'
import { notify } from './notify/core'
import { payloadNotify } from './notify/payloadStore'
import { siteUrl } from './orderLinks'

export const RESTOCK_PERMISSION = 'subscribers.manage' // the people who already manage shopper sign-ups
const REQUESTS = 'restock-requests' as const, NOTICES = 'restock-notices' as const

export class RestockError extends Error { constructor(public status: number, public code: string) { super(code) } }

const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)
const openKey = (productId: unknown, variantId: string) => `${productId}:${variantId}`

/** The published product and the chosen colour, or null when shoppers cannot see it. */
export async function liveVariant(payload: any, productId: unknown, variantId: string) {
  const res = await payload.find({ collection: 'products', where: { and: [{ id: { equals: Number(productId) } }, { status: { equals: 'published' } }] }, limit: 1, depth: 0 })
  const product = res.docs[0]
  if (!product) return null
  const variants = getVariants(product)
  const variant = variants.find((v) => v.id === variantId)
  return variant ? { product, variant, colour: variants.length > 1 ? variant.name : '' } : null
}

/** Records one request. Asking again after an email went out puts the same row back in the queue. */
export async function addRequest(payload: any, input: { email: string; productId: number; variantId: string }) {
  const live = await liveVariant(payload, input.productId, input.variantId)
  if (!live || live.variant.stock > 0) return
  const email = input.email.trim().toLowerCase()
  const key = createHash('sha256').update(`${openKey(live.product.id, live.variant.id)}:${email}`).digest('hex')
  const byKey = async () => (await payload.find({ collection: REQUESTS, where: { key: { equals: key } }, limit: 1, depth: 0 })).docs[0]
  const existing = await byKey()
  if (existing) {
    if (existing.state !== 'waiting') await payload.update({ collection: REQUESTS, id: existing.id, depth: 0, data: { state: 'waiting' } })
    return
  }
  try {
    await payload.create({ collection: REQUESTS, depth: 0, data: { email, product: live.product.id, variantId: live.variant.id, variantName: live.colour, key, state: 'waiting' } })
  } catch (e) {
    if (!(await byKey())) throw e // otherwise the same request arrived twice at once
  }
}

const waitingWhere = (productId: unknown, variantId: string) => ({ and: [{ product: { equals: productId } }, { variantId: { equals: variantId } }, { state: { equals: 'waiting' } }] })

export async function waitingCount(payload: any, notice: any): Promise<number> {
  return (await payload.count({ collection: REQUESTS, where: waitingWhere(idOf(notice.product), notice.variantId) })).totalDocs
}

/** Queues one email per waiting shopper. Safe to repeat: the outbox keeps one email per draft and request. */
export async function sendNotice(payload: any, noticeId: string | number, by: string): Promise<number> {
  const notice = await payload.findByID({ collection: NOTICES, id: noticeId, depth: 0 }).catch(() => null)
  if (!notice) throw new RestockError(404, 'NOT_FOUND')
  if (notice.state !== 'draft') throw new RestockError(409, 'ALREADY_SENT')
  const live = await liveVariant(payload, idOf(notice.product), notice.variantId)
  if (!live) throw new RestockError(409, 'UNPUBLISHED')
  if (live.variant.stock <= 0) throw new RestockError(409, 'SOLD_OUT')
  const { docs } = await payload.find({ collection: REQUESTS, where: waitingWhere(live.product.id, notice.variantId), pagination: false, depth: 0 })
  if (!docs.length) throw new RestockError(409, 'NOBODY_WAITING')
  for (const r of docs) {
    await queueEmail(payload, { kind: 'back-in-stock', eventId: `restock:${notice.id}:${r.id}`, to: r.email, ref: { noticeId: notice.id, requestId: r.id } })
    await payload.update({ collection: REQUESTS, id: r.id, depth: 0, data: { state: 'queued' } })
  }
  await payload.update({ collection: NOTICES, id: notice.id, depth: 0, data: { state: 'sent', sentAt: new Date().toISOString(), sentBy: by, sentCount: docs.length, sendAfter: null, openKey: `sent:${notice.id}` } })
  return docs.length
}

/**
 * One scheduler pass: open a draft for each restocked piece someone is waiting for, tell staff, and, when automatic
 * sending is on, send drafts whose waiting time after that notice has passed.
 */
export async function runRestock(payload: any, now: Date = new Date()) {
  const settings = await payload.findGlobal({ slug: 'restock-settings', depth: 0 })
  const automatic = Boolean(settings?.automatic)
  const delayMs = Math.max(5, Number(settings?.delayMinutes) || 30) * 60_000
  const summary = { drafted: 0, sent: 0 }

  const waiting = await payload.find({ collection: REQUESTS, where: { state: { equals: 'waiting' } }, pagination: false, depth: 0 })
  const groups = new Map<string, any>()
  for (const r of waiting.docs) groups.set(openKey(idOf(r.product), r.variantId), r)
  // The saved template (blank fields fall back to the built-in text) is copied into each new draft.
  const template = (await getTemplates(payload)).backInStock
  const message = template.body.includes('{productLink}') ? template.body : EMAIL_DEFAULTS.backInStock.body
  for (const [key, r] of groups) {
    const live = await liveVariant(payload, idOf(r.product), r.variantId)
    if (!live || live.variant.stock <= 0) continue
    const open = await payload.find({ collection: NOTICES, where: { openKey: { equals: key } }, limit: 1, depth: 0 })
    if (open.docs.length) continue
    await payload.create({ collection: NOTICES, depth: 0, data: { product: live.product.id, productTitle: live.product.title, variantId: r.variantId, variantName: live.colour, subject: template.subject, message, state: 'draft', openKey: key } })
    summary.drafted++
  }

  const drafts = await payload.find({ collection: NOTICES, where: { state: { equals: 'draft' } }, pagination: false, depth: 0 })
  for (const n of drafts.docs) {
    const set = (data: Record<string, unknown>) => payload.update({ collection: NOTICES, id: n.id, depth: 0, data })
    const live = await liveVariant(payload, idOf(n.product), n.variantId)
    if (!live || live.variant.stock <= 0 || !(await waitingCount(payload, n))) {
      // Sold out again: staff are told afresh, and the wait restarts, when it returns.
      if (n.notifiedAt || n.sendAfter) await set({ notifiedAt: null, sendAfter: null })
      continue
    }
    const auto = automatic && !n.hold
    if (auto ? !n.sendAfter : !n.notifiedAt) {
      // Notices of one kind inside the window merge into a single row with a count.
      await notify(payloadNotify(payload), { type: 'restock', dedupeKey: `restock:${n.id}:${now.getTime()}`, meta: auto ? { cause: 'auto' } : {} }, undefined, now)
      await set({ notifiedAt: now.toISOString(), sendAfter: auto ? new Date(now.getTime() + delayMs).toISOString() : null })
    } else if (auto && new Date(n.sendAfter) <= now) {
      await sendNotice(payload, n.id, 'automatic')
      summary.sent++
    } else if (!auto && n.sendAfter) {
      await set({ sendAfter: null }) // automatic sending was switched off, or this draft was held
    }
  }
  return summary
}

/** Built at send time by the outbox. Returns null (email cancelled) if the piece is gone again, and re-queues the shopper. */
export async function restockMail(payload: any, ref: Record<string, unknown>, to: string) {
  const notice = await payload.findByID({ collection: NOTICES, id: ref.noticeId, depth: 0 }).catch(() => null)
  const request = await payload.findByID({ collection: REQUESTS, id: ref.requestId, depth: 0 }).catch(() => null)
  if (!notice || !request || request.email !== to) return null // removed on request, or a different address
  const live = await liveVariant(payload, idOf(notice.product), notice.variantId)
  if (!live || live.variant.stock <= 0) {
    await payload.update({ collection: REQUESTS, id: request.id, depth: 0, data: { state: 'waiting' } })
    return null
  }
  const item = live.colour ? `${live.product.title} (${live.colour})` : live.product.title
  const productLink = `${siteUrl()}/product/${live.product.slug}${live.colour ? `?v=${encodeURIComponent(live.variant.id)}` : ''}`
  return { subject: String(notice.subject), body: String(notice.message), vars: { item, productLink } }
}
