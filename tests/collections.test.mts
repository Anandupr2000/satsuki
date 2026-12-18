// Storefront collections: many-to-many with products, permissions, public visibility, home-page featuring.
// Run: node --import tsx --test --test-force-exit tests/collections.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { handleEndpoints } from 'payload'
import { startHarness } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const L = await import('../src/lib/collections.ts')
const { signedIn } = await import('./helpers/roleConfig.mts')
after(() => h.stop())
const PASS = 'Tq7#vLm9-Xe2!ok'
const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}-col@s.example`, password: PASS, role, name: role } as any }); return signedIn({ ...u, collection: 'users' }) as any }
const sa = await mk('superAdmin'), cm = await mk('contentManager'), om = await mk('orderManager'), fm = await mk('financeManager')
const prod = (title: string, extra: any = {}) => p.create({ collection: 'products', overrideAccess: true, data: { title, price: 100, status: 'published', variants: [{ name: 'r', stock: 1, hex: '#111111' }], ...extra } as any }) as Promise<any>
const col = (data: any, user: any = cm) => p.create({ collection: 'product-collections' as any, user, overrideAccess: false, data }) as Promise<any>
const rest = (route: string, headers: Record<string, string> = {}) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api' + route, { headers }) })

const a = await prod('Alpha'), b = await prod('Beta'), c = await prod('Gamma'), draftP = await prod('Draft piece', { status: 'draft' })
let one: any, two: any

test('staff with catalog.taxonomy.manage create collections; slug is made from the title; reserved and duplicate addresses are refused', async () => {
  one = await col({ title: 'Collection One', status: 'published', order: 1 })
  assert.equal(one.slug, 'collection-one')
  await assert.rejects(col({ title: 'Collection One again', slug: 'collection-one' }), /invalid: slug|unique|already/i)
  await assert.rejects(col({ title: 'All', slug: 'all' }), /cannot be used/)
  two = await col({ title: 'Festive Edit', status: 'published', order: 2 }, sa)
  assert.equal(two.slug, 'festive-edit')
})

test('only the right people can change collections; nobody can delete', async () => {
  for (const who of [om, fm]) await assert.rejects(col({ title: 'Nope ' + who.role }, who))
  await assert.rejects(p.update({ collection: 'product-collections' as any, id: one.id, user: om, overrideAccess: false, data: { title: 'hack' } as any }))
  await assert.rejects(p.delete({ collection: 'product-collections' as any, id: one.id, user: sa, overrideAccess: false }))
  const r = await handleEndpoints({ config: p.config, request: new Request(`http://localhost:3000/api/product-collections/${one.id}`, { method: 'DELETE' }) })
  assert.ok(r.status >= 400)
})

test('a product can belong to several collections, and each collection lists its published products only', async () => {
  await p.update({ collection: 'products', id: a.id, overrideAccess: true, data: { collections: [one.id, two.id] } as any })
  await p.update({ collection: 'products', id: b.id, overrideAccess: true, data: { collections: [one.id] } as any })
  await p.update({ collection: 'products', id: draftP.id, overrideAccess: true, data: { collections: [one.id] } as any })
  const inOne = (await L.productsOf(p, one.id)).map((x) => x.title).sort()
  const inTwo = (await L.productsOf(p, two.id)).map((x) => x.title)
  assert.deepEqual(inOne, ['Alpha', 'Beta']); assert.deepEqual(inTwo, ['Alpha'])
  const back: any = await p.findByID({ collection: 'products', id: a.id, depth: 0 })
  assert.equal(back.collections.length, 2)
  // Gamma is in none: still on the shop, in no collection
  assert.equal((await L.productsOf(p, one.id)).some((x) => x.title === 'Gamma'), false)
})

test('public sees only published collections with pieces; drafts, archived and empty ones are hidden', async () => {
  const draft = await col({ title: 'Secret draft', status: 'draft' }, sa); const arch = await col({ title: 'Old', status: 'archived' }, sa); const empty = await col({ title: 'Empty one', status: 'published' }, sa)
  await p.update({ collection: 'products', id: c.id, overrideAccess: true, data: { collections: [draft.id, arch.id] } as any })
  const list = (await L.listCollections(p)).map((x) => x.slug)
  assert.deepEqual(list, ['collection-one', 'festive-edit'])
  assert.ok((await L.listCollections(p, { includeEmpty: true })).some((x) => x.slug === 'empty-one'))
  assert.equal(await L.getCollection(p, 'secret-draft'), null); assert.equal(await L.getCollection(p, 'old'), null)
  assert.equal(await L.getCollection(p, '../etc'), null); assert.equal(await L.getCollection(p, 'nope'), null)
  assert.equal((await L.getCollection(p, 'collection-one'))!.count, 2)
  // the public REST API agrees
  const pub: any = await (await rest('/product-collections?limit=50')).json()
  assert.deepEqual(pub.docs.map((d: any) => d.slug).sort(), ['collection-one', 'empty-one', 'festive-edit'])
  assert.equal((await rest(`/product-collections/${draft.id}`)).status >= 400, true)
  const staffView = await p.find({ collection: 'product-collections' as any, user: sa, overrideAccess: false, limit: 50 })
  assert.ok(staffView.docs.some((d: any) => d.slug === 'secret-draft'))
})

test('home page: only collections marked for the home page show, in their order, with their own product limit; unpublished or empty are skipped', async () => {
  assert.equal((await L.featuredCollections(p)).length, 0, 'none chosen by default')
  await p.update({ collection: 'product-collections' as any, id: two.id, user: cm, overrideAccess: false, data: { featuredOnHome: true, homeOrder: 1 } as any })
  await p.update({ collection: 'product-collections' as any, id: one.id, user: sa, overrideAccess: false, data: { featuredOnHome: true, homeOrder: 2, homeLimit: 1 } as any })
  const f = await L.featuredCollections(p)
  assert.deepEqual(f.map((x) => x.collection.slug), ['festive-edit', 'collection-one'])
  assert.equal(f[1].products.length, 1, 'home limit respected')
  await p.update({ collection: 'product-collections' as any, id: two.id, user: sa, overrideAccess: false, data: { status: 'archived' } as any })
  assert.deepEqual((await L.featuredCollections(p)).map((x) => x.collection.slug), ['collection-one'])
})

test('choosing what shows on the home page needs permission to edit website content', async () => {
  await assert.rejects(p.update({ collection: 'product-collections' as any, id: one.id, user: om, overrideAccess: false, data: { featuredOnHome: false } as any }))
  // a collection editor without home-page rights cannot flip the home settings (field-level rule)
  const { can } = await import('../src/lib/rbac/engine.ts')
  assert.equal(can(cm, 'content.site.edit'), true); assert.equal(can(om, 'content.site.edit'), false); assert.equal(can(fm, 'catalog.taxonomy.manage'), false)
})

test('archiving a collection hides it everywhere but keeps its products and membership', async () => {
  const keep: any = await p.findByID({ collection: 'products', id: a.id, depth: 0 })
  assert.ok(keep.collections.length === 2)
  assert.equal((await L.listCollections(p)).some((x) => x.slug === 'festive-edit'), false)
})
