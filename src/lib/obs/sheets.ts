import { createSign } from 'node:crypto'

/**
 * OBS-01 Google Sheets adapter. Reporting destination only: nothing is ever read back into the app (except looking up our
 * own row numbers to avoid duplicates). Authentication is a Google SERVICE ACCOUNT (least privilege: no project roles; the
 * sheet is shared with its email as Editor on that one file). No googleapis package: a signed JWT is exchanged for a
 * short-lived token. The key is encrypted at rest (ObservabilitySettings) and never logged.
 */
export type ServiceAccount = { client_email: string; private_key: string; token_uri: string }
export const SCOPE = 'https://www.googleapis.com/auth/spreadsheets'

export function parseServiceAccount(text: string): ServiceAccount | null {
  try {
    const j = JSON.parse(text)
    if (!j || typeof j.client_email !== 'string' || typeof j.private_key !== 'string') return null
    if (!/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(j.client_email) && !/^[^@\s]+@[^@\s]+$/.test(j.client_email)) return null
    if (!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(j.private_key)) return null
    const token_uri = typeof j.token_uri === 'string' && /^https:\/\//.test(j.token_uri) ? j.token_uri : 'https://oauth2.googleapis.com/token'
    return { client_email: j.client_email, private_key: j.private_key, token_uri }
  } catch { return null }
}

export function spreadsheetIdFromUrl(url: string): string | null {
  const m = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})(?:[/?#]|$)/.exec(url.trim())
  return m ? m[1] : null
}

export const TABS = ['ERROR_OVERVIEW', 'CHECKOUT_ERRORS', 'PAYMENT_ERRORS', 'UPI_ERRORS', 'AUTH_ERRORS', 'ORDER_ERRORS', 'EMAIL_ERRORS', 'INVENTORY_ERRORS', 'CMS_ADMIN_ERRORS', 'API_SERVER_ERRORS', 'FRONTEND_ERRORS', 'SYSTEM_ERRORS', 'SHEETS_DELIVERY_ERRORS'] as const
export type Tab = (typeof TABS)[number]
export const TAB_FOR: Record<string, Tab> = { checkout: 'CHECKOUT_ERRORS', payment: 'PAYMENT_ERRORS', upi: 'UPI_ERRORS', auth: 'AUTH_ERRORS', order: 'ORDER_ERRORS', email: 'EMAIL_ERRORS', inventory: 'INVENTORY_ERRORS', cms_admin: 'CMS_ADMIN_ERRORS', api_server: 'API_SERVER_ERRORS', frontend: 'FRONTEND_ERRORS', system: 'SYSTEM_ERRORS' }
export const HEADER = ['Time (UTC)', 'Event ID', 'Correlation ID', 'Module', 'Category', 'Severity', 'Environment', 'Message', 'Stack', 'Operation', 'Entity', 'Fingerprint', 'First seen', 'Last seen', 'Count', 'Status']
export const FINGERPRINT_COL = 'L'
export const DELIVERY_HEADER = ['Time (UTC)', 'Failures since last success', 'First failure', 'Last problem']

export type SheetsFailure = 'auth' | 'quota' | 'transient' | 'permanent'
export class SheetsError extends Error { constructor(public kind: SheetsFailure, public status: number, message: string) { super(message) } }

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const cell = (v: unknown) => String(v ?? '').slice(0, 5000)

export type SheetsConfig = { spreadsheetId: string; account: ServiceAccount; fetchImpl?: typeof fetch; apiBase?: string; tokenUrl?: string }
// The endpoints can only be redirected (to a test server) outside production.
const dev = () => process.env.NODE_ENV !== 'production'
export const defaultApiBase = () => (dev() && process.env.GOOGLE_SHEETS_API_BASE) || 'https://sheets.googleapis.com'
export const defaultTokenUrl = (fromKey: string) => (dev() && process.env.GOOGLE_TOKEN_URL) || fromKey

export class SheetsClient {
  private token: { value: string; exp: number } | null = null
  private f: typeof fetch
  private base: string
  constructor(private cfg: SheetsConfig) { this.f = cfg.fetchImpl ?? fetch; this.base = (cfg.apiBase ?? defaultApiBase()).replace(/\/+$/, '') }

  private async accessToken(now = Date.now()): Promise<string> {
    if (this.token && this.token.exp - 60_000 > now) return this.token.value
    const uri = this.cfg.tokenUrl ?? defaultTokenUrl(this.cfg.account.token_uri)
    const iat = Math.floor(now / 1000)
    const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const claim = b64(JSON.stringify({ iss: this.cfg.account.client_email, scope: SCOPE, aud: uri, iat, exp: iat + 3600 }))
    let sig: string
    try { sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(this.cfg.account.private_key).toString('base64url') } catch { throw new SheetsError('auth', 0, 'The saved service-account key could not be used to sign.') }
    let res: Response
    try { res = await this.f(uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }) }) } catch { throw new SheetsError('transient', 0, 'Could not reach Google sign-in.') }
    if (!res.ok) throw new SheetsError(res.status >= 500 || res.status === 429 ? 'transient' : 'auth', res.status, `Google sign-in refused the key (HTTP ${res.status}).`)
    const j: any = await res.json().catch(() => ({}))
    if (!j.access_token) throw new SheetsError('auth', res.status, 'Google sign-in gave no token.')
    this.token = { value: String(j.access_token), exp: now + Number(j.expires_in || 3600) * 1000 }
    return this.token.value
  }

  private async call(method: string, path: string, body?: unknown): Promise<any> {
    const token = await this.accessToken()
    let res: Response
    try { res = await this.f(`${this.base}/v4/spreadsheets/${this.cfg.spreadsheetId}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }) } catch { throw new SheetsError('transient', 0, 'Could not reach Google Sheets.') }
    if (res.ok) return res.json().catch(() => ({}))
    if (res.status === 401) this.token = null
    const kind: SheetsFailure = res.status === 429 ? 'quota' : res.status >= 500 ? 'transient' : res.status === 401 || res.status === 403 ? 'auth' : 'permanent'
    // Only the status is kept: Google's message can echo request data.
    throw new SheetsError(kind, res.status, `Google Sheets answered HTTP ${res.status}${res.status === 403 ? ' (is the sheet shared with the service account as Editor?)' : res.status === 404 ? ' (sheet not found: check the link)' : ''}.`)
  }

  async ensureTabs(): Promise<void> {
    const meta = await this.call('GET', '?fields=sheets.properties.title')
    const have = new Set<string>((meta.sheets ?? []).map((s: any) => s.properties?.title))
    const missing = TABS.filter((t) => !have.has(t))
    if (!missing.length) return
    await this.call('POST', ':batchUpdate', { requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) })
    await this.call('POST', '/values:batchUpdate', { valueInputOption: 'RAW', data: missing.map((t) => ({ range: `${t}!A1`, values: [t === 'SHEETS_DELIVERY_ERRORS' ? DELIVERY_HEADER : HEADER] })) })
  }

  /** Appends rows; returns the sheet row number of the first appended row. */
  async append(tab: Tab, rows: unknown[][]): Promise<number> {
    const r = await this.call('POST', `/values/${encodeURIComponent(tab)}!A:P:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows.map((row) => row.map(cell)) })
    const m = /!(?:[A-Z]+)(\d+)(?::|$)/.exec(String(r?.updates?.updatedRange ?? ''))
    if (!m) throw new SheetsError('transient', 0, 'Could not tell which row was written.')
    return Number(m[1])
  }

  async update(tab: Tab, items: { row: number; values: unknown[] }[]): Promise<void> {
    if (!items.length) return
    await this.call('POST', '/values:batchUpdate', { valueInputOption: 'RAW', data: items.map((i) => ({ range: `${tab}!A${i.row}:P${i.row}`, values: [i.values.map(cell)] })) })
  }

  /** Row number whose fingerprint column equals `value` (used only to avoid duplicates after an unclear failure). */
  async findRow(tab: Tab, value: string): Promise<number | null> {
    const r = await this.call('GET', `/values/${encodeURIComponent(tab)}!${FINGERPRINT_COL}1:${FINGERPRINT_COL}20000`)
    const col: string[][] = r.values ?? []
    for (let i = col.length - 1; i >= 1; i--) if (col[i]?.[0] === value) return i + 1
    return null
  }
}

export type SheetRowSource = { lastSeenAt: string; lastEventId: string; lastCorrelationId?: string | null; module: string; category: string; severity: string; environment?: string | null; message: string; stack?: string | null; operation?: string | null; entityRef?: string | null; fingerprint: string; firstSeenAt: string; occurrences: number; status: string }
export const toRow = (e: SheetRowSource): string[] => [e.lastSeenAt, e.lastEventId, e.lastCorrelationId ?? '', e.module, e.category, e.severity, e.environment ?? '', e.message, e.stack ?? '', e.operation ?? '', e.entityRef ?? '', e.fingerprint, e.firstSeenAt, e.lastSeenAt, String(e.occurrences), e.status]
