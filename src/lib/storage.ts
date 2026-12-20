import fs from 'node:fs/promises'
import path from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { cloudStoragePlugin } from '@payloadcms/plugin-cloud-storage'
import type { Adapter } from '@payloadcms/plugin-cloud-storage/types'
import { getStorageFilePath } from '@payloadcms/plugin-cloud-storage/utilities'
import { UPLOAD_CONTENT_SECURITY_POLICY } from 'payload/internal'
import type { Plugin } from 'payload'
import { alternativeStorage, bucketFor, currentStorage, s3Client, type Resolved } from './storageSettings'
import { swallow } from './obs/capture'

/**
 * B04C object storage with a RUNTIME switch (see storageSettings.ts): local disk or S3-compatible (Cloudflare R2).
 *
 * One adapter serves `media` (public) and `payment-proofs` (private). Files are always streamed by the app, so no bucket
 * needs public access; payment screenshots keep the staff-only audited handler in PaymentProofs.ts, which runs before this
 * one. Uploads go to the ACTIVE provider. Reads try the active provider first and then the other one, so files saved
 * before the setting was changed keep working (no copy is forced; `npm run files:migrate-r2` moves old local files).
 * The schema is identical whichever provider is active (`alwaysInsertFields`), so switching never needs a migration.
 */
const root = () => process.cwd()
const localPath = (key: string) => {
  const full = path.resolve(/* turbopackIgnore: true */ root(), key)
  if (!full.startsWith(root() + path.sep) || key.includes('..')) throw new Error('Unsafe file path')
  return full
}
const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif' }
const isMissing = (e: any) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404 || e?.code === 'ENOENT'

async function put(c: Resolved, slug: string, key: string, body: Buffer, mime: string) {
  if (c.provider === 's3') {
    await s3Client(c).send(new PutObjectCommand({ Bucket: bucketFor(c, slug), Key: key, Body: body, ContentType: mime }))
  } else {
    const full = localPath(key)
    await fs.mkdir(path.dirname(full), { recursive: true })
    await fs.writeFile(full, body)
  }
}
async function remove(c: Resolved, slug: string, key: string) {
  try {
    if (c.provider === 's3') await s3Client(c).send(new DeleteObjectCommand({ Bucket: bucketFor(c, slug), Key: key }))
    else await fs.unlink(localPath(key))
  } catch (e) { if (!isMissing(e)) throw e }
}
async function fetchFrom(c: Resolved, slug: string, key: string): Promise<{ body: BodyInit; length?: number; type?: string } | null> {
  try {
    if (c.provider === 's3') {
      const o = await s3Client(c).send(new GetObjectCommand({ Bucket: bucketFor(c, slug), Key: key }))
      if (!o.Body) return null
      return { body: (o.Body as any).transformToWebStream(), length: o.ContentLength, type: o.ContentType }
    }
    const data = await fs.readFile(localPath(key))
    return { body: new Uint8Array(data), length: data.length }
  } catch (e) { if (isMissing(e)) return null; throw e }
}

const dynamicAdapter: Adapter = ({ collection, prefix = '' }) => ({
  name: 'satsuki-dynamic',
  handleUpload: async ({ data, file, req, storageFilePath }) => {
    const c = await currentStorage(req.payload)
    const body = file.tempFilePath ? await fs.readFile(file.tempFilePath) : file.buffer
    await put(c, collection.slug, storageFilePath, body, file.mimeType)
    return data
  },
  handleDelete: async ({ req, storageFilePath }) => {
    const active = await currentStorage(req.payload)
    await remove(active, collection.slug, storageFilePath)
    const other = await alternativeStorage(req.payload, active)
    if (other) await remove(other, collection.slug, storageFilePath).catch(swallow('system', 'storage', 'removeLeftoverCopy')) // a leftover copy on the other side; best effort
  },
  staticHandler: async (req, { doc, params: { filename, clientUploadContext } }) => {
    const key = await getStorageFilePath({ clientUploadContext, collection, collectionPrefix: prefix, doc, filename, req, useCompositePrefixes: false } as any)
    const active = await currentStorage(req.payload)
    let found = await fetchFrom(active, collection.slug, key)
    if (!found) {
      const other = await alternativeStorage(req.payload, active)
      if (other) found = await fetchFrom(other, collection.slug, key).catch(() => null)
    }
    if (!found) return new Response('Not found', { status: 404 })
    const headers = new Headers({
      'Content-Type': found.type || MIME[path.extname(filename).toLowerCase()] || 'application/octet-stream',
      'Content-Security-Policy': UPLOAD_CONTENT_SECURITY_POLICY,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': collection.slug === 'payment-proofs' ? 'private, no-store' : 'public, max-age=3600',
    })
    if (found.length != null) headers.set('Content-Length', String(found.length))
    return new Response(found.body, { status: 200, headers })
  },
})

export function storagePlugins(): Plugin[] {
  return [
    cloudStoragePlugin({
      alwaysInsertFields: true,
      collections: {
        media: { adapter: dynamicAdapter, prefix: 'media', disableLocalStorage: true },
        'payment-proofs': { adapter: dynamicAdapter, prefix: 'payment-proofs', disableLocalStorage: true },
      },
    }),
  ]
}
