import { S3Client } from '@aws-sdk/client-s3'
import { decryptSecret } from './crypto'

/**
 * B04C. Which storage the app uses is decided at RUN time from the Super-Admin "Storage settings" global, not at build time.
 *
 *   provider  auto  (default) use the R2_* environment variables when all are set, otherwise local disk
 *             local           always local disk (./media, ./payment-proofs)
 *             s3              S3-compatible object storage (Cloudflare R2 or any other) with the endpoint/keys/buckets saved
 *                             in the admin panel (secrets encrypted, write-only)
 *
 * Instances re-read the setting every CACHE_MS (and at once on the instance that saved it), so a change reaches every
 * running instance within that time without a restart.
 */
export type Resolved =
  | { provider: 'local' }
  | { provider: 's3'; endpoint: string; region: string; accessKeyId: string; secretAccessKey: string; bucketMedia: string; bucketProofs: string; source: 'admin' | 'env' }

const CACHE_MS = 20_000
const g = globalThis as typeof globalThis & { __storageCache?: { at: number; value: Resolved }; __s3Clients?: Map<string, S3Client> }

export const clearStorageCache = () => { g.__storageCache = undefined }

function fromEnv(): Resolved | null {
  const e = process.env
  if (!(e.R2_ENDPOINT && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_BUCKET)) return null
  return { provider: 's3', endpoint: e.R2_ENDPOINT, region: 'auto', accessKeyId: e.R2_ACCESS_KEY_ID, secretAccessKey: e.R2_SECRET_ACCESS_KEY, bucketMedia: e.R2_BUCKET, bucketProofs: e.R2_BUCKET_PROOFS || e.R2_BUCKET, source: 'env' }
}

/** Turns the stored global (read with secrets) into the effective configuration. Pure, so tests and the save check share it. */
export function resolveSettings(doc: any): Resolved {
  const provider = doc?.provider === 'local' || doc?.provider === 's3' ? doc.provider : 'auto'
  if (provider === 'local') return { provider: 'local' }
  if (provider === 'auto') return fromEnv() ?? { provider: 'local' }
  const endpoint = String(doc.endpoint || '').trim().replace(/\/+$/, '')
  const bucketMedia = String(doc.bucketMedia || '').trim()
  if (!endpoint || !bucketMedia || !doc.accessKeyId || !doc.secretAccessKey) return { provider: 'local' } // incomplete: never half-switch
  try {
    return {
      provider: 's3', endpoint, region: String(doc.region || 'auto').trim() || 'auto',
      accessKeyId: decryptSecret(doc.accessKeyId), secretAccessKey: decryptSecret(doc.secretAccessKey),
      bucketMedia, bucketProofs: String(doc.bucketProofs || '').trim() || bucketMedia, source: 'admin',
    }
  } catch { return { provider: 'local' } } // unreadable secrets (key changed): fall back rather than break uploads of the site
}

export async function currentStorage(payload: any): Promise<Resolved> {
  const hit = g.__storageCache
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value
  let value: Resolved
  try {
    const doc = await payload.findGlobal({ slug: 'storage-settings', depth: 0, overrideAccess: true, context: { readSecrets: true } })
    value = resolveSettings(doc)
  } catch { value = fromEnv() ?? { provider: 'local' } }
  g.__storageCache = { at: Date.now(), value }
  return value
}

/** The other provider, used to find files that were stored before the setting was changed. */
export async function alternativeStorage(payload: any, active: Resolved): Promise<Resolved | null> {
  if (active.provider === 's3') return { provider: 'local' }
  try {
    const doc = await payload.findGlobal({ slug: 'storage-settings', depth: 0, overrideAccess: true, context: { readSecrets: true } })
    const s3 = resolveSettings({ ...doc, provider: 's3' })
    if (s3.provider === 's3') return s3
  } catch { /* ignore */ }
  return fromEnv()
}

export function s3Client(c: Extract<Resolved, { provider: 's3' }>): S3Client {
  const map = (g.__s3Clients ??= new Map())
  const key = [c.endpoint, c.region, c.accessKeyId, c.secretAccessKey.length].join('|')
  let client = map.get(key)
  if (!client) {
    client = new S3Client({
      endpoint: c.endpoint, region: c.region, forcePathStyle: true,
      credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
      // R2 does not support the SDK's newer default checksums.
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    } as any)
    map.set(key, client)
  }
  return client
}

export const bucketFor = (c: Extract<Resolved, { provider: 's3' }>, collectionSlug: string) => (collectionSlug === 'payment-proofs' ? c.bucketProofs : c.bucketMedia)
