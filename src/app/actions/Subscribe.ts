'use server'

import { getPayloadClient } from '@/lib/payload'
import { getSite } from '@/lib/site'

export type SubscribeState = { ok: boolean; message: string; email?: string } | null

export async function subscribe(_prev: SubscribeState, formData: FormData): Promise<SubscribeState> {
  const { text } = await getSite()
  const email = String(formData.get('email') ?? '').trim().toLowerCase()

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return { ok: false, message: text.subscribeInvalid, email }
  }

  try {
    const payload = await getPayloadClient()
    const existing = await payload.find({
      collection: 'subscribers',
      where: { email: { equals: email } },
      limit: 1,
    })
    if (existing.totalDocs === 0) {
      await payload.create({ collection: 'subscribers', data: { email } })
    }
    return { ok: true, message: text.subscribeSuccess }
  } catch {
    return { ok: false, message: text.subscribeError, email }
  }
}