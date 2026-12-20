import { createHash, randomUUID } from 'node:crypto'
import { entityRef, safeContext, scrub, scrubStack } from './redact'

/**
 * OBS-01 central capture. Modules call `captureError()` and nothing else: never Google, never the database directly.
 *
 * Guarantees: it never throws and never makes the caller wait (the write is queued and bounded); an error inside the
 * logger is never captured again (re-entrancy guard); if the sink is unavailable the event goes to a small memory ring and
 * one rate-limited console line, never an exception. Expected failures (validation, 4xx, declined cards) are NOT errors:
 * callers use `isExpected()` or simply do not call this for them.
 */
export const CATEGORIES = ['checkout', 'payment', 'upi', 'auth', 'order', 'email', 'inventory', 'cms_admin', 'api_server', 'frontend', 'system'] as const
export type ErrorCategory = (typeof CATEGORIES)[number]
export const SEVERITIES = ['critical', 'error', 'warning', 'info'] as const
export type Severity = (typeof SEVERITIES)[number]

export type CaptureInput = { category: ErrorCategory; severity?: Severity; module: string; operation?: string; error?: unknown; message?: string; context?: Record<string, unknown>; correlationId?: string }
export type ErrorEventData = {
  id: string; fingerprint: string; category: ErrorCategory; severity: Severity; module: string; operation: string; environment: string
  message: string; stack: string; entityRef: string; correlationId: string; at: string
}
export interface ErrorSink { write(e: ErrorEventData): Promise<void> }

const BUFFER_MAX = 200
const WRITE_TIMEOUT_MS = 800
const g = globalThis as typeof globalThis & { __obs?: { sink: ErrorSink | null; queue: ErrorEventData[]; draining: boolean; dropped: number; failures: number; lastLine: number; busy: boolean; ring: ErrorEventData[] } }
const st = (g.__obs ??= { sink: null, queue: [], draining: false, dropped: 0, failures: 0, lastLine: 0, busy: false, ring: [] })

export const installErrorSink = (s: ErrorSink | null) => { st.sink = s }
export const obsStats = () => ({ queued: st.queue.length, dropped: st.dropped, failures: st.failures, ring: st.ring.length })

const environment = () => process.env.APP_ENV || process.env.NODE_ENV || 'development'

/** Same problem => same fingerprint: category + module + operation + message with numbers/ids normalised + top stack frame. */
export function fingerprintOf(category: string, module: string, operation: string, message: string, stack: string): string {
  const norm = message.toLowerCase().replace(/\[[a-z-]+\]/g, '#').replace(/\b[0-9a-f]{8,}\b/g, '#').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 200)
  const top = (stack.split('\n')[0] || '').replace(/:\d+:\d+/g, '').trim()
  return createHash('sha256').update([category, module, operation, norm, top].join('|')).digest('hex').slice(0, 32)
}

export function buildEvent(input: CaptureInput): ErrorEventData {
  const err: any = input.error
  const rawMessage = input.message ?? (err instanceof Error ? err.message : typeof err === 'string' ? err : err?.message ?? 'Unknown error')
  const name = err instanceof Error && err.name && err.name !== 'Error' ? `${err.name}: ` : ''
  const message = scrub(name + rawMessage)
  const stack = scrubStack(err instanceof Error ? err.stack : '')
  const ctx = safeContext(input.context)
  const operation = scrub(input.operation || String(ctx.route || ''), 120)
  const module = scrub(input.module, 80)
  return {
    id: randomUUID(), fingerprint: fingerprintOf(input.category, module, operation, message, stack), category: input.category,
    severity: input.severity ?? 'error', module, operation, environment: environment(), message, stack, entityRef: entityRef(ctx),
    correlationId: scrub(input.correlationId || '', 60), at: new Date().toISOString(),
  }
}

function consoleLine(msg: string) {
  const now = Date.now()
  if (now - st.lastLine < 30_000) return // one line per 30 s at most
  st.lastLine = now
  try { console.error('[obs] ' + msg) } catch { /* nothing left to do */ }
}

async function drain() {
  if (st.draining) return
  st.draining = true
  try {
    while (st.queue.length) {
      const e = st.queue.shift()!
      const sink = st.sink
      if (!sink) { st.ring.push(e); if (st.ring.length > BUFFER_MAX) st.ring.shift(); continue }
      try {
        await Promise.race([sink.write(e), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), WRITE_TIMEOUT_MS).unref?.())])
      } catch (writeError: any) {
        st.failures++
        st.ring.push(e); if (st.ring.length > BUFFER_MAX) st.ring.shift()
        // say WHY the write failed (scrubbed), otherwise a missing table, a bad URL and a timeout all look the same
        let why = ''
        try { why = scrub(String(writeError?.message ?? writeError ?? ''), 160) } catch { /* keep it blank */ }
        consoleLine('could not store an error event' + (why ? ` (${why})` : '') + '; kept in memory')
      }
    }
  } finally { st.draining = false }
}

/** Fire and forget. Returns the event id (or '' when nothing was captured). Never throws, never awaits storage. */
export function captureError(input: CaptureInput): string {
  if (st.busy) return '' // an error raised while capturing is not captured again
  st.busy = true
  try {
    const e = buildEvent(input)
    if (st.queue.length >= BUFFER_MAX) { st.queue.shift(); st.dropped++ }
    st.queue.push(e)
    queueMicrotask(() => { void drain().catch(() => undefined) })
    return e.id
  } catch { return '' } finally { st.busy = false }
}

/** Test and shutdown helper: waits until everything queued has been handed to the sink. */
export async function flushCaptures(timeoutMs = 3000) {
  const end = Date.now() + timeoutMs
  while ((st.queue.length || st.draining) && Date.now() < end) await new Promise((r) => setTimeout(r, 5))
}
/** Moves events kept in memory (sink was down) back to the queue, e.g. when the database is reachable again. */
export function retryRing() { const r = st.ring.splice(0); for (const e of r) st.queue.push(e); if (r.length) void drain() }

/** Expected, caller-caused outcomes are not system errors. */
export function isExpected(err: unknown): boolean {
  const s = Number((err as any)?.status ?? (err as any)?.statusCode)
  return Number.isFinite(s) && s >= 400 && s < 500
}

/** Maps a route to the category/tab it belongs to. Unknown routes are generic server errors. */
export function categoryForRoute(route: string): ErrorCategory {
  const r = route.toLowerCase()
  if (/\/checkout|\/pending-order|\/resume/.test(r)) return 'checkout'
  if (/\/webhook|\/payment|\/pay\b|\/pay\//.test(r)) return 'payment'
  if (/upi/.test(r)) return 'upi'
  if (/\/account|\/staff|\/login|\/api\/(users|customers)/.test(r)) return 'auth'
  if (/\/orders?|\/track|order-complete/.test(r)) return 'order'
  if (/\/cron/.test(r)) return 'system'
  if (/^\/admin|\/api\//.test(r)) return 'cms_admin'
  return 'api_server'
}

/**
 * For best-effort steps whose failure must not break the caller but must not vanish either:
 *   await step().catch(swallow('order', 'order', 'releaseReceipt'))        // resolves to `fallback` (default undefined)
 * Records a `warning` (non-blocking, never throws) and returns the fallback. Expected 4xx outcomes are not recorded.
 */
export const swallow = <T = undefined>(category: ErrorCategory, module: string, operation: string, fallback?: T, severity: Severity = 'warning') =>
  (error: unknown): T => {
    if (!isExpected(error)) captureError({ category, severity, module, operation, error })
    return fallback as T
  }
