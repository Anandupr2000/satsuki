// Renders any email with sample data, exactly as it would be sent, without sending anything (admin preview).
import { buildTemplated, getTemplates } from './email'
import { inviteHtml, resetHtml, noticeHtml } from './rbac/staffMail'

const SAMPLE = {
  name: 'Asha', orderNumber: 'SK-1042', total: '₹2,499.00',
  trackingLink: 'https://example.com/track/SK-1042?t=sample-private-token',
  createAccountLink: 'https://example.com/account/create?t=sample',
  accountOrderLink: 'https://example.com/account/orders/SK-1042',
  setupLink: 'https://example.com/account/setup?token=sample-setup-token',
  resetLink: 'https://example.com/account/reset-password?token=sample-reset-token',
  verifyLink: 'https://example.com/account/verify?e=asha%40example.com&x=sample',
  orderLink: 'https://example.com/account/orders/SK-1042',
  item: 'Dusty Rose (Mint Green)',
  productLink: 'https://example.com/product/dusty-rose',
  shippingDetails: 'Courier: Sample Express\nTracking number: SE123456789\n\n',
}

export const PREVIEW_LABELS: Record<string, string> = {
  'order-guest': 'Order received (guest)', 'order-setup': 'Order received (account setup)', 'order-account': 'Order received (account)',
  'password-reset': 'Password reset', 'verify-email': 'Email confirmation',
  'order-shipped': 'Order dispatched', 'order-delivered': 'Order delivered', 'order-cancelled': 'Order cancelled', 'order-refunded': 'Order refunded',
  'back-in-stock': 'Back in stock',
  'staff-invite': 'Staff invitation', 'staff-reset': 'Staff password reset', 'staff-alert': 'Staff security alert',
}

export async function previewEmail(payload: any, key: string): Promise<{ subject: string; text: string; html: string } | null> {
  const t: any = await getTemplates(payload)
  const go = (tpl: { subject: string; body: string }, kind: string, vars: Record<string, string> = SAMPLE) => buildTemplated({ subject: tpl.subject, body: tpl.body, kind, vars })
  switch (key) {
    case 'order-guest': return go({ subject: t.orderReceived.subject, body: t.orderReceived.bodyGuest }, 'order-received')
    case 'order-setup': return go({ subject: t.orderReceived.subject, body: t.orderReceived.bodySetup }, 'setup-resend')
    case 'order-account': return go({ subject: t.orderReceived.subject, body: t.orderReceived.bodyAccount }, 'order-received')
    case 'back-in-stock': return go(t.backInStock, 'back-in-stock', { item: SAMPLE.item, productLink: SAMPLE.productLink })
    case 'password-reset': return go(t.passwordReset, 'password-reset')
    case 'verify-email': return go(t.verifyEmail, 'verify-email')
    case 'order-shipped': case 'order-delivered': case 'order-cancelled': case 'order-refunded':
      return go(t.orderStatus[key.slice(6)], key)
    case 'staff-invite': return { subject: 'Your SATSUKI staff invitation', text: 'You have been invited to the SATSUKI admin.\nChoose your password within 24 hours:\nhttps://admin.example.com/staff/accept?token=sample', html: inviteHtml('https://admin.example.com/staff/accept?token=sample', { role: 'orderManager' }) }
    case 'staff-reset': return { subject: 'Reset your SATSUKI staff password', text: 'Use this link within 30 minutes to choose a new password:\nhttps://admin.example.com/staff/reset?token=sample', html: resetHtml('https://admin.example.com/staff/reset?token=sample', 'We received a request to choose a new password for your staff account. Use the button below within 30 minutes.') }
    case 'staff-alert': { const text = 'A new sign-in to a Super Administrator account was detected.'; return { subject: 'Security alert', text, html: noticeHtml('Security alert', text) } }
  }
  return null
}
