import nodemailer from 'nodemailer'
import { decryptSecret } from './crypto'
import { EMAIL_DEFAULTS } from './emailTemplates'
import { mergeDefaults } from './accountText'
import { getSite } from './site'
import { classify, type Failure } from './delivery/core'

export type SendInput = { to: string; subject: string; text: string; html: string; kind: string }
// `failure` (T36) tells the outbox whether a retry is sensible. Existing callers ignore it.
export type Result = { ok: boolean; error?: string; failure?: Failure }

async function loadSettings(payload: any) {
  const raw: any = await payload.findGlobal({ slug: 'email-settings', depth: 0, context: { readSecrets: true } }).catch(() => ({}))
  return raw || {}
}

export async function getTemplates(payload: any) {
  const raw = await loadSettings(payload)
  return mergeDefaults(EMAIL_DEFAULTS, raw.templates)
}

const clean = (e: unknown) => String((e as any)?.message || e || 'Unknown error').replace(/\s+/g, ' ').slice(0, 300)

async function record(payload: any, input: SendInput, provider: string, res: Result) {
  try {
    await payload.create({
      collection: 'email-log',
      data: { to: input.to, kind: input.kind, provider, status: res.ok ? 'sent' : 'failed', error: res.error || '' },
    })
    await payload.updateGlobal({
      slug: 'email-settings',
      data: res.ok ? { lastSuccessAt: new Date().toISOString(), lastError: '' } : { lastError: `${input.kind}: ${res.error}`.slice(0, 300) },
    })
  } catch {
    // logging must never break an order or a login
  }
}

/** Sends one email through the provider chosen in Email settings. Never throws. */
export async function sendEmail(payload: any, input: SendInput): Promise<Result> {
  const s = await loadSettings(payload)
  const provider: string = s.provider || 'none'
  let res: Result

  try {
    if (provider === 'none') {
      res = { ok: false, error: 'Email is not set up yet (Email settings → Provider).', failure: 'transient' }
    } else {
      const limit = Number(s.dailyLimit) > 0 ? Number(s.dailyLimit) : 400
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
      const sent = await payload.count({ collection: 'email-log', where: { and: [{ status: { equals: 'sent' } }, { createdAt: { greater_than: since } }] } })
      if (sent.totalDocs >= limit) {
        res = { ok: false, error: `Daily send limit of ${limit} reached.`, failure: 'transient' }
      } else if (provider === 'google') {
        res = await viaGoogle(s, input)
      } else if (provider === 'resend') {
        res = await viaResend(s, input)
      } else {
        res = { ok: false, error: `Unknown provider "${provider}".`, failure: 'transient' }
      }
    }
  } catch (e) {
    res = { ok: false, error: clean(e), failure: classify(e as any) }
  }

  await record(payload, input, provider, res)
  return res
}

function fromHeader(s: any, fallback: string) {
  const name = (s.senderName || 'SATSUKI').replace(/["<>\r\n]/g, '')
  return `"${name}" <${s.senderEmail || fallback}>`
}

async function viaGoogle(s: any, input: SendInput): Promise<Result> {
  const user = s.googleUser || process.env.EMAIL_USER
  const pass = s.googleAppPassword ? decryptSecret(s.googleAppPassword) : process.env.EMAIL_APP_PASSWORD
  if (!user || !pass) return { ok: false, error: 'Google account address or App Password is missing.', failure: 'transient' }
  const transport = nodemailer.createTransport({
    host: process.env.EMAIL_SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.EMAIL_SMTP_PORT || 465),
    secure: (process.env.EMAIL_SMTP_SECURE ?? 'true') !== 'false',
    auth: { user, pass },
  })
  try {
    await transport.sendMail({
      from: fromHeader(s, user),
      replyTo: s.replyTo || undefined,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: clean(e), failure: classify(e as any) }
  }
}

async function viaResend(s: any, input: SendInput): Promise<Result> {
  const key = s.resendApiKey ? decryptSecret(s.resendApiKey) : process.env.RESEND_API_KEY
  if (!key) return { ok: false, error: 'Resend API key is missing.', failure: 'transient' }
  if (!s.senderEmail) return { ok: false, error: 'Sender email is missing (it must be on a domain verified in Resend).', failure: 'transient' }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: fromHeader(s, s.senderEmail),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      reply_to: s.replyTo || undefined,
    }),
  })
  if (r.ok) return { ok: true }
  const body = await r.text().catch(() => '')
  return { ok: false, error: `Resend ${r.status}: ${body}`.slice(0, 300), failure: classify({ status: r.status }) }
}

// ---- Template rendering ----
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const LINK_KEYS = ['trackingLink', 'createAccountLink', 'accountOrderLink', 'setupLink', 'resetLink', 'verifyLink', 'orderLink']

export function renderTemplate(tpl: string, vars: Record<string, string>, brand: { name: string; colour: string }) {
  // text version: plain substitution
  const text = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))
  // html version: escape everything first, then insert links and values safely
  const html = esc(tpl)
    .replace(/\{(\w+)\}/g, (m, k) => {
      if (!(k in vars)) return m
      return LINK_KEYS.includes(k) ? `<a href="${esc(vars[k])}" style="color:${brand.colour}">${esc(vars[k])}</a>` : esc(vars[k])
    })
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${p.replace(/\n/g, '<br>')}</p>`)
    .join('')
  const wrapped = `<div style="font-family:Georgia,serif;color:#3f2a1c;max-width:560px;margin:0 auto;padding:24px;line-height:1.6"><div style="font-size:22px;letter-spacing:.08em;color:${brand.colour};margin-bottom:24px">${esc(brand.name)}</div>${html}</div>`
  return { text, html: wrapped }
}

/** Renders a template to a ready-to-send subject/text/html. Used at send time, so private links are never stored. */
export async function buildTemplated(opts: { subject: string; body: string; vars: Record<string, string> }) {
  const site: any = await getSite()
  const vars = { brand: site.brandName, ...opts.vars }
  const brand = { name: site.brandName, colour: site.theme?.brand || '#774b30' }
  const subject = opts.subject.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (vars as any)[k] : m))
  const { text, html } = renderTemplate(opts.body, vars, brand)
  return { subject, text, html }
}

export async function sendTemplated(
  payload: any,
  opts: { to: string; kind: string; subject: string; body: string; vars: Record<string, string> },
): Promise<Result> {
  const mail = await buildTemplated(opts)
  return sendEmail(payload, { to: opts.to, kind: opts.kind, ...mail })
}
