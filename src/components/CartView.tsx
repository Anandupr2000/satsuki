'use client'
import Link from 'next/link'
import { useState } from 'react'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { inr } from '@/lib/format'

export function CartView() {
  const { items, subtotal, setQty, remove } = useCart()
  const { text } = useSite()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function checkout() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/store/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.map((i) => ({ id: i.id, variantId: i.variantId, quantity: i.quantity })) }),
      })
      const data = await res.json()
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
      <aside className="summary">
        <div className="row"><span>{text.subtotalLabel}</span><strong>{inr(subtotal)}</strong></div>
        <p className="muted">{text.shippingNote}</p>
        <button className="btn wide" onClick={checkout} disabled={busy}>
          {busy ? text.checkoutBusy : text.checkoutButton}
        </button>
        {error && <p className="err" role="alert">{error}</p>}
      </aside>
    </div>
  )
}