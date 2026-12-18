'use client'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import type { AccountSettings } from '@/lib/accountText'

type Text = AccountSettings['reminder']
type Row = { orderNumber: string; endsAt: number; resumable: boolean }

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

function Toast({ text }: { text: Text }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const [rows, setRows] = useState<Row[]>([])
  const [now, setNow] = useState(() => Date.now())

  // The thank-you page is where a paid order lands; never remind about an order that was just paid.
  // It is also hidden on the payment page itself: the shopper is already where the reminder would send them.
  const quiet = pathname.startsWith('/order-complete') || pathname.startsWith('/pay/')

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/store/pending-order', { cache: 'no-store', credentials: 'same-origin', signal })
      if (!res.ok) return
      const data = await res.json()
      const at = Date.now()
      setNow(at)
      setRows(
        (data.orders || []).map((o: any) => ({
          orderNumber: String(o.orderNumber),
          endsAt: at + Number(o.secondsLeft) * 1000,
          resumable: Boolean(o.resumable),
        })),
      )
    } catch {
      /* a reminder must never break a page */
    }
  }, [])

  // Ask on every page, and again when the shopper comes back to the tab.
  useEffect(() => {
    if (quiet) {
      setRows([])
      return
    }
    const ctl = new AbortController()
    load(ctl.signal)
    const again = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', again)
    window.addEventListener('focus', again)
    return () => {
      ctl.abort()
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('focus', again)
    }
  }, [pathname, quiet, load])

  // Tick the countdown once a second while something is waiting; ask again when one runs out.
  useEffect(() => {
    if (!rows.length) return
    const t = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (rows.some((r) => r.endsAt <= at)) {
        setRows((cur) => cur.filter((r) => r.endsAt > at))
        load()
      }
    }, 1000)
    return () => clearInterval(t)
  }, [rows, load])

  const payment = params.get('payment')
  const notice = payment === 'cancelled' ? text.cancelledLine : payment === 'ended' ? text.endedLine : payment === 'retry' ? text.retryLine : ''
  const live = rows.filter((r) => r.endsAt > now)
  if (quiet || (!live.length && !notice)) return null

  return (
    <aside className="unfinished-toast" role="status" aria-live="polite" data-testid="unfinished-order-toast">
      {notice && <p className="unfinished-toast__notice" data-testid="reminder-notice">{notice}</p>}
      {live.length > 0 && (
        <>
          <h2 className="unfinished-toast__title">{text.title}</h2>
          <p className="unfinished-toast__body">{text.body}</p>
          {live.map((r) => (
            <div key={r.orderNumber} className="unfinished-toast__row" data-testid="reminder-row">
              <div className="unfinished-toast__info">
                <span>{text.orderLabel} {r.orderNumber}</span>
                <span>
                  {text.timeLabel}{' '}
                  <span className="unfinished-toast__timer" role="timer" data-testid="reminder-timer">{fmt(r.endsAt - now)}</span>
                </span>
              </div>
              {r.resumable && (
                <a className="btn unfinished-toast__button" href={`/store/resume?order=${encodeURIComponent(r.orderNumber)}`}>
                  {text.button}
                </a>
              )}
            </div>
          ))}
        </>
      )}
    </aside>
  )
}

// useSearchParams needs a Suspense boundary so it cannot hold up the page.
export function UnfinishedOrderToast({ text }: { text: Text }) {
  return (
    <Suspense fallback={null}>
      <Toast text={text} />
    </Suspense>
  )
}