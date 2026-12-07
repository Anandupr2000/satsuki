import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

// AES-256-GCM, fresh random IV per value. Stored as "enc:v1:<iv>:<tag>:<ciphertext>" (base64 parts),
// the version prefix lets the key be rotated later. Server-side only.
const PREFIX = 'enc:v1:'

function key(): Buffer {
  const raw = process.env.ENCRYPTION_KEY
  if (!raw) throw new Error('ENCRYPTION_KEY is not set in .env. Generate one with: openssl rand -hex 32')
  const k = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (k.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes (64 hex characters).')
  return k
}

export const isEncrypted = (v: unknown): v is string => typeof v === 'string' && v.startsWith(PREFIX)

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return PREFIX + [iv, c.getAuthTag(), ct].map((b) => b.toString('base64')).join(':')
}

export function decryptSecret(stored: string): string {
  if (!isEncrypted(stored)) throw new Error('Value is not an encrypted secret')
  const [iv, tag, ct] = stored.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64'))
  const d = createDecipheriv('aes-256-gcm', key(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8')
}