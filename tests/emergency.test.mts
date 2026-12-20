import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(os.tmpdir(), 'emergency-'))
process.env.EMERGENCY_DIR = dir
delete process.env.ALERT_EMAILS
delete process.env.RESEND_API_KEY
delete process.env.EMAIL_USER

const store = await import('../src/lib/emergency/store.ts')
const { snap } = await import('../src/lib/emergency/snapshot.ts')
const alert = await import('../src/lib/emergency/alert.ts')

test('json store round-trips and appends lines', () => {
  assert.equal(store.writeJson('a.json', { x: 1 }), true)
  assert.deepEqual(store.readJson('a.json'), { x: 1 })
  store.appendLine('l.jsonl', { n: 1 }); store.appendLine('l.jsonl', { n: 2 })
  assert.deepEqual(store.readLines('l.jsonl'), [{ n: 1 }, { n: 2 }])
  store.remove('l.jsonl')
  assert.deepEqual(store.readLines('l.jsonl'), [])
})

test('snap serves the last good answer when the read fails, and rethrows when there is none', async () => {
  assert.deepEqual(await snap('t:products', async () => ({ docs: [1, 2] })), { docs: [1, 2] })
  assert.deepEqual(await snap('t:products', async () => { throw new Error('db down') }), { docs: [1, 2] })
  await assert.rejects(snap('t:never-saved', async () => { throw new Error('db down') }), /db down/)
})

test('snap never remembers null/undefined (a missing product stays missing)', async () => {
  await snap('t:missing', async () => null)
  await assert.rejects(snap('t:missing', async () => { throw new Error('db down') }), /db down/)
})

test('emergency alert skips cleanly without recipients or credentials', async () => {
  assert.match((await alert.sendEmergencyAlert('s', 't')).skipped ?? '', /no recipients/)
  alert.rememberRecipients(['Boss@Example.org', 'not-an-email'])
  assert.deepEqual(alert.emergencyRecipients(), ['boss@example.org'])
  assert.match((await alert.sendEmergencyAlert('s', 't')).skipped ?? '', /no env email credentials/)
})

test.after(() => rmSync(dir, { recursive: true, force: true }))

test('old snapshots are not served and are pruned; unpublished products are pruned', async () => {
  const { pruneEmergencyFiles } = await import('../src/lib/emergency/prune.ts')
  const { keyOf } = await import('../src/lib/emergency/snapshot.ts')
  const old = new Date(Date.now() - 8 * 86_400_000).toISOString()
  store.writeJson(keyOf('t:old'), { savedAt: old, value: { v: 1 } })
  await assert.rejects(snap('t:old', async () => { throw new Error('db down') }), /db down/) // 8 days > 7 days
  await snap('product:kept', async () => ({ id: 1 })); await snap('product:gone', async () => ({ id: 2 }))
  const payload: any = {
    find: async () => ({ docs: [{ slug: 'kept' }] }),
    findGlobal: async () => ({}), // storage settings -> local provider, so no upload
  }
  const res = await pruneEmergencyFiles(payload, { force: true })
  assert.equal(res.archived, false)
  assert.ok(res.removed >= 2)
  assert.deepEqual(await snap('product:kept', async () => { throw new Error('x') }), { id: 1 })
  await assert.rejects(snap('product:gone', async () => { throw new Error('db down') }), /db down/)
})

test('monthly archive objects older than 6 months are consolidated, then deleted', async () => {
  const { monthsToConsolidate, consolidateArchive, archiveKey, CONSOLIDATED_KEY } = await import('../src/lib/emergency/prune.ts')
  const now = new Date('2027-08-15T00:00:00Z')
  const P = 'emergency/latest-deleted-snapshot-'
  assert.equal(archiveKey(now), `${P}2027-08.json`)
  const keys = [`${P}2027-08.json`, `${P}2027-02.json`, `${P}2027-01.json`, `${P}2026-11.json`, 'emergency/other.json']
  // Aug 2027: cutoff is before Feb 2027, so Jan 2027 and Nov 2026 are due; Feb 2027 (exactly 6 months) is kept
  assert.deepEqual(monthsToConsolidate(keys, now), [`${P}2026-11.json`, `${P}2027-01.json`])

  const bucket = new Map<string, string>(keys.slice(0, 4).map((k, i) => [k, JSON.stringify({ file: 'f' + i, savedAt: `2027-0${i + 1}-01T00:00:00Z`, value: i })]))
  const client = { send: async (c: any) => {
    const n = c.constructor.name, i = c.input
    if (n === 'ListObjectsV2Command') return { Contents: [...bucket.keys()].filter((k) => k.startsWith(i.Prefix)).map((Key) => ({ Key })) }
    if (n === 'GetObjectCommand') { if (!bucket.has(i.Key)) throw Object.assign(new Error('x'), { name: 'NoSuchKey' }); return { Body: { transformToString: async () => bucket.get(i.Key)! } } }
    if (n === 'PutObjectCommand') { bucket.set(i.Key, i.Body); return {} }
    if (n === 'DeleteObjectCommand') { bucket.delete(i.Key); return {} }
    throw new Error('unexpected ' + n)
  } }
  assert.equal(await consolidateArchive(client, 'b', now), 2)
  assert.ok(bucket.has(CONSOLIDATED_KEY))
  assert.equal(JSON.parse(bucket.get(CONSOLIDATED_KEY)!).entries.length, 2)
  assert.ok(!bucket.has(`${P}2026-11.json`) && !bucket.has(`${P}2027-01.json`))
  assert.ok(bucket.has(`${P}2027-02.json`) && bucket.has(`${P}2027-08.json`))
  assert.equal(await consolidateArchive(client, 'b', now), 0) // nothing left to merge
})

test('last merge check is read from the bucket marker or consolidated file, newest wins', async () => {
  const { lastConsolidationCheck, CONSOLIDATED_KEY, CHECK_MARKER_KEY } = await import('../src/lib/emergency/prune.ts')
  const stored = new Map<string, string>()
  const client = { send: async (c: any) => {
    if (c.constructor.name !== 'GetObjectCommand') throw new Error('unexpected')
    if (!stored.has(c.input.Key)) throw Object.assign(new Error('x'), { name: 'NoSuchKey' })
    return { Body: { transformToString: async () => stored.get(c.input.Key)! } }
  } }
  assert.equal(await lastConsolidationCheck(client, 'b'), 0) // never checked
  stored.set(CONSOLIDATED_KEY, JSON.stringify({ updatedAt: '2027-06-01T00:00:00.000Z', entries: [] }))
  assert.equal(await lastConsolidationCheck(client, 'b'), Date.parse('2027-06-01T00:00:00.000Z'))
  stored.set(CHECK_MARKER_KEY, JSON.stringify({ checkedAt: '2027-08-01T00:00:00.000Z', merged: 0 })) // a check with nothing to merge
  assert.equal(await lastConsolidationCheck(client, 'b'), Date.parse('2027-08-01T00:00:00.000Z'))
  stored.set(CHECK_MARKER_KEY, JSON.stringify({ merged: 0 })) // no usable timestamp -> falls back to the consolidated file
  assert.equal(await lastConsolidationCheck(client, 'b'), Date.parse('2027-06-01T00:00:00.000Z'))
})
