'use client'
import { useState } from 'react'

// T33. Asks the server to resend the setup link. The server decides everything (permission, eligibility, cooldown);
// this button only shows the answer. No code is ever returned to the browser.
export function ResendSetupButton({ customerId }: { customerId: string | number }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [message, setMessage] = useState('')
  async function go() {
    if (state === 'busy') return
    setState('busy')
    setMessage('')
    try {
      const r = await fetch(`/api/customers/${encodeURIComponent(String(customerId))}/resend-setup`, { method: 'POST', credentials: 'same-origin' })
      const body = await r.json().catch(() => ({}))
      setMessage(body?.message || (r.ok ? 'Sent.' : 'Could not send.'))
    } catch {
      setMessage('Could not send.')
    }
    setState('done')
  }
  return (
    <span>
      <button type="button" className="btn btn--style-secondary btn--size-small" onClick={go} disabled={state === 'busy'}>
        {state === 'busy' ? 'Sending…' : 'Resend setup link'}
      </button>
      {message ? <span role="status" style={{ marginLeft: 8 }}>{message}</span> : null}
    </span>
  )
}
