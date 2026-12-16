import { getPayload } from 'payload'
import config from '../payload.config'
import { runOutbox } from '../lib/delivery'

// One pass of the email outbox (retries included). Same work as the cron endpoint; use either from your scheduler.
const payload = await getPayload({ config })
try {
  console.log(await runOutbox(payload))
} finally {
  await payload.destroy()
}
