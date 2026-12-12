/**
 * Staff password policy (instructions section 4):
 *  - at least 12 characters, at most 256 (so password managers and 64+ character passphrases all work; no
 *    truncation, spaces allowed), with an uppercase letter, a lowercase letter, a number and a symbol;
 *  - common and known-compromised passwords rejected: a built-in list plus easy patterns, and an optional
 *    pluggable checker (`setBreachChecker`) so a breached-password service can be added without changing callers;
 *  - no routine forced rotation (nothing here expires a password).
 * Hashing is done by Payload (salted PBKDF2), see the B03 report for the iteration-count finding.
 */
export const PASSWORD_MIN = 12
export const PASSWORD_MAX = 256

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'qwerty', 'qwerty123', 'qwertyuiop',
  'letmein', 'welcome', 'welcome1', 'welcome123', 'admin', 'admin123', 'administrator', 'iloveyou', 'monkey', 'dragon', 'football',
  'baseball', 'sunshine', 'princess', 'shadow', 'master', 'superman', 'trustno1', 'abc123', '123456', '1234567', '12345678',
  '123456789', '1234567890', '111111', '000000', '123123', '654321', 'changeme', 'changeit', 'default', 'secret', 'login',
  'satsuki', 'satsuki123', 'store', 'shop', 'india', 'kerala', 'cochin', 'kochi',
])

export type PolicyResult = { ok: true } | { ok: false; problems: string[] }
export type BreachChecker = (password: string) => Promise<boolean> | boolean
let breachChecker: BreachChecker | null = null
/** Optional extra check; return true when the password is known to be compromised. A throwing checker is ignored (fails open) so an outage cannot lock staff out. */
export const setBreachChecker = (fn: BreachChecker | null) => { breachChecker = fn }

const BAD_WORDS = ['password', 'satsuki', 'qwerty', 'letmein', 'welcome', 'iloveyou', 'administrator']
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const leet = (s: string) => squash(s.toLowerCase().replace(/@/g, 'a').replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e').replace(/\$/g, 's').replace(/5/g, 's'))

export async function checkPassword(password: unknown, context: { email?: string; name?: string } = {}): Promise<PolicyResult> {
  const problems: string[] = []
  if (typeof password !== 'string') return { ok: false, problems: ['Enter a password.'] }
  if (password.length < PASSWORD_MIN) problems.push(`Use at least ${PASSWORD_MIN} characters.`)
  if (password.length > PASSWORD_MAX) problems.push(`Use at most ${PASSWORD_MAX} characters.`)
  if (!/[A-Z]/.test(password)) problems.push('Include an uppercase letter.')
  if (!/[a-z]/.test(password)) problems.push('Include a lowercase letter.')
  if (!/[0-9]/.test(password)) problems.push('Include a number.')
  if (!/[^A-Za-z0-9]/.test(password)) problems.push('Include a symbol.')

  const flat = squash(password)
  const flatLeet = leet(password)
  // Whole-password matches for short common entries; containing a well-known word anywhere is rejected too.
  const near = (f: string, sc: string) => f === sc || (f.length - sc.length <= 4 && f.includes(sc))
  const hit = [...COMMON].some((c) => { const sc = squash(c); return sc.length >= 5 && (near(flat, sc) || near(flatLeet, sc)) }) ||
    BAD_WORDS.some((w) => flat.includes(w) || flatLeet.includes(w))
  if (hit) problems.push('That password is too common. Choose something less guessable.')
  if (/(.)\1{3,}/.test(password) || /^(.{1,3})\1{3,}$/.test(password)) problems.push('Avoid repeated characters.')
  if (/(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|asdf|zxcv)/i.test(password)) problems.push('Avoid simple sequences.')
  const local = squash(String(context.email ?? '').split('@')[0])
  if (local.length >= 4 && flat.includes(local)) problems.push('Do not include your email name.')
  const nm = squash(String(context.name ?? ''))
  if (nm.length >= 4 && flat.includes(nm)) problems.push('Do not include your name.')

  if (!problems.length && breachChecker) {
    try { if (await breachChecker(password)) problems.push('That password has appeared in a data breach. Choose a different one.') } catch { /* fail open */ }
  }
  return problems.length ? { ok: false, problems } : { ok: true }
}
