// Idempotent: creates the "Collection One" collection and puts every product that is in no collection into it.
// Adds records only (never edits or deletes anything else). Run: npx payload run src/scripts/seed-collection-one.ts
import { getPayload } from 'payload'
import config from '../payload.config'

const payload = await getPayload({ config })
const existing = await payload.find({ collection: 'product-collections' as any, where: { slug: { equals: 'collection-one' } } as any, limit: 1, overrideAccess: true })
const col: any = existing.docs[0] ?? (await payload.create({ collection: 'product-collections' as any, overrideAccess: true, data: { title: 'Collection One', slug: 'collection-one', status: 'published', order: 1, featuredOnHome: true, homeOrder: 1, homeLimit: 8, intro: 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.' } as any }))
const products = await payload.find({ collection: 'products', pagination: false, limit: 1000, depth: 0, overrideAccess: true })
let added = 0
for (const p of products.docs as any[]) {
  const have = (p.collections ?? []).map((c: any) => (typeof c === 'object' ? c.id : c))
  if (have.length) continue
  await payload.update({ collection: 'products', id: p.id, overrideAccess: true, depth: 0, data: { collections: [col.id] } as any })
  added++
}
console.log(`Collection One ready (id ${col.id}); ${added} product(s) added`)
process.exit(0)
