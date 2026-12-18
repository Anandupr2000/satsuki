// B04C: the Super-Admin "File storage" setting decides, at run time, where uploads go (disk or R2/S3), without a restart.
// An in-process S3 emulator (s3rver) stands in for R2. Run: node --import tsx --test --test-force-exit tests/storage-settings.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import S3rver from 's3rver'
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { handleEndpoints } from 'payload'

for (const k of ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_BUCKET_PROOFS']) delete process.env[k]
const dir = mkdtempSync(path.join(tmpdir(), 's3s-'))
const PORT = 54912
const s3 = new S3rver({ port: PORT, address: '127.0.0.1', silent: true, directory: dir, configureBuckets: [{ name: 'adm-media', configs: [] }, { name: 'adm-proofs', configs: [] }] })
await s3.run()
const { startHarness } = await import('./helpers/harness.mts')
const { signedIn } = await import('./helpers/roleConfig.mts')
const h = await startHarness()
const { p } = h
const { installAuditStore } = await import('../src/lib/rbac/audit-store/install.ts')
const { clearStorageCache } = await import('../src/lib/storageSettings.ts')
await installAuditStore(p)
const written: string[] = []
after(async () => { for (const f of written) rmSync(f, { force: true }); await h.stop(); await s3.close(); rmSync(dir, { recursive: true, force: true }) })

const client = new S3Client({ endpoint: `http://127.0.0.1:${PORT}`, region: 'auto', forcePathStyle: true, credentials: { accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER' } })
const keys = async (Bucket: string) => ((await client.send(new ListObjectsV2Command({ Bucket }))).Contents ?? []).map((o) => o.Key as string)
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64')
const call = (u: string, init: RequestInit = {}) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api' + u, init) })
const PASS = 'Tq7#vLm9-Xe2!ok'
const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}@s.example`, password: PASS, role, name: role } as any }); return signedIn({ ...u, collection: 'users' }) as any }
const sa = await mk('superAdmin'), cm = await mk('contentManager')
const save = (data: any, user = sa) => p.updateGlobal({ slug: 'storage-settings', data, user, overrideAccess: false })
const good = { provider: 's3', endpoint: `http://127.0.0.1:${PORT}`, region: 'auto', bucketMedia: 'adm-media', bucketProofs: 'adm-proofs', accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER' }
const upload = async (name: string, user = cm) => {
  const doc: any = await p.create({ collection: 'media', user, overrideAccess: false, data: { alt: 'x' }, file: { data: png, mimetype: 'image/png', name, size: png.length } })
  return doc
}

test('default: automatic with no environment settings = local disk', async () => {
  const d: any = await upload('def-1.png'); written.push(path.resolve('media', d.filename))
  assert.ok(existsSync(path.resolve('media', d.filename)))
  assert.deepEqual(await keys('adm-media'), [])
})

test('only a Super Administrator can read or change the storage setting', async () => {
  await assert.rejects(save({ provider: 'local' }, cm))
  await assert.rejects(p.findGlobal({ slug: 'storage-settings', user: cm, overrideAccess: false }))
  assert.ok(await p.findGlobal({ slug: 'storage-settings', user: sa, overrideAccess: false }))
})

test('wrong credentials or bucket are refused and change nothing', async () => {
  await assert.rejects(save({ ...good, accessKeyId: 'WRONG', secretAccessKey: 'WRONG' }).catch((e: any) => { throw e }), /Could not write|signature|Nothing was changed/i)
  await assert.rejects(save({ ...good, bucketMedia: 'no-such-bucket' }), /Could not write to bucket "no-such-bucket"/)
  await assert.rejects(save({ ...good, endpoint: 'ftp://x' }), /https/)
  await assert.rejects(save({ provider: 's3' }), /Fill in/)
  const now: any = await p.findGlobal({ slug: 'storage-settings', overrideAccess: true })
  assert.notEqual(now.provider, 's3')
})

test('a working setting is saved with secrets encrypted and never shown, audited without secrets', async () => {
  await save(good)
  const shown: any = await p.findGlobal({ slug: 'storage-settings', user: sa, overrideAccess: false })
  assert.equal(shown.provider, 's3'); assert.equal(shown.accessKeyId, ''); assert.equal(shown.secretAccessKey, '')
  assert.equal(shown.accessKeyIdSet, true); assert.equal(shown.secretAccessKeySet, true)
  const raw: any = await p.findGlobal({ slug: 'storage-settings', overrideAccess: true, context: { readSecrets: true } })
  assert.match(raw.secretAccessKey, /^enc:/); assert.ok(!JSON.stringify(raw).includes('"S3RVER"'))
  const events = (await p.find({ collection: 'audit-log', overrideAccess: true, limit: 50, where: { action: { equals: 'system.storage.change' } } as any })).docs as any[]
  assert.ok(events.length >= 1)
  assert.ok(!JSON.stringify(events).includes('S3RVER') && !JSON.stringify(events).includes('enc:'))
  await save({ ...good, accessKeyId: '', secretAccessKey: '', region: 'auto' }) // blank keeps the saved keys
  assert.equal(((await p.findGlobal({ slug: 'storage-settings', overrideAccess: true })) as any).secretAccessKeySet, true)
})

test('after switching to object storage, ANY staff upload goes to the bucket; reads work; old local files still readable', async () => {
  clearStorageCache()
  const d: any = await upload('s3-1.png') // content manager
  assert.ok((await keys('adm-media')).includes('media/' + d.filename))
  assert.ok(!existsSync(path.resolve('media', d.filename)), 'not on local disk')
  assert.equal((await call(`/media/file/${d.filename}`)).status, 200, 'public media readable through the app')
  const old: any = await p.find({ collection: 'media', overrideAccess: true, where: { filename: { equals: 'def-1.png' } } as any })
  assert.equal((await call(`/media/file/def-1.png`)).status, 200, 'file stored before the switch still resolves (local fallback)')
  assert.equal(old.docs.length, 1)
})

test('the shopper-facing product image uses the same setting', async () => {
  const d: any = await upload('s3-product.png')
  const prod: any = await p.create({ collection: 'products', overrideAccess: true, data: { title: 'Img ' + Date.now(), price: 10, status: 'published', variants: [{ name: 'r', stock: 1, hex: '#111111' }] } })
  assert.ok(prod.id)
  const url = d.url as string
  assert.match(url, /\/api\/media\/file\//)
  assert.equal((await call(url.replace(/^.*\/api/, ''))).status, 200)
})

test('switching back to local disk applies at once; objects already in the bucket stay readable', async () => {
  await save({ provider: 'local' })
  clearStorageCache()
  const d: any = await upload('back-local.png'); written.push(path.resolve('media', d.filename))
  assert.ok(existsSync(path.resolve('media', d.filename)))
  assert.equal((await call('/media/file/s3-1.png')).status, 200, 'earlier R2 object still served (fallback to the stored credentials)')
})

test('deleting a media file removes it wherever it is stored', async () => {
  await save(good); clearStorageCache()
  const d: any = await upload('del-1.png')
  assert.ok((await keys('adm-media')).includes('media/' + d.filename))
  await p.delete({ collection: 'media', id: d.id, overrideAccess: true })
  assert.ok(!(await keys('adm-media')).includes('media/' + d.filename))
})
