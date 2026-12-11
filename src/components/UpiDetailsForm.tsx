'use client'
import styles from './PaymentMethods.module.css'

export type UpiDetails = { name: string; email: string; phone: string; line1: string; line2: string; city: string; state: string; postalCode: string }
export const EMPTY_UPI_DETAILS: UpiDetails = { name: '', email: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '' }
export const upiDetailsFilled = (d: UpiDetails) => Boolean(d.name.trim() && d.email.trim() && d.phone.trim() && d.line1.trim() && d.city.trim() && d.state.trim() && d.postalCode.trim())

const FIELDS: { key: keyof UpiDetails; label: string; type?: string; auto: string; required?: boolean; mode?: 'numeric' | 'tel' | 'email' }[] = [
  { key: 'name', label: 'Full name', auto: 'name', required: true },
  { key: 'email', label: 'Email', type: 'email', auto: 'email', required: true, mode: 'email' },
  { key: 'phone', label: 'Mobile number', type: 'tel', auto: 'tel', required: true, mode: 'tel' },
  { key: 'line1', label: 'Address', auto: 'address-line1', required: true },
  { key: 'line2', label: 'Apartment, landmark (optional)', auto: 'address-line2' },
  { key: 'city', label: 'City', auto: 'address-level2', required: true },
  { key: 'state', label: 'State', auto: 'address-level1', required: true },
  { key: 'postalCode', label: 'PIN code', auto: 'postal-code', required: true, mode: 'numeric' },
]

/** Contact and delivery details for UPI orders (the payment page of other methods collects them itself). India only. */
export function UpiDetailsForm({ value, onChange }: { value: UpiDetails; onChange: (v: UpiDetails) => void }) {
  return (
    <fieldset className={styles.group}>
      <legend className={styles.legend}>Delivery details</legend>
      {FIELDS.map((f) => (
        <label key={f.key} style={{ display: 'grid', gap: '0.25rem' }}>
          <span>{f.label}</span>
          <input
            name={f.key} type={f.type || 'text'} autoComplete={f.auto} inputMode={f.mode} required={f.required} value={value[f.key]}
            onChange={(e) => onChange({ ...value, [f.key]: e.target.value })}
          />
        </label>
      ))}
      <p className={styles.note}>We deliver within India only.</p>
    </fieldset>
  )
}
