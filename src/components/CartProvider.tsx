'use client'
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'

export type CartItem = {
  /** Unique per product + colour, e.g. "12:abc123". Use this to update or remove a line. */
  key: string
  id: number
  /** The colour variant's id, or 'base' for a product without variants. */
  variantId: string
  variantName: string
  slug: string
  title: string
  price: number
  image: string
  quantity: number
  /** Stock of this colour at the time it was added. The server checks it again at checkout. */
  stock: number
}

type CartCtx = {
  items: CartItem[]
  count: number
  subtotal: number
  add: (item: Omit<CartItem, 'quantity'>, qty?: number) => void
  setQty: (key: string, qty: number) => void
  remove: (key: string) => void
  clear: () => void
}

const Ctx = createContext<CartCtx | null>(null)
// v2: lines are now keyed by product + colour. Old v1 bags are ignored.
const KEY = 'satsuki-cart-v2'

export const cartKey = (id: number, variantId: string) => `${id}:${variantId}`

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([])
  const [ready, setReady] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) setItems(JSON.parse(raw))
    } catch {}
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(KEY, JSON.stringify(items))
    } catch {}
  }, [items, ready])

  const value = useMemo<CartCtx>(
    () => ({
      items,
      count: items.reduce((n, i) => n + i.quantity, 0),
      subtotal: items.reduce((n, i) => n + i.quantity * i.price, 0),
      add: (item, qty = 1) =>
        setItems((cur) => {
          const found = cur.find((i) => i.key === item.key)
          if (found) {
            return cur.map((i) =>
              i.key === item.key ? { ...i, ...item, quantity: Math.min(i.quantity + qty, item.stock) } : i,
            )
          }
          return [...cur, { ...item, quantity: Math.min(qty, item.stock) }]
        }),
      setQty: (key, qty) =>
        setItems((cur) =>
          cur.flatMap((i) => (i.key !== key ? [i] : qty <= 0 ? [] : [{ ...i, quantity: Math.min(qty, i.stock) }])),
        ),
      remove: (key) => setItems((cur) => cur.filter((i) => i.key !== key)),
      clear: () => setItems([]),
    }),
    [items],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useCart = () => {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCart must be used inside CartProvider')
  return c
}