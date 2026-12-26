'use client'

import { useFormFields } from '@payloadcms/ui'
import { useMedia } from './useMedia'

/** How the brand name, logo and site icon look, updated as you edit (before saving). */
export function BrandPreview() {
  const name = String(useFormFields(([f]) => f.brandName?.value) || 'SATSUKI')
  const logo = useMedia(useFormFields(([f]) => f.logo?.value))
  const icon = useMedia(useFormFields(([f]) => f.favicon?.value))
  const colour = (useFormFields(([f]) => f['theme.paper']?.value) as string) || '#f8f0e7'
  const ink = (useFormFields(([f]) => f['theme.ink']?.value) as string) || '#3f2a1c'

  const box = { border: '1px solid var(--theme-elevation-150)', borderRadius: 6, overflow: 'hidden' } as const

  return (
    <div style={{ marginBottom: '1.5rem', display: 'grid', gap: '0.75rem', maxWidth: 480 }}>
      <strong>Brand preview</strong>
      <div style={box}>
        <div style={{ display: 'flex', alignItems: 'flex-end', padding: '8px 8px 0', background: '#dee1e6' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: '8px 8px 0 0', background: '#fff', color: '#202124', fontSize: 12, maxWidth: 240 }}>
            {icon ? <img src={icon.url} alt="" width={16} height={16} style={{ objectFit: 'contain' }} /> : <span style={{ width: 16, height: 16, border: '1px dashed #999', borderRadius: 3 }} />}
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
          </div>
        </div>
        <div style={{ padding: '16px', background: colour, color: ink, display: 'flex', justifyContent: 'center' }}>
          <img src={logo?.url || '/satsuki-logo.png'} alt={name} style={{ height: 40, maxWidth: '100%', objectFit: 'contain' }} />
        </div>
      </div>
      <span style={{ opacity: 0.7 }}>Browser tab and header. {icon ? '' : 'No site icon is chosen. '}Save to apply on the store.</span>
    </div>
  )
}
