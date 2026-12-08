// T15d: the rule that decides when the admin asks "Confirm this payment by hand?".
// Run: node --import tsx --test tests/confirm-dialog-rule.test.mts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MANUAL_PAID, NEVER_PAID, needsPaymentConfirmation as ask } from '../src/lib/manualConfirmRule.ts'

test('asks when a never-paid order is moved to a paid status', () => {
  for (const saved of NEVER_PAID) for (const chosen of MANUAL_PAID) assert.equal(ask(saved, chosen, null), true, `${saved} -> ${chosen}`)
})
test('does not ask for other changes', () => {
  assert.equal(ask('awaiting_payment', 'awaiting_payment'), false, 'no change')
  assert.equal(ask('awaiting_payment', 'cancelled'), false, 'cancelling')
  assert.equal(ask('awaiting_payment', 'expired'), false)
  assert.equal(ask('awaiting_payment', 'refunded'), false)
  assert.equal(ask('paid', 'packed'), false, 'already paid')
  assert.equal(ask('packed', 'shipped'), false)
  assert.equal(ask('shipped', 'delivered'), false)
  assert.equal(ask('delivered', 'refunded'), false)
})
test('does not ask once a paid time is recorded (it was paid before)', () => {
  assert.equal(ask('cancelled', 'paid', '2026-12-01T10:00:00.000Z'), false)
})
test('does not ask with missing values', () => {
  assert.equal(ask(undefined, 'paid'), false); assert.equal(ask(null, 'paid'), false)
  assert.equal(ask('awaiting_payment', undefined), false); assert.equal(ask('awaiting_payment', null), false)
})
test('the server and the admin screen share one list of "paid" statuses', async () => {
  const flow = await import('../src/lib/orderFlow.ts')
  assert.deepEqual(flow.MANUAL_PAID, MANUAL_PAID)
})
