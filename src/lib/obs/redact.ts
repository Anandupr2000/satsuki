/**
 * OBS-01 redaction. Runs BEFORE anything is persisted, so neither the database nor Google Sheets ever holds these values.
 * Two layers: context is an allow-list of short safe fields (anything else is dropped), and every free-text value passes
 * through scrub(), which removes secrets and personal data patterns. Request bodies are never captured.
 */
const MAX_MESSAGE = 500
const MAX_STACK = 4000

const RULES: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[key]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[jwt]'],
  [/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{6,}\b/g, '[stripe-key]'],
  [/\bwhsec_[A-Za-z0-9]{6,}\b/g, '[stripe-secret]'],
  [/\b(?:pi|seti|cs|pm|ch|re)_[A-Za-z0-9]{6,}_secret_[A-Za-z0-9]+\b/g, '[stripe-secret]'],
  [/\bAKIA[0-9A-Z]{12,}\b/g, '[access-key]'],
  [/\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key)\s*[:=]\s*[^\r\n]+/gi, '$1: [redacted]'],
  [/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [redacted]'],
  [/\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|signature|otp|cvv|utr|upi[_-]?ref(?:erence)?|payment[_-]?token|session|sid)(["']?\s*[:=]\s*["']?)[^\s"',&;)}\]]{1,}/gi, '$1$2[redacted]'],
  // addresses of payment proofs and signed object-storage links, then any remaining query string
  [/\bhttps?:\/\/[^\s"')]*?(?:payment-proofs|proof)[^\s"')]*/gi, '[proof-url]'],
  [/\bhttps?:\/\/[^\s"')]*?(?:X-Amz-|Signature=)[^\s"')]*/gi, '[signed-url]'],
  [/(\bhttps?:\/\/[^\s"'?#)]+)\?[^\s"')]*/g, '$1?[query]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b[a-z0-9._-]{2,}@(?:ok[a-z]+|ybl|ibl|axl|paytm|upi|apl|sbi|hdfcbank|icici|axisbank)\b/gi, '[upi-id]'],
  [/(?<![A-Za-z0-9])\+?\d[\d\s().-]{8,}\d(?![A-Za-z0-9])/g, '[number]'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '[id]'],
]

export function scrub(input: unknown, max = MAX_MESSAGE): string {
  let s = typeof input === 'string' ? input : input == null ? '' : (() => { try { return String(input) } catch { return '' } })()
  for (const [re, to] of RULES) s = s.replace(re, to)
  s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

/** Keeps stack frames only (function and file:line), never source text, with paths shortened and scrubbed. */
export function scrubStack(stack: unknown): string {
  if (typeof stack !== 'string') return ''
  const lines = stack.split('\n').slice(1).map((l) => l.trim()).filter((l) => l.startsWith('at ')).slice(0, 12)
    .map((l) => l.replace(/\(?(?:file:\/\/)?\/[^():]*?\/(node_modules\/[^():]+|src\/[^():]+|\.next\/[^():]+)/g, '($1').replace(/\(?(?:file:\/\/)?\/[^():]*\/([^/():]+:\d+:\d+)\)?/g, '($1)'))
  return scrub(lines.join('\n'), MAX_STACK)
}

/** Only these context keys are kept, and only as short scalars. */
const CONTEXT_KEYS = new Set(['orderId', 'orderNumber', 'productId', 'collection', 'route', 'method', 'statusCode', 'provider', 'step', 'job', 'event', 'kind', 'userId', 'staffId'])
export function safeContext(ctx: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  if (!ctx || typeof ctx !== 'object') return out
  for (const [k, v] of Object.entries(ctx as Record<string, unknown>)) {
    if (!CONTEXT_KEYS.has(k)) continue
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v
    else if (typeof v === 'string') out[k] = scrub(v, 80)
  }
  return out
}

/** A reference to the affected record that is safe to show: kind plus id only, never names, emails or addresses. */
export function entityRef(ctx: Record<string, string | number | boolean>): string {
  if (ctx.orderId != null) return `order:${String(ctx.orderId).replace(/[^\w-]/g, '').slice(0, 20)}`
  if (ctx.productId != null) return `product:${String(ctx.productId).replace(/[^\w-]/g, '').slice(0, 20)}`
  if (ctx.staffId != null) return `staff:${String(ctx.staffId).replace(/[^\w-]/g, '').slice(0, 20)}`
  return ''
}
