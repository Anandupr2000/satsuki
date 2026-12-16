// T38: Payload-backed NotifyStore. Local API with default access override: the RBAC decisions are made in core.ts
// (`viewer`) before any call reaches here, never from browser input.
import type { NewNotification, Notification, NotifyStore, PageQuery } from './core'

const N = 'staff-notifications', R = 'staff-notification-reads'
const toN = (d: any): Notification => ({ id: d.id, type: d.type, dedupeKey: d.dedupeKey, orderId: d.orderId ?? null, orderNumber: d.orderNumber ?? null, meta: d.meta ?? null, createdAt: d.createdAt, count: d.count ?? 1, groupKey: d.groupKey ?? null, closed: !!d.closed, lastEventAt: d.lastEventAt ?? d.createdAt, seen: Array.isArray(d.seen) ? d.seen : [] })

export function payloadNotify(payload: any): NotifyStore {
  const byKey = async (k: string, req?: any) => (await payload.find({ collection: N, where: { dedupeKey: { equals: k } }, limit: 1, depth: 0, pagination: false, ...(req ? { req } : {}) })).docs[0]
  return {
    async insertIfAbsent(n: NewNotification, ctx?: any) {
      const req = ctx?.req
      if (await byKey(n.dedupeKey, req)) return { created: false }
      try {
        await payload.create({ collection: N, depth: 0, ...(req ? { req } : {}), data: { type: n.type, dedupeKey: n.dedupeKey, orderId: n.orderId == null ? undefined : Number(n.orderId), orderNumber: n.orderNumber ?? undefined, meta: n.meta ?? {}, count: n.count ?? 1, groupKey: n.groupKey ?? undefined, closed: false, lastEventAt: new Date().toISOString(), seen: [] } })
        return { created: true }
      } catch (e) {
        if (await byKey(n.dedupeKey)) return { created: false } // created in parallel: that is the duplicate we wanted to stop
        throw e
      }
    },
    async findOpenGroup(groupKey, since, ctx?: any) {
      const r = await payload.find({ collection: N, where: { and: [{ groupKey: { equals: groupKey } }, { closed: { not_equals: true } }, { createdAt: { greater_than_equal: since.toISOString() } }] }, sort: '-createdAt', limit: 1, depth: 0, pagination: false, ...(ctx?.req ? { req: ctx.req } : {}) })
      return r.docs[0] ? toN(r.docs[0]) : null
    },
    async latest(type, ctx?: any) {
      const r = await payload.find({ collection: N, where: { type: { equals: type } }, sort: '-createdAt', limit: 1, depth: 0, pagination: false, ...(ctx?.req ? { req: ctx.req } : {}) })
      return r.docs[0] ? toN(r.docs[0]) : null
    },
    async recentCount(type, since, ctx?: any) {
      return (await payload.count({ collection: N, where: { and: [{ type: { equals: type } }, { createdAt: { greater_than_equal: since.toISOString() } }] }, ...(ctx?.req ? { req: ctx.req } : {}) })).totalDocs
    },
    // Read-modify-write. Inside the order save this runs in that transaction (SQLite serialises writes). Under heavy parallel
    // writers a count could be one short; it is a display number, never used for a decision.
    async bump(id, eventKey, at, ctx?: any) {
      const req = ctx?.req
      const cur = await payload.findByID({ collection: N, id, depth: 0, ...(req ? { req } : {}) })
      const seen = [...(Array.isArray(cur.seen) ? cur.seen : []), eventKey].slice(-100)
      await payload.update({ collection: N, id, depth: 0, ...(req ? { req } : {}), data: { count: (cur.count ?? 1) + 1, lastEventAt: at.toISOString(), seen } })
    },
    async closeGroup(id) { await payload.update({ collection: N, id, depth: 0, data: { closed: true } }) },
    async page(q: PageQuery) {
      const and: any[] = [{ type: q.type ? { equals: q.type } : { in: q.types } }]
      if (q.excludeIds?.length) and.push({ id: { not_in: q.excludeIds } })
      const r = await payload.find({ collection: N, where: { and }, sort: '-lastEventAt', page: q.page, limit: q.limit, depth: 0 })
      return { docs: r.docs.map(toN), totalDocs: r.totalDocs, totalPages: r.totalPages }
    },
    async get(id) { const d = await payload.findByID({ collection: N, id, depth: 0 }).catch(() => null); return d ? toN(d) : null },
    async readAmong(userId, ids) {
      if (!ids.length) return new Set()
      const r = await payload.find({ collection: R, where: { and: [{ userId: { equals: userId } }, { notificationId: { in: ids } }] }, limit: ids.length, pagination: false, depth: 0 })
      return new Set<string>(r.docs.map((d: any) => d.notificationId))
    },
    async readIds(userId, cap) {
      const r = await payload.find({ collection: R, where: { userId: { equals: userId } }, sort: '-readAt', limit: cap, pagination: false, depth: 0 })
      return r.docs.map((d: any) => d.notificationId)
    },
    async setRead(userId, id, read) {
      const key = `${userId}:${id}`
      if (!read) { await payload.delete({ collection: R, where: { key: { equals: key } } }); return }
      const have = await payload.find({ collection: R, where: { key: { equals: key } }, limit: 1, depth: 0, pagination: false })
      if (have.docs[0]) return
      await payload.create({ collection: R, depth: 0, data: { key, userId, notificationId: id, readAt: new Date().toISOString() } }).catch(() => undefined) // unique key: a parallel mark-read already did it
    },
    async purgeBefore(cutoff) {
      const old = await payload.find({ collection: N, where: { createdAt: { less_than: cutoff.toISOString() } }, limit: 500, pagination: false, depth: 0 })
      const ids = old.docs.map((d: any) => d.id)
      if (!ids.length) return 0
      await payload.delete({ collection: N, where: { id: { in: ids } } })
      await payload.delete({ collection: R, where: { notificationId: { in: ids.map(String) } } })
      return ids.length
    },
  }
}
