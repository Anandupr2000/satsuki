/**
 * B04C: uploads the files that are on local disk (./media, ./payment-proofs) to the object-storage buckets, using the same
 * keys the app will read once R2 is switched on (`<prefix>/<filename>`, including generated image sizes).
 *
 *   node --import tsx src/scripts/migrate-files-to-r2.ts            dry run: lists what would be uploaded
 *   node --import tsx src/scripts/migrate-files-to-r2.ts --apply    uploads (never overwrites an existing object, never deletes local files)
 *
 * Needs the same R2_* variables as the app. Safe to re-run. Keep the local folders until the app has been checked on R2.
 * Prints file names only, never contents.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { S3Client, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'

const apply = process.argv.includes('--apply')
const need = ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']
const missing = need.filter((k) => !process.env[k])
if (missing.length) {
  console.error('Missing environment variables:', missing.join(', '))
  process.exit(2)
}
const client = new S3Client({
  endpoint: process.env.R2_ENDPOINT, region: 'auto', forcePathStyle: true,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
} as any)

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' }
const root = process.env.LOCAL_FILES_ROOT || '.'
const targets = [
  { dir: path.join(root, 'media'), prefix: 'media', bucket: process.env.R2_BUCKET! },
  { dir: path.join(root, 'payment-proofs'), prefix: 'payment-proofs', bucket: process.env.R2_BUCKET_PROOFS || process.env.R2_BUCKET! },
]
const exists = async (Bucket: string, Key: string) => {
  try { await client.send(new HeadObjectCommand({ Bucket, Key })); return true } catch (e: any) { if (e?.$metadata?.httpStatusCode === 404 || e?.name === 'NotFound') return false; throw e }
}

let uploaded = 0, skipped = 0, bytes = 0
for (const t of targets) {
  if (!existsSync(t.dir)) { console.log(`${t.prefix}: no local folder`); continue }
  const files = readdirSync(t.dir).filter((f) => statSync(path.join(t.dir, f)).isFile())
  for (const f of files) {
    const Key = `${t.prefix}/${f}`
    if (await exists(t.bucket, Key)) { skipped++; continue }
    const body = readFileSync(path.join(t.dir, f))
    console.log(`${apply ? 'upload' : 'would upload'} ${t.bucket}/${Key} (${body.length} bytes)`)
    if (apply) await client.send(new PutObjectCommand({ Bucket: t.bucket, Key, Body: body, ContentType: MIME[path.extname(f).toLowerCase()] ?? 'application/octet-stream' }))
    uploaded++; bytes += body.length
  }
}
console.log(`${apply ? 'Uploaded' : 'Would upload'} ${uploaded} file(s), ${bytes} bytes; ${skipped} already present.${apply ? '' : ' Re-run with --apply.'}`)
