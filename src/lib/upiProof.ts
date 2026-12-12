// Payment screenshot handling for Direct UPI QR orders. A screenshot is supporting evidence only.
import type { Payload } from 'payload'

export const MAX_PROOF_BYTES = 5 * 1024 * 1024

/** Real file type from the first bytes, never from the file name or the browser's claim. */
export function sniffImage(b: Uint8Array): { mime: 'image/png' | 'image/jpeg' | 'image/webp'; ext: 'png' | 'jpg' | 'webp' } | null {
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: 'image/png', ext: 'png' }
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' }
  if (b.length > 12 && String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF' && String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP') return { mime: 'image/webp', ext: 'webp' }
  return null
}

export type ProofResult = { ok: true } | { ok: false; status: number; message: string }

export async function saveUpiProof(payload: Payload, order: any, data: Buffer): Promise<ProofResult> {
  if (order.paymentMethod !== 'upi_qr' || order.status !== 'awaiting_payment') return { ok: false, status: 404, message: 'This payment window has ended or the order was not found.' }
  if (data.length === 0 || data.length > MAX_PROOF_BYTES) return { ok: false, status: 413, message: 'The screenshot must be an image under 5 MB.' }
  const kind = sniffImage(data)
  if (!kind) return { ok: false, status: 400, message: 'Please choose a PNG, JPEG or WebP image.' }
  const doc = await (payload as any).create({
    collection: 'payment-proofs', overrideAccess: true, depth: 0,
    data: { orderNumber: order.orderNumber },
    file: { data, mimetype: kind.mime, name: `${order.orderNumber}-${Date.now()}.${kind.ext}`, size: data.length },
  })
  await (payload as any).update({ collection: 'orders', id: order.id, depth: 0, overrideAccess: true, context: { stockHandled: true }, data: { upiProof: doc.id, needsReview: true } })
  return { ok: true }
}
