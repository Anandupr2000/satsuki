import Stripe from 'stripe'
import { getPayload } from 'payload'
import config from '../payload.config'
import { expireStaleOrders } from '../lib/orderFlow'

const key = process.env.STRIPE_SECRET_KEY
if (!key) throw new Error('STRIPE_SECRET_KEY is required for Stripe expiry')
const payload = await getPayload({ config })
try {
  const result = await expireStaleOrders(payload, new Stripe(key))
  console.log(result)
  if (result.failed) process.exitCode = 1
} finally {
  await payload.destroy()
}
