import type { Payload, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import type { Product } from '../payload-types'
import { dropContentCacheAfterResponse } from './cache'

type Line = { id: number; variantId: string; quantity: number }
type Item = { product: number; title: string; variant: string; variantId: string; quantity: number; price: number }
type RequestContext = Partial<PayloadRequest>
export const PAID_STATES = ['paid', 'packed', 'shipped', 'delivered', 'refunded']
export function wasPaid(order: any): boolean {
  return Boolean(order.paidAt || PAID_STATES.includes(order.status) ||
    order.statusHistory?.some((entry: any) => PAID_STATES.includes(entry.status)))
}

export function mergeLines(input: unknown): Line[] | null {
  if (!Array.isArray(input) || !input.length || input.length > 100) return null
  const result = new Map<string, Line>()
  for (const row of input) {
    if (!row || !Number.isSafeInteger(row.id) || row.id < 1 || !Number.isSafeInteger(row.quantity) || row.quantity < 1) return null
    const variantId = row.variantId ?? 'base'
    if (typeof variantId !== 'string' || !variantId.trim() || variantId.length > 128) return null
    const key = row.id + ':' + variantId
    const quantity = row.quantity + (result.get(key)?.quantity ?? 0)
    if (quantity > 999999) return null
    result.set(key, { id: row.id, variantId, quantity })
  }
  return [...result.values()]
}

// B04C. PostgreSQL: correctness comes from the database, never from this process. Writers lock the rows they read-modify-write
// (`lockRows`, SELECT … FOR UPDATE, always in id order so two requests cannot deadlock), and there is NO in-process queue,
// so any number of instances behave the same. SQLite (local development) has one writer at a time, so a local queue keeps
// its transactions from overlapping; lockRows is a no-op there.
const onPostgres = () => /^postgres(ql)?:\/\//.test(process.env.DATABASE_URI || '')
const queue = globalThis as typeof globalThis & { satsukiStock?: Promise<void> }
export function withStockLock<T>(work: () => Promise<T>): Promise<T> {
  if (onPostgres()) return work()
  const task = (queue.satsukiStock ?? Promise.resolve()).then(work)
  queue.satsukiStock = task.then(() => {}, () => {})
  return task
}

/** Locks rows for the rest of the caller's transaction (PostgreSQL). Waits for any other transaction holding them. */
export async function lockRows(payload: Payload, req: RequestContext | undefined, table: string, ids: (number | string)[]) {
  if (!onPostgres() || !ids.length) return
  if (!/^[a-z_]+$/.test(table)) throw new Error('bad table')
  const tx: any = await req?.transactionID
  const db = (tx != null && (payload.db as any).sessions?.[tx]?.db) || (payload.db as any).drizzle
  if (tx != null && db === (payload.db as any).drizzle) throw new Error('lockRows: transaction session not found')
  const sorted = [...new Set(ids.map(Number))].sort((a, b) => a - b)
  await db.execute(sql`SELECT id FROM ${sql.raw(table)} WHERE id IN (${sql.join(sorted.map((i) => sql`${i}`), sql`, `)}) ORDER BY id FOR UPDATE`)
}

export function atomic<T>(payload: Payload, work: (req: RequestContext) => Promise<T>) {
  return withStockLock(async () => {
    const transactionID = await payload.db.beginTransaction()
    if (transactionID == null) throw new Error('Stock updates require database transactions')
    try {
      const result = await work({ transactionID, context: { stockHandled: true } })
      await payload.db.commitTransaction(transactionID)
      return result
    } catch (error) {
      await payload.db.rollbackTransaction(transactionID)
      throw error
    }
  })
}

function plan(products: Product[], lines: Line[], direction: -1 | 1, checkout: boolean) {
  const changed = new Map<number, Product>()
  const items: Item[] = []
  let paise = 0
  for (const line of lines) {
    const original = products.find(p => p.id === line.id)
    if (!original || (checkout && original.status !== 'published')) return null
    const p = changed.get(line.id) ?? structuredClone(original)
    const variant = p.variants?.find(v => v.id === line.variantId)
    const target = p.variants?.length ? variant : line.variantId === 'base' ? p : null
    if (!target || target.stock == null || !Number.isSafeInteger(target.stock) || target.stock + direction * line.quantity < 0) return null
    target.stock += direction * line.quantity
    changed.set(p.id, p)
    const unit = Math.round(p.price * 100)
    paise += unit * line.quantity
    if (!Number.isSafeInteger(paise) || unit < 0) return null
    items.push({ product: p.id, title: p.title, variant: variant?.name || p.colour || '',
      variantId: line.variantId, price: unit / 100, quantity: line.quantity })
  }
  return { changed, items, total: paise / 100 }
}
export const planDeduct = (products: Product[], lines: Line[], checkout = true) => plan(products, lines, -1, checkout)
export const planRestore = (products: Product[], lines: Line[]) => plan(products, lines, 1, false)

async function change(payload: Payload, req: RequestContext, lines: Line[], action: 'reserve' | 'restore' | 'retake') {
  await lockRows(payload, req, 'products', lines.map(l => l.id)) // read-modify-write of stock: nobody else may change these products meanwhile
  const { docs } = await payload.find({ collection: 'products', req, depth: 0, pagination: false,
    where: { id: { in: lines.map(l => l.id) } } })
  const result = action === 'restore' ? planRestore(docs, lines) : planDeduct(docs, lines, action === 'reserve')
  if (!result) return null
  for (const p of result.changed.values()) {
    // Straight to the database: a sale is not an edit, so it must not create a version or touch a pending draft.
    await (payload.db as any).updateOne({ collection: 'products', req, id: p.id,
      data: p.variants?.length ? { variants: p.variants } : { stock: p.stock } })
  }
  dropContentCacheAfterResponse()
  return result
}

export function reserveAndCreateOrder(payload: Payload, lines: Line[], build: (items: Item[], total: number) => any) {
  return atomic(payload, async req => {
    const valid = mergeLines(lines)
    const result = valid && await change(payload, req, valid, 'reserve')
    if (!result) return { ok: false, status: 409, message: 'An item is unavailable in the quantity selected.' } as const
    const order = await payload.create({ collection: 'orders', req, depth: 0, data: build(result.items, result.total) })
    return { ok: true, order } as const
  })
}

function originalLines(order: any) {
  return mergeLines(order.items?.map((i: any) => ({
    id: i.product?.id ?? i.product, variantId: i.variantId, quantity: i.quantity,
  })))
}
export async function restoreOrderStock(payload: Payload, order: any, req: RequestContext) {
  const lines = originalLines(order)
  if (!lines || !await change(payload, req, lines, 'restore')) throw new Error('Cannot restore the original product or colour')
}
export async function retakeStock(payload: Payload, order: any, req: RequestContext) {
  const lines = originalLines(order)
  return Boolean(lines && await change(payload, req, lines, 'retake'))
}
export function releaseOrderStock(payload: Payload, id: number,
  data: { status: 'cancelled' | 'expired' | 'payment_failed'; needsReview?: boolean }) {
  return atomic(payload, async req => {
    await lockRows(payload, req, 'orders', [id]) // two releases of one order (expiry job on two instances, cancel, webhook): only the first may restore stock
    const order: any = await payload.findByID({ collection: 'orders', id, depth: 0, req })
    if (!order.stockReserved || wasPaid(order) || order.status !== 'awaiting_payment' || !['stripe', 'upi_qr'].includes(order.paymentMethod)) return false
    await restoreOrderStock(payload, order, req)
    await payload.update({ collection: 'orders', id, req, depth: 0, context: { stockHandled: true },
      data: { ...data, stockReserved: false, stockReleasedAt: new Date().toISOString() } as any })
    return true
  })
}
