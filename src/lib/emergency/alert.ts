import nodemailer from 'nodemailer'
import { readJson, remove, writeJson } from './store'

/**
 * Emergency alert email that does NOT touch the database: the normal path reads Email settings and Super Admins from it, so it
 * cannot run while the database is down. This one uses only environment variables and a local list of recipients.
 *
 *  Recipients: ALERT_EMAILS (comma separated) plus the active Super Admin emails the scheduler last copied to local disk.
 *  Sender (first that is configured wins):
 *    - Resend:  RESEND_API_KEY + ALERT_FROM_EMAIL (an address on a domain verified in Resend)
 *    - Google:  EMAIL_USER + EMAIL_APP_PASSWORD (optionally EMAIL_SMTP_HOST / _PORT / _SECURE)
 *  Never throws, and says nothing about the error beyond "the database is not answering".
 */
const RECIPIENTS = 'recipients.json'
const SENT = 'alert-sent.json'
const MIN_GAP_MS = 6 * 3600_000 // one email per outage; a flapping database cannot spam

export function rememberRecipients(emails: string[]) {
  const clean = [...new Set(emails.map((e) => String(e || '').trim().toLowerCase()).filter((e) => /^\S+@\S+\.\S+$/.test(e)))]
  if (clean.length) writeJson(RECIPIENTS, { savedAt: new Date().toISOString(), emails: clean })
}

export function emergencyRecipients(): string[] {
  const fromEnv = (process.env.ALERT_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  const saved = readJson<{ emails: string[] }>(RECIPIENTS)?.emails ?? []
  return [...new Set([...fromEnv, ...saved])]
}

/** Call when the database answers again, so the next outage can send a new alert. */
export const clearEmergencyAlertMark = () => remove(SENT)

export async function sendEmergencyAlert(subject: string, text: string): Promise<{ sent: number; skipped?: string }> {
  try {
    const mark = readJson<{ at: string }>(SENT)
    if (mark && Date.now() - Date.parse(mark.at) < MIN_GAP_MS) return { sent: 0, skipped: 'already alerted for this outage' }
    const to = emergencyRecipients()
    if (!to.length) return { sent: 0, skipped: 'no recipients (set ALERT_EMAILS)' }
    const brand = (process.env.APP_ENV || process.env.NODE_ENV || 'app')
    const subj = `[${brand}] ${subject}`
    let sent = 0

    if (process.env.RESEND_API_KEY && process.env.ALERT_FROM_EMAIL) {
      for (const addr of to) {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST', signal: AbortSignal.timeout(10_000),
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: process.env.ALERT_FROM_EMAIL, to: [addr], subject: subj, text }),
        }).catch(() => null)
        if (r?.ok) sent++
      }
    } else if (process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD) {
      const transport = nodemailer.createTransport({
        host: process.env.EMAIL_SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.EMAIL_SMTP_PORT || 465),
        secure: (process.env.EMAIL_SMTP_SECURE ?? 'true') !== 'false',
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_APP_PASSWORD },
        connectionTimeout: 10_000, socketTimeout: 15_000,
      })
      for (const addr of to) { try { await transport.sendMail({ from: process.env.EMAIL_USER, to: addr, subject: subj, text }); sent++ } catch { /* try the next */ } }
    } else {
      return { sent: 0, skipped: 'no env email credentials (RESEND_API_KEY + ALERT_FROM_EMAIL, or EMAIL_USER + EMAIL_APP_PASSWORD)' }
    }
    if (sent) writeJson(SENT, { at: new Date().toISOString() })
    return { sent }
  } catch { return { sent: 0, skipped: 'error while sending' } }
}
