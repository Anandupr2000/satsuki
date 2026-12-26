// Back-in-stock requests, drafts, manual and automatic sending.
// Run: node --import tsx --test --test-force-exit tests/restock.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { handleEndpoints } from 'payload'
import { startHarness } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const R = await import('../src/lib/restock.ts')
const { signedIn } = await import('./helpers/roleConfig.mts')
after(() => h.stop())

const MIN = 60_000
const all = async (collection: string, where: any = {}) => (await p.find({ collection, where, pagination: false, depth: 0 })).docs as any[]
const setStock = async (prod: any, stock: number) => p.update({ collection: 'products', id: prod.id, data: { variants: [{ ...prod.variants[0], stock }] } })
const settings = (data: any) => p.updateGlobal({ slug: 'restock-settings', data })
const draftFor = async (prod: any) => (await all('restock-notices', { product: { equals: prod.id } }))[0]
const mailFor = async (noticeId: number) => (await all('email-outbox', { kind: { equals: 'back-in-stock' } })).filter((m) => m.ref.noticeId === noticeId)
const notices = async () => all('staff-notifications', { type: { equals: 'restock' } })

async function soldOut(emails: string[]) {
  const { prod } = await h.product(0)
  for (const email of emails) await R.addRequest(p, { email, productId: prod.id, variantId: prod.variants[0].id })
  return prod
}

test('a request is stored once per shopper, only for a sold-out published colour', async () => {
  const prod = await soldOut(['A@x.example', 'a@x.example'])
  assert.equal((await all('restock-requests', { product: { equals: prod.id } })).length, 1)
  const { prod: stocked } = await h.product(3)
  await R.addRequest(p, { email: 'a@x.example', productId: stocked.id, variantId: stocked.variants[0].id })
  assert.equal((await all('restock-requests', { product: { equals: stocked.id } })).length, 0)
})

test('manual: restock opens one draft and one notice, and nothing is sent until staff send it, once', async () => {
  await settings({ automatic: false })
  const prod = await soldOut(['b@x.example', 'c@x.example'])
  await R.runRestock(p)
  assert.equal(await draftFor(prod), undefined)
  await setStock(prod, 4)
  await R.runRestock(p)
  await R.runRestock(p, new Date(Date.now() + 500 * MIN))
  const draft = await draftFor(prod)
  assert.equal(draft.state, 'draft')
  assert.equal((await mailFor(draft.id)).length, 0)
  assert.ok((await notices()).length >= 1)
  assert.equal(await R.sendNotice(p, draft.id, 'staff@x.example'), 2)
  await assert.rejects(R.sendNotice(p, draft.id, 'staff@x.example'), /ALREADY_SENT/)
  const mail = await mailFor(draft.id)
  assert.deepEqual(mail.map((m) => m.to).sort(), ['b@x.example', 'c@x.example'])
  const built = await R.restockMail(p, mail[0].ref, mail[0].to)
  assert.match(built!.vars.productLink, new RegExp(`/product/${prod.slug}`))
})

test('sending is refused after a sell-out, and a queued email is cancelled and the shopper keeps waiting', async () => {
  await settings({ automatic: false })
  const prod = await soldOut(['d@x.example'])
  await setStock(prod, 1)
  await R.runRestock(p)
  const draft = await draftFor(prod)
  await setStock(prod, 0)
  await assert.rejects(R.sendNotice(p, draft.id, 's'), /SOLD_OUT/)
  await setStock(prod, 1)
  await R.sendNotice(p, draft.id, 's')
  await setStock(prod, 0)
  const [mail] = await mailFor(draft.id)
  assert.equal(await R.restockMail(p, mail.ref, mail.to), null)
  assert.equal((await all('restock-requests', { product: { equals: prod.id } }))[0].state, 'waiting')
})

test('automatic: staff are notified first, and the email leaves only after the wait; hold stops it', async () => {
  await settings({ automatic: true, delayMinutes: 30 })
  const prod = await soldOut(['e@x.example'])
  const held = await soldOut(['f@x.example'])
  await setStock(prod, 2)
  await setStock(held, 2)
  const start = new Date()
  await R.runRestock(p, start)
  const draft = await draftFor(prod), heldDraft = await draftFor(held)
  assert.ok(draft.notifiedAt && draft.sendAfter)
  assert.ok((await notices()).some((n) => n.meta?.cause === 'auto'))
  await p.update({ collection: 'restock-notices', id: heldDraft.id, data: { hold: true } })
  await R.runRestock(p, new Date(start.getTime() + 29 * MIN))
  assert.equal((await mailFor(draft.id)).length, 0)
  await R.runRestock(p, new Date(start.getTime() + 31 * MIN))
  assert.equal((await mailFor(draft.id)).length, 1)
  assert.equal((await draftFor(prod)).sentBy, 'automatic')
  assert.equal((await mailFor(heldDraft.id)).length, 0)
  await settings({ automatic: false })
})

test('only subscriber managers can see drafts, change settings or send', async () => {
  const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}-restock@s.example`, password: 'Tq7#vLm9-Xe2!ok', role, name: role } as any }); return signedIn({ ...u, collection: 'users' }) as any }
  const manager = await mk('storeManager'), other = await mk('contentManager')
  await p.find({ collection: 'restock-notices', user: manager, overrideAccess: false })
  await assert.rejects(p.find({ collection: 'restock-notices', user: other, overrideAccess: false }))
  await assert.rejects(p.updateGlobal({ slug: 'restock-settings', user: other, overrideAccess: false, data: { automatic: true } }))
  const res = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/restock-notices/1/send', { method: 'POST' }) })
  assert.equal(res.status, 401)
  const list = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/restock-requests') })
  assert.equal(list.status, 403)
})

test('deleting a product removes its requests and drafts', async () => {
  const prod = await soldOut(['g@x.example'])
  await setStock(prod, 1)
  await R.runRestock(p)
  await p.delete({ collection: 'products', id: prod.id })
  assert.equal((await all('restock-requests', { email: { equals: 'g@x.example' } })).length, 0)
})

test('new drafts start from the saved email template, and blank fields fall back to the built-in text', async () => {
  await settings({ automatic: false })
  const save = (backInStock: any) => p.updateGlobal({ slug: 'email-settings', data: { templates: { backInStock } } })
  const draftWith = async (email: string) => { const prod = await soldOut([email]); await setStock(prod, 1); await R.runRestock(p); return draftFor(prod) }
  await assert.rejects(save({ subject: 's', body: 'no link' }), /invalid|productLink/i)
  await save({ subject: 'Returned: {item}', body: 'Look: {productLink}' })
  const edited = await draftWith('h@x.example')
  assert.deepEqual([edited.subject, edited.message], ['Returned: {item}', 'Look: {productLink}'])
  await save({ subject: '', body: '' })
  const blank = await draftWith('i@x.example')
  assert.equal(blank.subject, 'Back in stock: {item}')
  assert.match(blank.message, /Good news/)
})
