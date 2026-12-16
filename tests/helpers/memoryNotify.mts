import type { NewNotification, Notification, NotifyStore } from '../../src/lib/notify/core.ts'
export function memoryNotify() {
  const docs: Notification[] = []; const reads = new Set<string>(); let seq = 1; let t = Date.parse('2026-12-01T00:00:00Z')
  const store: NotifyStore & { docs: Notification[]; reads: Set<string>; clock: { now: number } } = {
    docs, reads, clock: { now: t },
    async insertIfAbsent(n: NewNotification) {
      if (docs.some((d) => d.dedupeKey === n.dedupeKey)) return { created: false }
      const at = n.at ?? new Date((t += 60_000)).toISOString()
      docs.push({ id: seq++, type: n.type, dedupeKey: n.dedupeKey, orderId: n.orderId ?? null, orderNumber: n.orderNumber ?? null, meta: n.meta ?? null, createdAt: at, lastEventAt: at, count: n.count ?? 1, groupKey: n.groupKey ?? null, closed: false, seen: [] })
      return { created: true }
    },
    async findOpenGroup(k, since) { return [...docs].reverse().find((d) => d.groupKey === k && !d.closed && new Date(d.createdAt) >= since) ?? null },
    async latest(type) { return [...docs].reverse().find((d) => d.type === type) ?? null },
    async recentCount(type, since) { return docs.filter((d) => d.type === type && new Date(d.createdAt) >= since).length },
    async bump(id, key, at) { const d = docs.find((x) => x.id === id)!; d.count += 1; d.lastEventAt = at.toISOString(); d.seen = [...(d.seen ?? []), key] },
    async closeGroup(id) { docs.find((x) => x.id === id)!.closed = true },
    async page(q) {
      let r = docs.filter((d) => (q.type ? d.type === q.type : q.types.includes(d.type))).filter((d) => !q.excludeIds?.includes(String(d.id))).sort((a, b) => b.lastEventAt.localeCompare(a.lastEventAt))
      const totalDocs = r.length; r = r.slice((q.page - 1) * q.limit, q.page * q.limit)
      return { docs: r, totalDocs, totalPages: Math.max(1, Math.ceil(totalDocs / q.limit)) }
    },
    async get(id) { return docs.find((d) => String(d.id) === id) ?? null },
    async readAmong(u, ids) { return new Set(ids.filter((i) => reads.has(`${u}:${i}`))) },
    async readIds(u) { return [...reads].filter((k) => k.startsWith(u + ':')).map((k) => k.split(':')[1]) },
    async setRead(u, id, read) { read ? reads.add(`${u}:${id}`) : reads.delete(`${u}:${id}`) },
    async purgeBefore(c) { const keep = docs.filter((d) => new Date(d.createdAt) >= c); const n = docs.length - keep.length; docs.length = 0; docs.push(...keep); return n },
  }
  return store
}
