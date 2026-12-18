'use client'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MethodId, PublicView } from '@/lib/payments/model'
import { cn } from '@/lib/ui'

/**
 * Shopper-facing payment options. The data is display-only: the server re-checks availability and the chosen
 * method on every checkout submission, so nothing here (or in a forged request) can start a payment by itself.
 */
export function usePaymentOptions() {
  const [view, setView] = useState<PublicView | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelectedState] = useState<MethodId | null>(null)
  const [notice, setNotice] = useState('')
  const current = useRef<MethodId | null>(null)
  const setSelected = (id: MethodId | null) => { current.current = id; setSelectedState(id); setNotice('') }

  const refresh = useCallback(async (): Promise<PublicView | null> => {
    try {
      const res = await fetch('/store/payment-methods', { cache: 'no-store' })
      if (!res.ok) throw new Error('bad status')
      const v = (await res.json()) as PublicView
      setView(v)
      setFailed(false)
      const cur = current.current
      if (cur && v.methods.some((m) => m.id === cur && m.selectable)) return v // keep a still-valid choice
      if (cur) {
        // Never silently switch the shopper's choice: clear it and ask them to choose again.
        current.current = null
        setSelectedState(null)
        setNotice(v.text.methodChanged)
        return v
      }
      const first = v.defaultMethod ?? (v.preview ? (v.methods.find((m) => m.selectable)?.id ?? null) : null)
      current.current = first
      setSelectedState(first)
      return v
    } catch {
      setFailed(true)
      return null
    }
  }, [])

  useEffect(() => {
    refresh()
    const onFocus = () => refresh()
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisible) }
  }, [refresh])

  const chosen = view?.methods.find((m) => m.id === selected) ?? null
  const canPay = Boolean(view?.checkoutAvailable && chosen && chosen.state === 'ready')
  return { view, failed, selected, setSelected, notice, refresh, canPay, chosen }
}

export function CheckoutUnavailable({ content }: { content: PublicView['unavailable'] }) {
  return (
    <section className="payment-unavailable" role="status" aria-labelledby="pay-unavailable-heading">
      <h2 id="pay-unavailable-heading" className="payment-unavailable__title">{content.heading}</h2>
      <p className="payment-unavailable__message">{content.message}</p>
      {content.contact &&
        (content.contact.url.startsWith('/') ? (
          <Link className="btn-outline btn-tx" href={content.contact.url}>{content.contact.label}</Link>
        ) : (
          <a className="btn-outline btn-tx" href={content.contact.url} target="_blank" rel="noopener noreferrer">{content.contact.label}</a>
        ))}
    </section>
  )
}

export function PaymentMethods({ view, selected, onSelect, notice }: { view: PublicView; selected: MethodId | null; onSelect: (id: MethodId) => void; notice: string }) {
  if (!view.methods.length) return null
  return (
    <fieldset className="payment-methods">
      <legend className="payment-methods__legend">{view.text.legend}</legend>
      {view.methods.map((m) => {
        const on = selected === m.id
        const descId = `pay-${m.id}-desc`
        return (
          <label key={m.id} className={cn('payment-method', on && 'is-on', !m.selectable && 'is-disabled')}>
            <input className="payment-method__radio" type="radio" name="payment-method" value={m.id} checked={on} disabled={!m.selectable} onChange={() => onSelect(m.id)} aria-describedby={descId} />
            <span className="payment-method__label">{m.label}</span>
            <span id={descId} className="payment-method__desc">{m.description}</span>
            {m.state !== 'ready' && <span className="payment-method__badge">{view.text.comingSoon}</span>}
          </label>
        )
      })}
      {notice && <p className="text-error-tx payment-methods__notice" role="alert">{notice}</p>}
    </fieldset>
  )
}
