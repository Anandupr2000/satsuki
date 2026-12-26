'use client'
import Link from 'next/link'
import { useCart, type CartItem } from './CartProvider'
import { useSite } from './SiteProvider'

/**
 * "Add to bag" until the item is in the bag, then a quantity stepper with a remove icon.
 * It reads the bag itself, so it stays correct when the colour changes or the bag is edited elsewhere.
 */
export function AddToCart({ item }: { item: Omit<CartItem, 'quantity'> }) {
  const { items, count, add, setQty, remove } = useCart()
  const { text } = useSite()

  const line = items.find((i) => i.key === item.key)
  const soldOut = item.stock <= 0

  // Shown under the control whenever the bag has anything in it, not only this item.
  const bagLink =
    count > 0 ? (
      <Link prefetch={false} href="/cart" className="add-to-cart__bag-link">
        {text.bagLink} ({count})
      </Link>
    ) : null

  if (!line) {
    return (
      <div className="add-to-cart">
        <button className="btn" disabled={soldOut} onClick={() => add(item)}>
          {soldOut ? text.soldOut : text.addToBag}
        </button>
        {bagLink}
      </div>
    )
  }

  const label = item.variantName ? `${item.title}, ${item.variantName}` : item.title

  return (
    <div className="add-to-cart">
      <div className="add-to-cart__row">
        <div className="qty add-to-cart__qty">
          <button type="button" className="qty-btn" aria-label={`Decrease ${label}`} onClick={() => setQty(item.key, line.quantity - 1)}>−</button>
          <span aria-live="polite">{line.quantity}</span>
          <button
            type="button"
            className="qty-btn"
            aria-label={`Increase ${label}`}
            disabled={line.quantity >= item.stock}
            onClick={() => setQty(item.key, line.quantity + 1)}
          >
            +
          </button>
        </div>
        <button type="button" className="add-to-cart__remove" aria-label={`${text.removeLabel} ${label}`} title={text.removeLabel} onClick={() => remove(item.key)}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      {bagLink}
    </div>
  )
}