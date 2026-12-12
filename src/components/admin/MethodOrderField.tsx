'use client'
import { useState } from 'react'
import type { ArrayFieldClientProps } from 'payload'
import { SelectInput, useAllFormFields, useForm } from '@payloadcms/ui'

// Replaces the default collapsible "array" UI for "Payment methods order": one flat line per method with a drag handle
// and a select box. Data is unchanged: it still reads and writes the same methodOrder[n].method form values, so saving,
// validation and the server-side "each method once" check work as before.
const OPTIONS = [
  { label: 'Direct UPI QR', value: 'upi_qr' },
  { label: 'Stripe', value: 'stripe' },
  { label: 'Razorpay', value: 'razorpay' },
]

export function MethodOrderField({ path, field }: ArrayFieldClientProps) {
  const [fields] = useAllFormFields()
  const { moveFieldRow, dispatchFields, setModified } = useForm()
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)

  const rows = (fields[path]?.rows ?? []) as { id: string }[]
  const valueAt = (i: number) => fields[`${path}.${i}.method`]?.value as string | undefined
  const label = typeof field?.label === 'string' ? field.label : 'Payment methods order'
  const description = typeof field?.admin?.description === 'string' ? field.admin.description : undefined

  const setMethod = (i: number, value: string) => {
    const previous = valueAt(i)
    // Choosing a method that another row already has swaps the two, so every method always stays on exactly one row.
    const other = rows.findIndex((_, j) => j !== i && valueAt(j) === value)
    if (other >= 0 && previous) dispatchFields({ type: 'UPDATE', path: `${path}.${other}.method`, value: previous, valid: true })
    dispatchFields({ type: 'UPDATE', path: `${path}.${i}.method`, value, valid: true })
    setModified(true)
  }

  const drop = (to: number) => {
    if (dragFrom !== null && dragFrom !== to) moveFieldRow({ path, moveFromIndex: dragFrom, moveToIndex: to })
    setDragFrom(null)
    setOver(null)
  }

  return (
    <div className="field-type" style={{ marginBottom: 'var(--base)' }}>
      <h3 style={{ margin: '0 0 4px' }}>{label}</h3>
      {description && <p style={{ margin: '0 0 12px', opacity: 0.7, fontSize: 13 }}>{description}</p>}
      <div style={{ display: 'grid', gap: 'calc(var(--base) / 2)' }}>
        {rows.map((row, i) => (
          <div
            key={row.id}
            data-method-row
            onDragOver={(e) => { e.preventDefault(); setOver(i) }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => { e.preventDefault(); drop(i) }}
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              outline: over === i && dragFrom !== null && dragFrom !== i ? '1px dashed var(--theme-elevation-400)' : 'none',
              opacity: dragFrom === i ? 0.5 : 1,
            }}
          >
            <span
              draggable
              aria-hidden
              title="Drag to reorder"
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', String(i))
                const rowEl = (e.currentTarget as HTMLElement).closest('[data-method-row]')
                if (rowEl) e.dataTransfer.setDragImage(rowEl, 0, 0)
                setDragFrom(i)
              }}
              onDragEnd={() => { setDragFrom(null); setOver(null) }}
              style={{ cursor: 'grab', userSelect: 'none', opacity: 0.6, fontSize: 18, lineHeight: 1 }}
            >
              ⠿
            </span>
            {/* Payload's own select, so it looks and behaves like every other select in the admin */}
            <div style={{ flex: 1 }}>
              <SelectInput
                path={`${path}.${i}.method`}
                name={`${path}.${i}.method`}
                options={OPTIONS}
                value={valueAt(i)}
                isClearable={false}
                required
                onChange={(opt) => {
                  const picked = Array.isArray(opt) ? opt[0] : opt
                  const v = picked && typeof picked === 'object' && 'value' in picked ? String((picked as { value: unknown }).value) : ''
                  if (v) setMethod(i, v)
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}