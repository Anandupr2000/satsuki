'use client'
import { FieldDescription, FieldError, FieldLabel, useField } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

// <input type="color"> only accepts #rrggbb, so expand #rgb.
const full = (hex: string) =>
  hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex

const css = `
.satsuki-colour { display: flex; align-items: center; gap: 0.75rem; }
.satsuki-colour input[type='color'] {
  width: 2.75rem; height: 2.75rem; padding: 0; border: 1px solid var(--theme-elevation-200);
  border-radius: 50%; background: none; cursor: pointer; flex: none;
}
.satsuki-colour input[type='color']::-webkit-color-swatch-wrapper { padding: 0; }
.satsuki-colour input[type='color']::-webkit-color-swatch { border: 0; border-radius: 50%; }
.satsuki-colour input[type='color']::-moz-color-swatch { border: 0; border-radius: 50%; }
.satsuki-colour input[type='text'] {
  width: 9rem; height: 2.5rem; padding: 0 0.75rem; font: inherit; color: var(--theme-text);
  background: var(--theme-input-bg); border: 1px solid var(--theme-elevation-150);
  border-radius: var(--style-radius-s); text-transform: lowercase;
}
.satsuki-colour input:disabled { opacity: 0.6; cursor: not-allowed; }
`

/**
 * Colour field for the admin: a round picker (with the browser's eyedropper where available)
 * plus a hex box, kept in sync. Stores a plain "#rrggbb" string, so nothing else changes.
 */
export const ColourField: TextFieldClientComponent = ({ field, path, readOnly }) => {
  const fieldPath = path ?? field.name
  const { value, setValue, showError } = useField<string>({ path: fieldPath })

  const text = value ?? ''
  const valid = HEX.test(text)

  const onText = (raw: string) => {
    let v = raw.trim()
    if (v && !v.startsWith('#')) v = '#' + v // allow typing "c9959a"
    setValue(v)
  }

  return (
    <div className="field-type text">
      <style>{css}</style>
      <FieldLabel label={field.label} path={fieldPath} required={field.required} />
      <div className="satsuki-colour">
        <input
          type="color"
          aria-label={typeof field.label === 'string' ? `${field.label} picker` : 'Colour picker'}
          value={valid ? full(text) : '#cccccc'}
          disabled={readOnly}
          onChange={(e) => setValue(e.target.value)}
        />
        <input
          type="text"
          aria-label={typeof field.label === 'string' ? `${field.label} hex code` : 'Hex code'}
          value={text}
          maxLength={7}
          spellCheck={false}
          placeholder={field.admin?.placeholder as string | undefined}
          disabled={readOnly}
          onChange={(e) => onText(e.target.value)}
        />
      </div>
      <FieldError path={fieldPath} showError={showError} />
      <FieldDescription description={field.admin?.description} path={fieldPath} />
    </div>
  )
}