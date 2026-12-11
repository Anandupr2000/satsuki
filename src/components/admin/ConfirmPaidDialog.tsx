'use client'
import { useDocumentInfo, useField } from '@payloadcms/ui'
import { useEffect, useRef, useState } from 'react'
import { needsPaymentConfirmation } from '../../lib/manualConfirmRule'

/**
 * Sits under the order's Status field. When a staff member moves an order that was never paid to Paid (or
 * a later step), it asks them to confirm first. Cancel puts the saved status back; Confirm keeps the choice
 * (the order is only changed when they press Save). Nothing is sent to the server from here.
 */
export function ConfirmPaidDialog({ path }: { path?: string }) {
  const { id } = useDocumentInfo()
  const status = useField<string>({ path: path || 'status' })
  const paidAt = useField<string>({ path: 'paidAt' })
  const utr = useField<string>({ path: 'upiReference' })
  const total = useField<number>({ path: 'total' })
  const [confirmed, setConfirmed] = useState(false)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)

  // Only for an order that already exists; creating an order by hand is not a confirmation.
  const needs = Boolean(id) && needsPaymentConfirmation(status.initialValue, status.value, paidAt.value)

  useEffect(() => {
    if (!needs) {
      setConfirmed(false)
      setOpen(false)
    } else if (!confirmed) {
      setOpen(true)
    }
  }, [needs, confirmed])

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const cancel = () => {
    status.setValue(status.initialValue)
    setOpen(false)
  }
  const confirm = () => {
    setConfirmed(true)
    setOpen(false)
  }

  return (
    <dialog
      ref={ref}
      data-testid="confirm-paid-dialog"
      aria-labelledby="confirm-paid-title"
      onCancel={(e) => {
        e.preventDefault() // Escape counts as Cancel
        cancel()
      }}
      style={{
        maxWidth: '28rem',
        padding: '1.5rem',
        border: '1px solid var(--theme-elevation-150, #ccc)',
        borderRadius: 'var(--style-radius-m, 4px)',
        background: 'var(--theme-elevation-0, #fff)',
        color: 'var(--theme-text, #111)',
      }}
    >
      <h3 id="confirm-paid-title" style={{ margin: '0 0 0.75rem' }}>
        Confirm this payment by hand?
      </h3>
      <p style={{ margin: '0 0 0.5rem' }}>
        Only do this once you have checked that the money has actually arrived (in the payment dashboard or the bank).
      </p>
      {utr.value && (
        <p style={{ margin: '0 0 0.5rem' }} data-testid="confirm-paid-utr">
          UPI reference from the shopper: <strong>{utr.value}</strong>. Look for this exact reference and the amount ₹{total.value} in your bank statement. The reference alone is not proof.
        </p>
      )}
      <p style={{ margin: '0 0 1rem' }}>
        When you press Save, the order is marked paid, the stock is held again if it had been given back, and your name and
        the time are recorded. The shopper will see the order as processed.
      </p>
      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
        <button type="button" data-testid="confirm-paid-cancel" className="btn btn--style-secondary btn--size-medium" onClick={cancel}>
          Cancel
        </button>
        <button type="button" data-testid="confirm-paid-yes" className="btn btn--style-primary btn--size-medium" onClick={confirm}>
          Yes, the payment arrived
        </button>
      </div>
    </dialog>
  )
}