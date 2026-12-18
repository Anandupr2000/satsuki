import type { Field, GlobalConfig } from 'payload'
import { randomUUID } from 'node:crypto'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { adminOnly } from '../lib/access'
import { encryptSecret, isEncrypted } from '../lib/crypto'
import { recordAudit } from '../lib/rbac/audit'
import { bucketFor, clearStorageCache, resolveSettings, s3Client } from '../lib/storageSettings'

// Secrets are write-only (same rule as the email settings): the API and the admin screen never get the stored value back.
const secret = (name: string, label: string, description: string, condition?: (d: any) => boolean): Field => ({
  name, label, type: 'text',
  admin: { description, autoComplete: 'new-password', ...(condition ? { condition } : {}) },
  hooks: { afterRead: [({ value, req }) => ((req.context as any)?.readSecrets ? value : value ? '' : value)] },
})
const flag = (name: string, label: string): Field => ({ name, label, type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'Shows whether a value is saved. The value itself is never shown.' } })
const SECRETS: [string, string][] = [['accessKeyId', 'accessKeyIdSet'], ['secretAccessKey', 'secretAccessKeySet']]

/** Saving object-storage settings first proves they work: a small test file is written, read back and deleted in each bucket. */
async function proveWorks(data: any) {
  const c = resolveSettings({ ...data, provider: 's3' })
  if (c.provider !== 's3') throw new Error('Fill in the endpoint, the media bucket, the access key ID and the secret access key.')
  if (!/^https:\/\//.test(c.endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(c.endpoint)) throw new Error('The endpoint must start with https://')
  for (const bucket of new Set([c.bucketMedia, c.bucketProofs])) {
    const Key = `__satsuki_check/${randomUUID()}.txt`
    const client = s3Client(c)
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key, Body: Buffer.from('ok'), ContentType: 'text/plain' }))
      const back = await client.send(new GetObjectCommand({ Bucket: bucket, Key }))
      if (!back.Body) throw new Error('empty')
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key }))
    } catch (e: any) {
      // Only the error type is shown: never the keys or the server's raw message.
      throw new Error(`Could not write to bucket "${bucket}" with these settings (${String(e?.name || 'error').slice(0, 40)}). Check the endpoint, bucket name, keys and that the key may read and write objects. Nothing was changed.`)
    }
  }
  void bucketFor
}

export const StorageSettings: GlobalConfig = {
  slug: 'storage-settings',
  label: 'File storage',
  admin: { group: 'Content', description: 'Where uploaded files (product images, media, payment screenshots) are kept. Super Administrator only.' },
  access: { read: adminOnly, update: adminOnly },
  hooks: {
    beforeChange: [
      async ({ data, req }) => {
        const prev: any = await (req.payload as any).findGlobal({ slug: 'storage-settings', depth: 0, req, context: { readSecrets: true } }).catch(() => ({}))
        for (const [key, f] of SECRETS) {
          const incoming = typeof data[key] === 'string' ? data[key].trim() : ''
          if (incoming && !isEncrypted(incoming)) data[key] = encryptSecret(incoming)
          else if (!incoming) data[key] = prev?.[key] || null // blank keeps the saved value
          data[f] = Boolean(data[key])
        }
        if (data.provider === 's3') await proveWorks(data) // throws: a broken setting can never become active
        ;(req.context as any).storageBefore = { provider: prev?.provider, endpoint: prev?.endpoint, bucketMedia: prev?.bucketMedia, bucketProofs: prev?.bucketProofs, accessKeyId: prev?.accessKeyId, secretAccessKey: prev?.secretAccessKey }
        return data
      },
    ],
    afterChange: [
      async ({ doc, req }) => {
        clearStorageCache()
        const before: any = (req.context as any).storageBefore ?? {}
        let host = ''
        try { host = new URL(String(doc.endpoint || '')).host } catch { /* none */ }
        try {
          const full: any = await (req.payload as any).findGlobal({ slug: 'storage-settings', depth: 0, req, context: { readSecrets: true } })
          await recordAudit(req.user, {
            category: 'system', action: 'system.storage.change', resource: { type: 'storage-settings' },
            after: { provider: String(doc.provider || 'auto'), endpointHost: host, bucketsChanged: before.bucketMedia !== doc.bucketMedia || before.bucketProofs !== doc.bucketProofs, accessChanged: before.accessKeyId !== full.accessKeyId || before.secretAccessKey !== full.secretAccessKey },
          } as any, { req })
        } catch (e) { console.error('[storage] audit of the storage change failed') }
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'provider', label: 'Storage provider', type: 'select', defaultValue: 'auto',
      options: [
        { label: 'Automatic (server environment settings if present, otherwise this server\u2019s disk)', value: 'auto' },
        { label: 'This server\u2019s disk (development only: lost when the host is rebuilt)', value: 'local' },
        { label: 'Cloudflare R2 / S3-compatible object storage', value: 's3' },
      ],
      admin: { description: 'Changing this affects NEW uploads at once. Files already stored stay readable from where they are.' },
    },
    { name: 'endpoint', label: 'S3 API endpoint', type: 'text', admin: { condition: (d) => d?.provider === 's3', description: 'R2: https://<account-id>.r2.cloudflarestorage.com (no bucket name).' } },
    { name: 'region', label: 'Region', type: 'text', defaultValue: 'auto', admin: { condition: (d) => d?.provider === 's3', description: 'R2 uses "auto".' } },
    { name: 'bucketMedia', label: 'Media bucket', type: 'text', admin: { condition: (d) => d?.provider === 's3', description: 'Product images and other public media.' } },
    { name: 'bucketProofs', label: 'Payment screenshots bucket (optional)', type: 'text', admin: { condition: (d) => d?.provider === 's3', description: 'Private. Leave empty to use the media bucket. Keep this bucket private.' } },
    secret('accessKeyId', 'Access key ID', 'Write-only. Leave blank to keep the saved one.', (d) => d?.provider === 's3'),
    secret('secretAccessKey', 'Secret access key', 'Write-only. Leave blank to keep the saved one.', (d) => d?.provider === 's3'),
    flag('accessKeyIdSet', 'Access key ID saved'),
    flag('secretAccessKeySet', 'Secret access key saved'),
  ],
}
