import type { NewNotification, Notification, NotifyStore } from '../../src/lib/notify/core.ts'
export function memoryNotify() {
  const docs: Notification[] = []; const reads = new Set<string>(); let seq = 1; let t = Date.parse('2026-12-01T00:00:00Z')
  const store: NotifyStore & { docs: Notification[]; reads: Set<string> } = {
    docs, reads,
    async insertIfAbsent(n: NewNotification) { if (docs.some((d) => d.dedupeKey === n.dedupeKey)) return { created: false }; docs.push({ id: seq++, type: n.type, dedupeKey: n.dedupeKey, orderId: n.orderId ?? null, orderNumber: n.orderNumber ?? null, meta: n.meta ?? null, createdAt: new Date((t += 60_000)).toISOString() }); return { created: true } },
    async page(q) {
      let r = docs.filter((d) => (q.type ? d.type === q.type : q.types.includes(d.type))).filter((d) => !q.excludeIds?.includes(String(d.id))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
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
