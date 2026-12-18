import test from 'node:test'
import assert from 'node:assert/strict'
import { renderEmailCard } from '../src/lib/emailLayout.ts'
import { renderTemplate } from '../src/lib/emailRender.ts'
import { EMAIL_DEFAULTS } from '../src/lib/emailTemplates.ts'

const brand = { name: 'SATSUKI', colour: '#774b30' }
const vars = { name: '<script>x</script>', orderNumber: 'SK-1', total: '₹10', brand: 'SATSUKI', trackingLink: 'https://s.test/t?a=1&b=2', createAccountLink: 'https://s.test/c', accountOrderLink: 'https://s.test/o', setupLink: 'https://s.test/s', resetLink: 'https://s.test/r', verifyLink: 'https://s.test/v', orderLink: 'https://s.test/ord', shippingDetails: '' }

test('card escapes content and refuses non-http links', () => {
  const h = renderEmailCard({ brand: '<b>', badge: 'x', title: '<i>', cta: { label: 'Go', url: 'javascript:alert(1)' } })
  assert.ok(!h.includes('<b>') && !h.includes('<i>') && !h.includes('javascript:'))
})

test('every default template renders a card with CTA and an escaped name', () => {
  const bodies: [string, string][] = [
    ['order-received', EMAIL_DEFAULTS.orderReceived.bodyGuest], ['setup-resend', EMAIL_DEFAULTS.orderReceived.bodySetup], ['order-received', EMAIL_DEFAULTS.orderReceived.bodyAccount],
    ['password-reset', EMAIL_DEFAULTS.passwordReset.body], ['verify-email', EMAIL_DEFAULTS.verifyEmail.body],
    ...Object.entries(EMAIL_DEFAULTS.orderStatus).map(([k, v]) => [`order-${k}`, v.body] as [string, string]),
  ]
  for (const [kind, body] of bodies) {
    const { html, text } = renderTemplate(body, vars, brand, kind)
    assert.ok(html.includes('<a href="https://'), kind)
    assert.ok(!html.includes('<script>'), kind)
    assert.ok(text.includes('https://'), kind)
  }
  const { html } = renderTemplate(EMAIL_DEFAULTS.passwordReset.body, vars, brand, 'password-reset')
  assert.ok(html.includes('If you did not ask for this'))
  assert.ok(html.includes('https://s.test/r'))
})
