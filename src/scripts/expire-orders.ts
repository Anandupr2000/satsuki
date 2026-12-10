import { getPayload } from 'payload'
import config from '../payload.config'
import { expireStaleOrders } from '../lib/orderFlow'
import { stripeForOrder } from '../lib/payments/server'

// Each order is checked with the credentials it was started with (see lib/payments/server.ts). Needs no STRIPE_* variable.
const payload = await getPayload({ config })
try {
  const result = await expireStaleOrders(payload, (order) => stripeForOrder(payload, order))
  console.log(result)
  if (result.failed) process.exitCode = 1
} finally {
  await payload.destroy()
}
