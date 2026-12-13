/**
 * B04A / AUD-03 — recursive redaction and minimisation. PURE: no I/O, no database, never throws.
 *
 * Two layers:
 *  1. `sanitizeBySchema` — ALLOWLIST. Only fields declared for an action survive; unknown fields are dropped (counted, never named).
 *  2. `redactDeep`       — DENYLIST + value scanning. Defence in depth after layer 1, and the fallback for free-form data/errors.
 *
 * Nothing here stores or logs raw values. Reports carry COUNTS only.
 */
export const REDACTED = '[redacted]'

export type RedactReport = { redacted: number; dropped: number; truncated: number; unsupported: number }
export const emptyReport = (): RedactReport => ({ redacted: 0, dropped: 0, truncated: 0, unsupported: 0 })

export type RedactOptions = {
  maxDepth?: number
  maxString?: number
  maxArray?: number
  maxKeys?: number
  maxNodes?: number
  /** Redact keys that look like personal data (email, phone, address…). On for free-form data; off after a schema pass. */
  redactPiiKeys?: boolean
}
const DEFAULTS = { maxDepth: 6, maxString: 500, maxArray: 50, maxKeys: 50, maxNodes: 2000 }
const SCAN_LIMIT = 2000 // scan this much of a string for secrets BEFORE truncating, so a cut can never expose a partial secret

// ---------- key classification ----------
const words = (key: string): string[] =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

/** Long, unambiguous fragments: matched against the key with separators removed. */
const SECRET_SUBSTR = [
  'password', 'passwd', 'passphrase', 'secret', 'token', 'apikey', 'authorization', 'cookie', 'session', 'bearer',
  'credential', 'privatekey', 'encryptionkey', 'signingkey', 'accesskey', 'cipher', 'signature', 'hash', 'salt',
  'cardnumber', 'cardnum', 'cardno', 'carddetail', 'cardexp', 'securitycode', 'upipin',
]
/** Raw financial evidence / bank data — never retained. */
const EVIDENCE_SUBSTR = [
  'evidence', 'screenshot', 'receipt', 'bankstatement', 'accountnumber', 'iban', 'upiid', 'paymentresponse',
  'rawbody', 'rawpayload', 'webhookpayload', 'smtp',
]
/** Short fragments are matched as WHOLE WORDS only (substring "pin" would hit "shipping", "otp" would hit "footprint"). */
const SECRET_WORDS = new Set(['pin', 'otp', 'cvv', 'cvc', 'jwt', 'pwd', 'utr', 'vpa', 'pan', 'card', 'mfa', 'iv'])
const PII_SUBSTR = [
  'email', 'phone', 'mobile', 'msisdn', 'address', 'postalcode', 'pincode', 'zipcode', 'dateofbirth', 'birthdate',
  'aadhaar', 'aadhar', 'passport', 'gstin', 'customername', 'fullname', 'firstname', 'lastname', 'recipient', 'contact',
]
const PII_WORDS = new Set(['dob', 'name', 'zip'])
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export function isSensitiveKey(key: string): boolean {
  const w = words(key)
  const joined = w.join('')
  return SECRET_SUBSTR.some((s) => joined.includes(s)) || EVIDENCE_SUBSTR.some((s) => joined.includes(s)) || w.some((x) => SECRET_WORDS.has(x))
}
/** Keys that look like personal data. "name" alone is only treated as PII when combined with a person word (see PII_SUBSTR). */
export function isPiiKey(key: string): boolean {
  const w = words(key)
  const joined = w.join('')
  if (PII_SUBSTR.some((s) => joined.includes(s))) return true
  return w.some((x) => PII_WORDS.has(x) && x !== 'name')
}

// ---------- value scanning ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, REDACTED],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, REDACTED], // JWT
  [/\bBearer\s+[A-Za-z0-9._~+\/=-]{8,}/gi, REDACTED],
  [/\b(?:sk|rk|whsec)_(?:live_|test_)?[A-Za-z0-9]{8,}/g, REDACTED], // Stripe-style secret / webhook secret
  [/\brzp_(?:live|test)_[A-Za-z0-9]{6,}/g, REDACTED],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:@\/]+:[^\s@\/]+@/gi, REDACTED + '@'], // credentials inside a URL
  [/([?&](?:token|key|apikey|api_key|signature|sig|password|secret|code)=)[^&\s]+/gi, '$1' + REDACTED],
]
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const UPI_VPA = /\b[\w.-]{2,}@[a-z]{2,}\b(?!\.)/gi // runs after emails are masked
const OPAQUE = /[A-Za-z0-9_\-+\/=]{32,}/g
const DIGIT_RUN = /(?:\d[ -]?){13,19}/g

export function luhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || !/^\d+$/.test(digits)) return false
  let sum = 0
  let dbl = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (dbl) { d *= 2; if (d > 9) d -= 9 }
    sum += d
    dbl = !dbl
  }
  return sum % 10 === 0
}

export function maskEmail(v: string): string {
  const at = v.lastIndexOf('@')
  if (at < 1) return REDACTED
  const local = v.slice(0, at)
  const domain = v.slice(at + 1)
  const dot = domain.lastIndexOf('.')
  if (dot < 1) return REDACTED
  return local[0] + '***@' + domain[0] + '***' + domain.slice(dot)
}
export function maskPhone(v: string): string {
  const d = v.replace(/\D/g, '')
  return d.length >= 6 ? '*'.repeat(Math.min(d.length - 2, 10)) + d.slice(-2) : REDACTED
}

const stripControl = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')

/**
 * Redacts secret-looking content inside a string, then truncates. `secret` is true when something secret-like was found
 * (emails are masked for minimisation but do not count as a secret); `redacted` is true when anything at all changed.
 */
export function redactString(input: string, maxString = DEFAULTS.maxString): { value: string; redacted: boolean; secret: boolean; truncated: boolean } {
  const before = stripControl(input.length > SCAN_LIMIT ? input.slice(0, SCAN_LIMIT) : input)
  let s = before
  for (const [re, rep] of PATTERNS) s = s.replace(re, rep)
  const s1 = s
  s = s.replace(EMAIL, (m) => maskEmail(m))
  const s2 = s
  s = s.replace(UPI_VPA, REDACTED)
  s = s.replace(OPAQUE, (m) => (UUID.test(m) || (!(/[A-Za-z]/.test(m) && /\d/.test(m)) && m.length < 40) ? m : REDACTED))
  s = s.replace(DIGIT_RUN, (m) => (luhn(m.replace(/[ -]/g, '')) ? REDACTED : m))
  const secret = s1 !== before || s !== s2
  const truncated = input.length > maxString || s.length > maxString
  return { value: s.length > maxString ? s.slice(0, maxString) + '…[truncated]' : s, redacted: s !== before, secret, truncated }
}

/** True when a string contains something secret-like (used to REJECT reasons instead of silently altering them). */
export const looksSecret = (s: string): boolean => redactString(s, SCAN_LIMIT).secret

// ---------- safe error description ----------
export function safeError(err: unknown, maxString = 200): { name: string; code?: string; message: string } {
  try {
    const e = err as any
    const name = typeof e?.name === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(e.name) ? e.name : 'Error'
    const code = typeof e?.code === 'string' && /^[A-Za-z0-9_.-]{1,60}$/.test(e.code) ? e.code : undefined
    const message = typeof e?.message === 'string' ? redactString(e.message, maxString).value : ''
    return code ? { name, code, message } : { name, message }
  } catch {
    return { name: 'Error', message: '' }
  }
}

// ---------- generic recursive redaction ----------
type Walk = { nodes: number; report: RedactReport; seen: WeakSet<object>; o: Required<RedactOptions> }

const isPlain = (v: object): boolean => {
  const p = Object.getPrototypeOf(v)
  return p === Object.prototype || p === null
}

function walk(v: unknown, depth: number, c: Walk): unknown {
  if (v === null || v === undefined) return null
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) { c.report.unsupported++; return '[invalid number]' }
    if (Number.isInteger(v) && Math.abs(v) >= 1e12 && luhn(String(Math.abs(v)))) { c.report.redacted++; return REDACTED }
    return v
  }
  if (typeof v === 'string') {
    const r = redactString(v, c.o.maxString)
    if (r.redacted) c.report.redacted++
    if (r.truncated) c.report.truncated++
    return r.value
  }
  if (typeof v !== 'object') { c.report.unsupported++; return '[unsupported]' } // bigint, symbol, function
  if (++c.nodes > c.o.maxNodes) { c.report.truncated++; return '[truncated]' }
  if (depth >= c.o.maxDepth) { c.report.truncated++; return '[depth limit]' }
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '[invalid date]' : v.toISOString()
  if (v instanceof Error) return safeError(v, c.o.maxString)
  if (c.seen.has(v)) { c.report.unsupported++; return '[circular]' }
  c.seen.add(v)
  try {
    if (Array.isArray(v)) {
      if (v.length > c.o.maxArray) c.report.truncated++
      return v.slice(0, c.o.maxArray).map((x) => walk(x, depth + 1, c))
    }
    if (!isPlain(v)) { c.report.unsupported++; return '[unsupported]' } // Buffer, Map, Set, class instances, binary evidence…
    const out: Record<string, unknown> = {}
    let keys: string[]
    try { keys = Object.keys(v) } catch { c.report.unsupported++; return '[unreadable]' }
    if (keys.length > c.o.maxKeys) { c.report.truncated++; keys = keys.slice(0, c.o.maxKeys) }
    keys.forEach((rawKey, i) => {
      if (DANGEROUS_KEYS.has(rawKey)) { c.report.dropped++; return }
      // A key can itself be a secret (an object keyed by token). Never copy such a key.
      const k = redactString(rawKey, 100)
      const key = k.redacted ? `[redacted-key-${i}]` : k.value
      if (isSensitiveKey(rawKey) || (c.o.redactPiiKeys && isPiiKey(rawKey))) { c.report.redacted++; out[key] = REDACTED; return }
      let child: unknown
      try { child = (v as Record<string, unknown>)[rawKey] } catch { c.report.unsupported++; out[key] = '[unreadable]'; return }
      if (child === undefined) return
      out[key] = walk(child, depth + 1, c)
    })
    return out
  } finally {
    c.seen.delete(v)
  }
}

/** Never throws. Anything it cannot handle becomes a marker, never the raw value. */
export function redactDeep(value: unknown, options: RedactOptions = {}): { value: unknown; report: RedactReport } {
  const report = emptyReport()
  try {
    const o = { ...DEFAULTS, redactPiiKeys: true, ...options } as Required<RedactOptions>
    return { value: walk(value, 0, { nodes: 0, report, seen: new WeakSet(), o }), report }
  } catch {
    report.unsupported++
    return { value: '[redaction-failed]', report }
  }
}

// ---------- schema-aware allowlisting ----------
export type FieldSpec =
  | 'string' | 'text' | 'number' | 'boolean' | 'date' | 'email' | 'phone' | 'id'
  | { enum: readonly string[] }
  | { object: Record<string, FieldSpec> }
  | { array: FieldSpec; max?: number }
export type ObjectSpec = Record<string, FieldSpec>

/** Throws at DEFINITION time if a schema tries to allow a secret/evidence-looking field or a dangerous key. */
export function assertSafeSchema(spec: ObjectSpec, path = ''): void {
  for (const [k, f] of Object.entries(spec)) {
    if (DANGEROUS_KEYS.has(k)) throw new Error(`Audit schema: forbidden field name at ${path}${k}`)
    if (isSensitiveKey(k)) throw new Error(`Audit schema: field "${path}${k}" looks like a secret or raw evidence and cannot be allowlisted`)
    if (typeof f === 'object' && f !== null) {
      if ('object' in f) assertSafeSchema(f.object, `${path}${k}.`)
      else if ('array' in f && typeof f.array === 'object' && f.array !== null && 'object' in f.array) assertSafeSchema(f.array.object, `${path}${k}[].`)
    }
  }
}

const SAFE_ID = /^[A-Za-z0-9_.:-]{1,120}$/

function applySpec(spec: FieldSpec, v: unknown, depth: number, c: Walk): { ok: true; value: unknown } | { ok: false } {
  const bad = () => { c.report.dropped++; return { ok: false } as const }
  if (depth > c.o.maxDepth || ++c.nodes > c.o.maxNodes) { c.report.truncated++; return { ok: false } }
  if (typeof spec === 'string') {
    switch (spec) {
      case 'string': case 'text': case 'email': case 'phone': {
        if (typeof v !== 'string') return bad()
        if (spec === 'email') return { ok: true, value: EMAIL_ONE.test(v) ? maskEmail(v) : REDACTED }
        if (spec === 'phone') return { ok: true, value: maskPhone(v) }
        const r = redactString(v, spec === 'string' ? 200 : c.o.maxString)
        if (r.redacted) c.report.redacted++
        if (r.truncated) c.report.truncated++
        return { ok: true, value: r.value }
      }
      case 'number': {
        if (typeof v !== 'number' || !Number.isFinite(v)) return bad()
        if (Number.isInteger(v) && Math.abs(v) >= 1e12 && luhn(String(Math.abs(v)))) { c.report.redacted++; return { ok: true, value: REDACTED } }
        return { ok: true, value: v }
      }
      case 'boolean': return typeof v === 'boolean' ? { ok: true, value: v } : bad()
      case 'date': {
        const d = v instanceof Date ? v : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null
        return d && !Number.isNaN(d.getTime()) ? { ok: true, value: d.toISOString() } : bad()
      }
      case 'id': return (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && SAFE_ID.test(v)) ? { ok: true, value: v } : bad()
    }
    return bad()
  }
  if ('enum' in spec) return typeof v === 'string' && spec.enum.includes(v) ? { ok: true, value: v } : bad()
  if ('array' in spec) {
    if (!Array.isArray(v)) return bad()
    const max = Math.min(spec.max ?? c.o.maxArray, c.o.maxArray)
    if (v.length > max) c.report.truncated++
    const out: unknown[] = []
    for (const item of v.slice(0, max)) {
      const r = applySpec(spec.array, item, depth + 1, c)
      if (r.ok) out.push(r.value)
    }
    return { ok: true, value: out }
  }
  if ('object' in spec) {
    if (!v || typeof v !== 'object' || Array.isArray(v) || !isPlain(v)) return bad()
    return { ok: true, value: applyObject(spec.object, v as Record<string, unknown>, depth + 1, c) }
  }
  return bad()
}
const EMAIL_ONE = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i

function applyObject(spec: ObjectSpec, v: Record<string, unknown>, depth: number, c: Walk): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  let keys: string[] = []
  try { keys = Object.keys(v) } catch { c.report.unsupported++; return out }
  for (const k of keys) {
    // Unknown (or dangerous) fields are dropped and only COUNTED — the name is not kept, it could itself be sensitive.
    if (DANGEROUS_KEYS.has(k) || !Object.prototype.hasOwnProperty.call(spec, k)) { c.report.dropped++; continue }
    let child: unknown
    try { child = v[k] } catch { c.report.unsupported++; continue }
    if (child === undefined) continue
    const r = applySpec(spec[k], child, depth, c)
    if (r.ok) out[k] = r.value
  }
  return out
}

/**
 * Allowlist-sanitises one `before`/`after` value against an action's field schema, then runs the generic redactor as a
 * second layer (PII-key redaction OFF here: the schema already decided which PII fields are allowed and how they are masked).
 * Never throws. Unsupported input (not a plain object, or no schema) yields `undefined` plus counts.
 */
export function sanitizeBySchema(spec: ObjectSpec | undefined, value: unknown, options: RedactOptions = {}): { value: Record<string, unknown> | undefined; report: RedactReport } {
  const report = emptyReport()
  try {
    if (value === undefined) return { value: undefined, report }
    if (!spec || value === null || typeof value !== 'object' || Array.isArray(value) || !isPlain(value)) { report.dropped++; return { value: undefined, report } }
    const o = { ...DEFAULTS, redactPiiKeys: false, ...options } as Required<RedactOptions>
    const c: Walk = { nodes: 0, report, seen: new WeakSet(), o }
    const first = applyObject(spec, value as Record<string, unknown>, 0, c)
    const second = redactDeep(first, { ...options, redactPiiKeys: false })
    report.redacted += second.report.redacted
    return { value: second.value as Record<string, unknown>, report }
  } catch {
    report.unsupported++
    return { value: undefined, report }
  }
}
