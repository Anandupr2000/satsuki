import { orderToken } from './orderToken'

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')

type O = { orderNumber: string; linkVersion?: number | null }

export const trackPath = (o: O) => `/track/${encodeURIComponent(o.orderNumber)}?t=${orderToken(o.orderNumber, o.linkVersion ?? 1)}`
export const createAccountPath = (o: O) =>
  `/account/register?order=${encodeURIComponent(o.orderNumber)}&t=${orderToken(o.orderNumber, o.linkVersion ?? 1)}`
/** T26. The emailed "choose your password" page. The code is the only secret in it and is never stored or logged. */
export const setupPath = (token: string) => `/account/setup?token=${encodeURIComponent(token)}`
export const accountOrderPath = (orderNumber: string) => `/account/orders/${encodeURIComponent(orderNumber)}`

/** True once the order can be reached from the shopper's account. A consenting guest whose account is not active yet
 *  (customer linked, password not chosen) is still treated as a guest: they keep the private link until activation. */
export const hasActiveAccount = (o: { customer?: unknown; customerType?: string | null }) => Boolean(o.customer) && o.customerType === 'account'

export const trackUrl = (o: O) => siteUrl() + trackPath(o)
export const createAccountUrl = (o: O) => siteUrl() + createAccountPath(o)
export const setupUrl = (token: string) => siteUrl() + setupPath(token)
export const accountOrderUrl = (orderNumber: string) => siteUrl() + accountOrderPath(orderNumber)