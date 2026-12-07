'use client'
import type { CSSProperties } from 'react'
import type { VariantView } from '@/lib/variants'
import { useSite } from './SiteProvider'

type Props = {
  variants: VariantView[]
  selectedId: string
  onSelect: (id: string) => void
  onPreload?: (id: string) => void
}

/** Round colour swatches. One variant is shown as a plain dot, since there is nothing to choose. */
export function Swatches({ variants, selectedId, onSelect, onPreload }: Props) {
  const { text } = useSite()
  const shown = variants.filter((v) => v.hex)
  if (shown.length === 0) return null

  const dot = (v: VariantView) => ({ '--sw': v.hex } as CSSProperties)

  if (shown.length === 1) {
    return <span className="swatch is-static" style={dot(shown[0])} title={shown[0].name} role="img" aria-label={shown[0].name} />
  }

  return (
    <div className="swatches" role="group" aria-label={text.colourLabel}>
      {shown.map((v) => {
        const out = v.stock <= 0
        return (
          <button
            key={v.id}
            type="button"
            className={`swatch${out ? ' is-out' : ''}`}
            style={dot(v)}
            title={out ? `${v.name} (${text.soldOut})` : v.name}
            aria-label={out ? `${v.name}, ${text.soldOut}` : v.name}
            aria-pressed={v.id === selectedId}
            onClick={() => onSelect(v.id)}
            onMouseEnter={() => onPreload?.(v.id)}
            onFocus={() => onPreload?.(v.id)}
          />
        )
      })}
    </div>
  )
}