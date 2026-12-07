import { orderToken } from './orderToken'

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')

type O = { orderNumber: string; linkVersion?: number | null }

export const trackPath = (o: O) => `/track/${encodeURIComponent(o.orderNumber)}?t=${orderToken(o.orderNumber, o.linkVersion ?? 1)}`
export const createAccountPath = (o: O) =>
  `/account/register?order=${encodeURIComponent(o.orderNumber)}&t=${orderToken(o.orderNumber, o.linkVersion ?? 1)}`
export const accountOrderPath = (orderNumber: string) => `/account/orders/${encodeURIComponent(orderNumber)}`

export const trackUrl = (o: O) => siteUrl() + trackPath(o)
export const createAccountUrl = (o: O) => siteUrl() + createAccountPath(o)
export const accountOrderUrl = (orderNumber: string) => siteUrl() + accountOrderPath(orderNumber)