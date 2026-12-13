'use client'
import Link from 'next/link'
import { useState } from 'react'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { inr } from '@/lib/format'
import { PAYMENT_DEFAULTS } from '@/lib/payments/model'
import { EMPTY_UPI_DETAILS, UpiDetailsForm, upiDetailsFilled, type UpiDetails } from './UpiDetailsForm'
import { CheckoutUnavailable, PaymentMethods, usePaymentOptions } from './PaymentMethods'

type BagLine = { id: number; variantId?: string; quantity: number }

/**
 * Body for POST /store/checkout. createAccount is a real boolean and is added only for a logged-out shopper who
 * ticked the box; the server re-checks everything (login state, existing account, payment) and stays authoritative.
 */
export function buildCheckoutBody(o: { method: unknown; details?: UpiDetails; needsDetails: boolean; items: BagLine[]; isSignedIn: boolean; createAccount: boolean }) {
  return {
    method: o.method,
    ...(o.needsDetails ? { details: o.details } : {}),
    ...(!o.isSignedIn && o.createAccount === true ? { createAccount: true } : {}),
    items: o.items.map((i) => ({ id: i.id, variantId: i.variantId, quantity: i.quantity })),
  }
}

export function CartView({ isSignedIn = false }: { isSignedIn?: boolean }) {
  const { items, subtotal, setQty, remove } = useCart()
  const { text } = useSite()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [createAccount, setCreateAccount] = useState(false)
  const pay = usePaymentOptions()
  const [details, setDetails] = useState<UpiDetails>(EMPTY_UPI_DETAILS)
  const needsDetails = pay.selected === 'upi_qr'

  async function checkout() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/store/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The chosen method is sent so the server can refuse it (never silently swap it) if it is no longer available.
        body: JSON.stringify(buildCheckoutBody({ method: pay.selected, details, needsDetails, items, isSignedIn, createAccount })),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 503 || res.status === 409) {
        // Same unavailable message as the page shows; refresh so the bag screen matches the server. The bag is kept.
        const fresh = await pay.refresh()
        // If the refreshed page already shows the unavailable panel, that is the message; otherwise show the server's.
        if (res.status === 409 || fresh?.checkoutAvailable !== false) setError(data.message || 'That payment method is not available. Please choose another.')
        setBusy(false)
        return
      }
      if (!res.ok || !data.url) throw new Error(data.message || 'Checkout failed')
      window.location.href = data.url
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed. Try again.')
      setBusy(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="empty">
        <p>{text.cartEmpty}</p>
        <Link href="/shop" className="btn">{text.cartEmptyButton}</Link>
      </div>
    )
  }

  return (
    <div className="cart">
      <div>
      <ul className="cart-lines">
        {items.map((i) => (
          <li key={i.key}>
            {i.image && <img src={i.image} alt="" />}
            <div className="cart-info">
              <Link href={i.variantId === 'base' ? `/product/${i.slug}` : `/product/${i.slug}?v=${encodeURIComponent(i.variantId)}`}>{i.title}</Link>
              {i.variantName && <span className="muted">{i.variantName}</span>}
              <span>{inr(i.price)}</span>
              <button className="link" onClick={() => remove(i.key)}>{text.removeLabel}</button>
            </div>
            <div className="qty">
              <button aria-label={`Decrease ${i.title}${i.variantName ? `, ${i.variantName}` : ''}`} onClick={() => setQty(i.key, i.quantity - 1)}>−</button>
              <span aria-live="polite">{i.quantity}</span>
              <button aria-label={`Increase ${i.title}${i.variantName ? `, ${i.variantName}` : ''}`} disabled={i.quantity >= i.stock} onClick={() => setQty(i.key, i.quantity + 1)}>+</button>
            </div>
            <strong>{inr(i.price * i.quantity)}</strong>
          </li>
        ))}
      </ul>
      {needsDetails && pay.canPay && <UpiDetailsForm value={details} onChange={setDetails} />}
      </div>
      <aside className="summary">
        <div className="row"><span>{text.subtotalLabel}</span><strong>{inr(subtotal)}</strong></div>
        <p className="muted">{text.shippingNote}</p>
        {!pay.view && !pay.failed && <p className="muted" role="status">{PAYMENT_DEFAULTS.checkoutText.loading}</p>}
        {pay.failed && (
          <p className="err" role="alert">
            {PAYMENT_DEFAULTS.checkoutText.loadFailed} <button className="link" onClick={() => pay.refresh()}>Try again</button>
          </p>
        )}
        {pay.view && !pay.view.checkoutAvailable && <CheckoutUnavailable content={pay.view.unavailable} />}
        {pay.view && (pay.view.checkoutAvailable || pay.view.preview) && (
          <PaymentMethods view={pay.view} selected={pay.selected} onSelect={pay.setSelected} notice={pay.notice} />
        )}
        {pay.view?.preview && pay.chosen && pay.chosen.state !== 'ready' && <p className="muted" role="status">{pay.view.text.previewNote}</p>}
        {!isSignedIn && (
          <div className="account-optin">
            <input id="cart-account-optin" type="checkbox" checked={createAccount} onChange={(e) => setCreateAccount(e.target.checked)} disabled={busy} aria-describedby="cart-account-optin-note" />
            <label htmlFor="cart-account-optin">{text.cartAccountOptInLabel}</label>
            <p id="cart-account-optin-note" className="muted small">{text.cartAccountOptInDescription}</p>
          </div>
        )}
        <button className="btn wide" onClick={checkout} disabled={busy || !pay.canPay || (needsDetails && !upiDetailsFilled(details))}>
          {busy ? text.checkoutBusy : text.checkoutButton}
        </button>
        {needsDetails && pay.canPay && !upiDetailsFilled(details) && <p className="muted small">Fill in your delivery details to continue.</p>}
        {error && <p className="err" role="alert">{error}</p>}
      </aside>
    </div>
  )
}