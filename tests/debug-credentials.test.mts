// TEMPORARY diagnostic (delete after use): finds the step at which a stored payment secret disappears.
// Run: node --import tsx --test --test-reporter=spec tests/debug-credentials.test.mts 2>&1 | grep DIAG
import { test, after } from 'node:test'
import { randomUUID } from 'node:crypto'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
Object.assign(process.env, { CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h as any
after(() => h.stop())
const server = await import('../src/lib/payments/server.ts')

const admin: any = { ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `admin-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role: 'admin' } })), collection: 'users' }
const save = (data: any) => p.updateGlobal({ slug: 'payment-settings', data, user: admin, overrideAccess: false })
const settings = () => p.findGlobal({ slug: 'payment-settings', depth: 0, overrideAccess: true })
const SK_A = 'sk_test_A' + rnd(), WH_A = 'whsec_A' + rnd(), SK_B = 'sk_test_B' + rnd(), WH_B = 'whsec_B' + rnd()

// What is really stored (bypasses Payload completely), and what Payload returns with secrets allowed.
async function look(label: string, id: number) {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(process.env.DATABASE_URI!.replace(/^file:/, ''), { readOnly: true })
  let raw: any
  try { raw = db.prepare('SELECT status, length(secret_key_enc) AS secret_len, length(webhook_secret_enc) AS webhook_len FROM payment_credentials WHERE id = ?').get(id) } finally { db.close() }
  const viaPayload: any = await p.findByID({ collection: 'payment-credentials', id, depth: 0, overrideAccess: true, context: { readSecrets: true } })
  let resolves = false
  try { resolves = Boolean(server.revisionSecrets(viaPayload).secretKey) } catch { resolves = false }
  console.error('DIAG ' + label + ' ' + JSON.stringify({ id, rawInDatabase: raw, payloadReturnsSecret: Boolean(viaPayload.secretKeyEnc), secretDecrypts: resolves }))
}

test('where does the secret go?', { skip: process.env.TEST_DATABASE_URI ? 'SQLite-only diagnostic' : false }, async () => {
  await save({ stripe: { test: { secretKey: SK_A, webhookSecret: WH_A } } })
  const revA = (await settings()).stripe.test.revisionId
  await look('1 after saving key A', revA)
  await save({ stripe: { test: { secretKey: SK_B, webhookSecret: WH_B } } })
  const revB = (await settings()).stripe.test.revisionId
  await look('2 revision A after saving key B (rotation)', revA)
  await look('3 revision B after saving key B', revB)
  await p.update({ collection: 'payment-credentials', id: revB, overrideAccess: true, data: { accountId: 'acct_x' } })
  await look('4 revision B after a plain update (no secrets context)', revB)
  await p.update({ collection: 'payment-credentials', id: revB, overrideAccess: true, context: { readSecrets: true }, data: { accountId: 'acct_y' } })
  await look('5 revision B after an update WITH secrets context', revB)
})
