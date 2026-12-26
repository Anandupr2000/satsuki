'use server'

import { headers } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { getSite } from '@/lib/site'
import { addRequest } from '@/lib/restock'
import { clientIp, rateLimit } from '@/lib/rbac/loginThrottle'

export type RestockState = { ok: boolean; message: string; email?: string } | null

export async function notifyMe(_prev: RestockState, formData: FormData): Promise<RestockState> {
  // Wording comes from Site settings; a blank field falls back to the built-in text.
  const { text } = await getSite()
  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  const productId = Number(formData.get('productId'))
  const variantId = String(formData.get('variantId') ?? '')
  if (email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false, message: text.notifyInvalid, email }
  if (!Number.isSafeInteger(productId) || productId < 1 || !variantId || variantId.length > 128) return { ok: false, message: text.notifyReload, email }

  try {
    const payload = await getPayloadClient()
    const ip = clientIp(await headers())
    const byEmail = await rateLimit(payload, { kind: 'cust-restock-email', value: email, max: 10, windowMs: 3600_000 })
    // Without a trusted proxy every visitor is "unknown", so only the per-email limit can apply.
    const byIp = ip === 'unknown' || (await rateLimit(payload, { kind: 'cust-restock-ip', value: ip, max: 20, windowMs: 3600_000 }))
    if (byEmail && byIp) await addRequest(payload, { email, productId, variantId })
    // The same answer whatever happened, so it never reveals who is on the list.
    return { ok: true, message: text.notifySuccess }
  } catch {
    return { ok: false, message: text.notifyError, email }
  }
}
