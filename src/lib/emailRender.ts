import { isHttpUrl, renderEmailCard } from './emailLayout'

// Which link is the main button, in priority order.
const CTA_ORDER = ['setupLink', 'resetLink', 'verifyLink', 'orderLink', 'accountOrderLink', 'trackingLink', 'createAccountLink', 'productLink']

type Meta = { badge: string; title: string; cta: string; icons?: [string, string, string]; validity?: string }
const META: Record<string, Meta> = {
  'back-in-stock': { badge: 'Back in Stock', title: 'It is back', cta: 'View the piece', icons: ['✦', '↗', '✔'] },
  'order-received': { badge: 'Order Confirmed', title: 'Thank you for your order', cta: 'Track your order', icons: ['🛍', '↗', '✔'] },
  'setup-resend': { badge: 'Account Setup', title: 'Finish setting up your account', cta: 'Choose your password', icons: ['✦', '🔑', '✔'], validity: '24h · Single use' },
  'password-reset': { badge: 'Password Reset', title: 'Reset your password', cta: 'Choose a new password', icons: ['🔑', '↗', '✔'], validity: '1h · Single use' },
  'verify-email': { badge: 'Verify Email', title: 'Confirm your email address', cta: 'Confirm email', icons: ['✉', '↗', '✔'], validity: '3 days' },
  'order-shipped': { badge: 'Order Update', title: 'Your order is on its way', cta: 'View your order', icons: ['🛍', '🚚', '✔'] },
  'order-delivered': { badge: 'Order Update', title: 'Your order is marked as delivered', cta: 'View your order', icons: ['🛍', '🚚', '✔'] },
  'order-cancelled': { badge: 'Order Update', title: 'Your order has been cancelled', cta: 'View your order' },
  'order-refunded': { badge: 'Order Update', title: 'A refund has been recorded', cta: 'View your order' },
}
const DEFAULT_META: Meta = { badge: 'Notification', title: '', cta: 'Open link' }

export function renderTemplate(tpl: string, vars: Record<string, string>, brand: { name: string; colour: string }, kind = '') {
  // text version: plain substitution
  const text = tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))

  const meta = META[kind] ?? DEFAULT_META
  const ctaKey = CTA_ORDER.find((k) => tpl.includes(`{${k}}`) && isHttpUrl(vars[k] || ''))
  const ctaUrl = ctaKey ? vars[ctaKey] : ''
  const isUrlLine = (l: string) => isHttpUrl(l.trim())

  let footnote = ''
  const paragraphs: string[] = []
  for (const para of text.split(/\n{2,}/)) {
    if (/ignore (this|the) email|did not ask for this|not expecting/i.test(para) && !footnote && paragraphs.length) {
      // keep any other sentences, move the "ignore" sentence to the footnote
      const sentences = para.split(/(?<=\.)\s+/)
      const keep = sentences.filter((s) => !/ignore|did not ask|not expecting/i.test(s)).join(' ').trim()
      footnote = sentences.filter((s) => /ignore|did not ask|not expecting/i.test(s)).join(' ').trim()
      if (keep) paragraphs.push(keep)
      continue
    }
    const lines = para.split('\n').filter((l) => !(ctaUrl && l.trim() === ctaUrl))
    if (lines.join('').trim()) paragraphs.push(lines.join('\n'))
  }

  const details: { label: string; value: string }[] = []
  if (vars.orderNumber) details.push({ label: 'Order', value: vars.orderNumber })
  if (vars.total) details.push({ label: 'Total', value: vars.total })
  if (meta.validity) details.push({ label: 'Link validity', value: meta.validity })

  const html = renderEmailCard({
    brand: brand.name,
    colour: brand.colour,
    badge: meta.badge,
    title: meta.title || (vars.orderNumber ? `Order ${vars.orderNumber}` : brand.name),
    paragraphs,
    details,
    cta: ctaUrl ? { label: meta.cta, url: ctaUrl } : undefined,
    footnote: footnote || undefined,
    icons: meta.icons,
  })
  return { text, html }
}

