import type { Payload, PayloadRequest } from 'payload'

/**
 * Drafts were switched on after products and collections already existed. Payload's admin lists and edit screens read the
 * latest VERSION of each document, so documents with no version row look missing. This gives every existing document one
 * version that matches what is live now. Safe to run again: documents that already have a version are skipped.
 */
export async function backfillVersions(payload: Payload, req?: Partial<PayloadRequest>): Promise<Record<string, number>> {
  const done: Record<string, number> = {}
  for (const collection of ['products', 'product-collections'] as const) {
    let n = 0
    const { docs } = await payload.find({ collection, req: req as any, depth: 0, limit: 5000, pagination: false, overrideAccess: true })
    for (const d of docs as any[]) {
      const has = await payload.findVersions({ collection, req: req as any, where: { parent: { equals: d.id } }, limit: 1, depth: 0, overrideAccess: true })
      if (has.totalDocs > 0) continue
      // Straight to the version table: this records the document as it is now, without re-validating or re-saving it.
      const { id, ...versionData } = d
      await (payload.db as any).createVersion({ collectionSlug: collection, parent: id, versionData, autosave: false, createdAt: d.createdAt, updatedAt: d.updatedAt, req, returning: false })
      n++
    }
    done[collection] = n
  }
  return done
}
