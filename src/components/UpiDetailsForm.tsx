'use client'
import { cn } from '@/lib/ui'

export type UpiDetails = { name: string; email: string; phone: string; line1: string; line2: string; city: string; state: string; postalCode: string }
export const EMPTY_UPI_DETAILS: UpiDetails = { name: '', email: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '' }
export const upiDetailsFilled = (d: UpiDetails) => Boolean(d.name.trim() && d.email.trim() && d.phone.trim() && d.line1.trim() && d.city.trim() && d.state.trim() && d.postalCode.trim())

const FIELDS: { key: keyof UpiDetails; label: string; type?: string; auto: string; required?: boolean; full?: boolean; mode?: 'numeric' | 'tel' | 'email' }[] = [
  { key: 'name', label: 'Full name', auto: 'name', required: true },
  { key: 'phone', label: 'Mobile number', type: 'tel', auto: 'tel', required: true, mode: 'tel' },
  { key: 'email', label: 'Email', type: 'email', auto: 'email', required: true, mode: 'email', full: true },
  { key: 'line1', label: 'Address', type:"text-area", auto: 'address-line1', required: true, full: true },
  { key: 'line2', label: 'Apartment, landmark', auto: 'address-line2', full: true },
  { key: 'city', label: 'City', auto: 'address-level2', required: true },
  { key: 'state', label: 'State', auto: 'address-level1', required: true },
  { key: 'postalCode', label: 'PIN code', auto: 'postal-code', required: true, mode: 'numeric' },
]

/** Contact and delivery details for UPI orders (the payment page of other methods collects them itself). India only. */
export function UpiDetailsForm({ value, onChange }: { value: UpiDetails; onChange: (v: UpiDetails) => void }) {
  return (
    <section className="upi-details" aria-labelledby="delivery-details-heading">
      <h2 id="delivery-details-heading" className="upi-details__title">Delivery details</h2>
      <p className="upi-details__intro">Where should we send your order? We deliver within India only.</p>
      <div className="upi-details__grid">
        {FIELDS.map((f) => (
          <label key={f.key} className={cn('upi-details__field', f.full && 'is-full')}>
            <span>{f.label}{!f.required && <span className="upi-details__optional"> (optional)</span>}</span>
            {
              (!!f.type && f.type == "text-area")?

              <textarea className="input-tx upi-details__input" name={f.key} autoComplete={f.auto} inputMode={f.mode} required={f.required}
                value={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })} rows={5}
              />
              :
              <input className="input-tx upi-details__input" name={f.key} type={f.type || 'text'} autoComplete={f.auto} inputMode={f.mode} required={f.required}
              value={value[f.key]} onChange={(e) => onChange({ ...value, [f.key]: e.target.value })}
            />
            }
          </label>
        ))}
      </div>
    </section>
  )
}
