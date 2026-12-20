// Drafts and versions: a pending draft never reaches shoppers, publishing keeps live stock, sales do not create versions.
// Run: node --import tsx --test --test-force-exit tests/drafts.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { startHarness } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const { reserveAndCreateOrder } = await import('../src/lib/inventory.ts')
after(() => h.stop())
const PASS = 'Tq7#vLm9-Xe2!ok'
const sa: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: 'sa-drafts@s.example', password: PASS, role: 'superAdmin', name: 'SA', active: true } as any, overrideAccess: true } as any)
const media: any = await p.create({ collection: 'media', data: { alt: 'x' }, filePath: resolve('public/satsuki-logo.png') } as any)
const live = (id: any) => p.find({ collection: 'products', where: { id: { equals: id } }, limit: 1, depth: 0 }).then((r: any) => r.docs[0])

test('a draft over a published product stays hidden from shoppers; publishing it makes it live', async () => {
  const prod: any = await p.create({ collection: 'products', overrideAccess: true, data: { title: 'Live title', price: 100, stock: 5, status: 'published', images: [media.id] } as any })
  assert.equal((await live(prod.id))._status, 'published')
  await p.update({ collection: 'products', id: prod.id, user: sa, overrideAccess: true, draft: true, data: { title: 'Draft title' } as any })
  assert.equal((await live(prod.id)).title, 'Live title')
  assert.equal(((await p.findByID({ collection: 'products', id: prod.id, draft: true, depth: 0 })) as any).title, 'Draft title')
  await p.update({ collection: 'products', id: prod.id, user: sa, overrideAccess: true, data: { _status: 'published', images: [media.id] } as any, draft: false })
  assert.equal((await live(prod.id)).title, 'Draft title')
})

test('a product that was never published is not in the shop', async () => {
  const d: any = await p.create({ collection: 'products', overrideAccess: true, data: { title: 'Never live', price: 100, stock: 1, status: 'draft', images: [media.id] } as any })
  assert.equal(d.status, 'draft')
  assert.equal(d._status, 'draft')
})

test('publishing a draft keeps the stock that sales changed meanwhile, but honours a deliberate stock change', async () => {
  const prod: any = await p.create({ collection: 'products', overrideAccess: true, data: { title: 'Stocky', price: 100, stock: 5, status: 'published', images: [media.id] } as any })
  await p.update({ collection: 'products', id: prod.id, user: sa, overrideAccess: true, draft: true, data: { title: 'Stocky edited', stock: 5 } as any })
  const r: any = await reserveAndCreateOrder(p, [{ id: prod.id, variantId: 'base', quantity: 2 }], (items: any, total: number) => ({ orderNumber: 'T-' + Math.random().toString(36).slice(2, 9), customerName: 'x', customerEmail: 'x@y.example', items, total, accessToken: 'tok' + Math.random().toString(36).slice(2) } as any))
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal((await live(prod.id)).stock, 3)
  const draft: any = await p.findByID({ collection: 'products', id: prod.id, draft: true, depth: 0 })
  assert.equal(draft.stock, 5) // the snapshot is stale, as expected
  await p.update({ collection: 'products', id: prod.id, user: sa, overrideAccess: true, draft: false, data: { ...draft, _status: 'published', images: [media.id] } as any })
  const after1: any = await live(prod.id)
  assert.equal(after1.title, 'Stocky edited')
  assert.equal(after1.stock, 3) // live stock wins
  await p.update({ collection: 'products', id: prod.id, user: sa, overrideAccess: true, draft: false, data: { stock: 10, _status: 'published', images: [media.id] } as any })
  assert.equal((await live(prod.id)).stock, 10) // a deliberate change is kept
})

test('a sale does not create a version of the product', async () => {
  const prod: any = await p.create({ collection: 'products', overrideAccess: true, data: { title: 'Versions', price: 100, stock: 5, status: 'published', images: [media.id] } as any })
  const count = async () => (await p.findVersions({ collection: 'products', where: { parent: { equals: prod.id } }, limit: 100, depth: 0 })).totalDocs
  const before = await count()
  await reserveAndCreateOrder(p, [{ id: prod.id, variantId: 'base', quantity: 1 }], (items: any, total: number) => ({ orderNumber: 'T-' + Math.random().toString(36).slice(2, 9), customerName: 'x', customerEmail: 'x@y.example', items, total, accessToken: 'tok' + Math.random().toString(36).slice(2) } as any))
  assert.equal(await count(), before)
  assert.equal((await live(prod.id)).stock, 4)
})
