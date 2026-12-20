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
