// When does choosing a status in the admin count as "confirming a payment by hand"?
// Pure and import-free, so the admin screen (browser) and the server hook can share one rule.

/** Statuses a person can choose that mean "the money has been received". */
export const MANUAL_PAID = ['paid', 'packed', 'shipped', 'delivered']

/** Statuses an order can be in when no payment was ever confirmed. */
export const NEVER_PAID = ['awaiting_payment', 'expired', 'payment_failed', 'cancelled']

/**
 * True when a staff member is moving an order that was never paid to a paid status. The admin asks for
 * confirmation first. (The server hook has the final say, using the order's full history.)
 */
export function needsPaymentConfirmation(
  savedStatus: string | null | undefined,
  chosenStatus: string | null | undefined,
  paidAt?: string | null,
): boolean {
  return Boolean(savedStatus && NEVER_PAID.includes(savedStatus) && !paidAt && chosenStatus && MANUAL_PAID.includes(chosenStatus))
}