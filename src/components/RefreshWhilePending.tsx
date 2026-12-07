'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

// The order is created by the payment webhook a moment after the shopper returns; refresh until it appears.
export function RefreshWhilePending({ every = 3000, max = 20 }: { every?: number; max?: number }) {
  const router = useRouter()
  useEffect(() => {
    let n = 0
    const id = setInterval(() => {
      if (++n > max) return clearInterval(id)
      router.refresh()
    }, every)
    return () => clearInterval(id)
  }, [router, every, max])
  return null
}