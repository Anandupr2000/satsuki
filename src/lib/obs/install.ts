import type { Payload } from 'payload'
import { installErrorSink, retryRing } from './capture'
import { payloadErrorSink } from './store'

/** Connects the capture API to the database. Called once from Payload's onInit. */
export function installObservability(payload: Payload) {
  if (process.env.OBS_DISABLE === '1') return
  installErrorSink(payloadErrorSink(payload))
  retryRing() // anything captured before the database was ready
}
