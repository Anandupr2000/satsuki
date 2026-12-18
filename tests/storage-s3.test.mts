// B04C: object storage (R2 / any S3-compatible store). Uses an in-process S3 emulator (s3rver), so nothing external is touched.
// Proves: files really go to the buckets (not local disk), media is public through the app, payment screenshots are
// private (anonymous and unprivileged staff refused, privileged staff served and audited), and buckets are separate.
// Run: node --import tsx --test --test-force-exit tests/storage-s3.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import S3rver from 's3rver'
import { S3Client, ListObjectsV2Command, GetObjectCommand } from '@aws-sdk/client-s3'
import { handleEndpoints } from 'payload'
import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const dir = mkdtempSync(path.join(tmpdir(), 's3-'))
const PORT = 54911
const s3 = new S3rver({ port: PORT, address: '127.0.0.1', silent: true, directory: dir, configureBuckets: [{ name: 'sat-media', configs: [] }, { name: 'sat-proofs', configs: [] }] })
await s3.run()
Object.assign(process.env, {
  R2_ENDPOINT: `http://127.0.0.1:${PORT}`, R2_ACCESS_KEY_ID: 'S3RVER', R2_SECRET_ACCESS_KEY: 'S3RVER', R2_BUCKET: 'sat-media', R2_BUCKET_PROOFS: 'sat-proofs',
})
const { startHarness } = await import('./helpers/harness.mts')
const { signedIn } = await import('./helpers/roleConfig.mts')
const h = await startHarness()
const { p } = h
after(async () => { await h.stop(); await s3.close(); rmSync(dir, { recursive: true, force: true }) })

const client = new S3Client({ endpoint: process.env.R2_ENDPOINT, region: 'auto', forcePathStyle: true, credentials: { accessKeyId: 'S3RVER', secretAccessKey: 'S3RVER' } })
const keys = async (Bucket: string) => ((await client.send(new ListObjectsV2Command({ Bucket }))).Contents ?? []).map((o) => o.Key as string)
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64')
const call = (p2: string, init: RequestInit = {}) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api' + p2, init) })

const PASS = 'Tq7#vLm9-Xe2!ok'
const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}@x.example`, password: PASS, role, name: role } as any }); return signedIn({ ...u, collection: 'users' }) as any }
const login = async (u: any) => { const r = await call('/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASS }) }); assert.equal(r.status, 200); return (r.headers.get('set-cookie') ?? '').split(';')[0] }

test('config: storage plugin active, local disk not used', () => {
  const up: any = (p.config.collections.find((c: any) => c.slug === 'payment-proofs') as any).upload
  assert.equal(up.disableLocalStorage, true)
  assert.ok(!existsSync(path.resolve('payment-proofs-test-should-not-exist')))
})

test('media: uploaded to the media bucket, public through the app, sizes included', async () => {
  const doc: any = await p.create({ collection: 'media', overrideAccess: true, data: { alt: 'x' }, file: { data: png, mimetype: 'image/png', name: 's3-media.png', size: png.length } })
  const k = await keys('sat-media')
  assert.ok(k.includes('media/s3-media.png'), 'original in the media bucket under media/: ' + k.join(','))
  assert.deepEqual(await keys('sat-proofs'), [], 'nothing leaked into the proofs bucket')
  const r = await call(`/media/file/${doc.filename}`) // anonymous
  assert.equal(r.status, 200)
  assert.equal(Buffer.from(await r.arrayBuffer()).length > 0, true)
})

test('payment screenshot: stored in the private bucket; anonymous and unprivileged staff refused; payments.read staff served and audited', async () => {
  const doc: any = await p.create({ collection: 'payment-proofs', overrideAccess: true, data: { orderNumber: 'S3-1' }, file: { data: png, mimetype: 'image/png', name: 's3-proof.png', size: png.length } })
  assert.ok((await keys('sat-proofs')).includes('payment-proofs/s3-proof.png'))
  assert.ok(!(await keys('sat-media')).some((k) => k.includes('s3-proof')), 'proofs never in the media bucket')
  const url = `/payment-proofs/file/${doc.filename}`
  assert.equal((await call(url)).status, 403, 'anonymous')
  const cm = await mk('contentManager'); const fm = await mk('financeManager')
  assert.equal((await call(url, { headers: { cookie: await login(cm) } })).status, 403, 'content manager has no payments.read')
  const before = (await p.count({ collection: 'audit-log', overrideAccess: true })).totalDocs
  const ok = await call(url, { headers: { cookie: await login(fm) } })
  assert.equal(ok.status, 200, 'finance manager')
  assert.ok(Buffer.from(await ok.arrayBuffer()).equals(png), 'same bytes as uploaded')
  assert.ok((await p.count({ collection: 'audit-log', overrideAccess: true })).totalDocs > before, 'the open was audited')
})

// NOTE: "anonymous direct bucket access is refused" cannot be proved here: the emulator has no bucket policies. On R2 a new
// bucket is private by default and must stay so (no r2.dev public URL, no custom public domain on the proofs bucket).
test('the app credentials can read the stored proof object', async () => {
  const g = await client.send(new GetObjectCommand({ Bucket: 'sat-proofs', Key: 'payment-proofs/s3-proof.png' }))
  assert.ok(g.Body)
})

test('no files were written to local disk for these collections', () => {
  assert.ok(!existsSync('payment-proofs/s3-proof.png') && !existsSync('media/s3-media.png'))
  assert.equal(readdirSync(dir).includes('sat-proofs'), true)
})

test('migration script: dry run uploads nothing; --apply uploads once, never overwrites, keeps local files', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'local-'))
  mkdirSync(path.join(root, 'media')); mkdirSync(path.join(root, 'payment-proofs'))
  writeFileSync(path.join(root, 'media', 'old-a.png'), png); writeFileSync(path.join(root, 'payment-proofs', 'old-p.png'), png)
  // async on purpose: the in-process S3 emulator lives in THIS event loop, so a blocking spawnSync would deadlock
  const run = (...args: string[]) => new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) =>
    execFile(process.execPath, ['--import', 'tsx', 'src/scripts/migrate-files-to-r2.ts', ...args], { env: { ...process.env, LOCAL_FILES_ROOT: root }, encoding: 'utf8' }, (err: any, stdout, stderr) => resolve({ status: err ? (err.code ?? 1) : 0, stdout, stderr })))
  let r = await run(); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Would upload 2 file/)
  assert.ok(!(await keys('sat-media')).includes('media/old-a.png'))
  r = await run('--apply'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Uploaded 2 file/)
  assert.ok((await keys('sat-media')).includes('media/old-a.png')); assert.ok((await keys('sat-proofs')).includes('payment-proofs/old-p.png'))
  r = await run('--apply'); assert.match(r.stdout, /Uploaded 0 file\(s\), 0 bytes; 2 already present/)
  assert.ok(existsSync(path.join(root, 'media', 'old-a.png')), 'local file kept')
  rmSync(root, { recursive: true, force: true })
})
