import { AccessDenied, listPendingAccounts, type AccountFilter } from '@/lib/pendingAccounts'
import { ResendSetupButton } from './ResendSetupButton'

// T34. Read-only staff list of order-made accounts and where their setup stands. Server-rendered: the permission is
// checked inside listPendingAccounts and no restricted data is sent to a browser that may not see it.
const LABEL: Record<string, string> = {
  pending_eligible: 'Waiting for password',
  pending_ineligible: 'Waiting (cannot be sent a link)',
  completed: 'Password chosen',
}
const PROBLEM: Record<string, string> = {
  refunded: 'Order refunded', not_paid: 'Order not paid', no_opt_in: 'No account request on the order', email_mismatch: 'Email differs from the order',
  not_guest_order: 'Order already in the account', order_not_linked: 'No linked order', not_pending_account: 'Account no longer pending', missing: 'Missing record',
}
const TOKEN: Record<string, string> = { none: 'No link sent', active: 'Link active', expired: 'Link expired', used: 'Link used', revoked: 'Link replaced or cancelled' }
const fmt = (v?: string | null) => (v ? new Date(v).toLocaleString('en-IN') : '—')

export async function PendingAccounts(props: any) {
  const payload = props.payload ?? props.initPageResult?.req?.payload
  const user = props.user ?? props.initPageResult?.req?.user
  const sp: any = await Promise.resolve(props.searchParams ?? {})
  const one = (v: unknown) => (Array.isArray(v) ? String(v[0] ?? '') : typeof v === 'string' ? v : '')
  const filter = (['pending', 'completed', 'all'].includes(one(sp.filter)) ? one(sp.filter) : 'pending') as AccountFilter
  const admin = payload.config.routes?.admin || '/admin'
  const base = `${admin}/pending-accounts`

  let data
  try {
    data = await listPendingAccounts(payload, user, { page: Number(one(sp.page)) || 1, filter, q: one(sp.q) })
  } catch (e) {
    if (e instanceof AccessDenied) return <div style={{ padding: 24 }}><h1>Pending accounts</h1><p>You do not have permission to view this page.</p></div>
    console.error('Pending accounts failed')
    return <div style={{ padding: 24 }}><h1>Pending accounts</h1><p>Something went wrong. Please try again.</p></div>
  }
  const link = (page: number) => `${base}?${new URLSearchParams({ filter, ...(data.q ? { q: data.q } : {}), page: String(page) })}`

  return (
    <div style={{ padding: 24 }}>
      <h1>Pending accounts</h1>
      <p>Accounts created from an order whose owner asked for one. This page only shows their status; nothing here changes an account.</p>
      <form method="get" style={{ display: 'flex', gap: 8, margin: '16px 0', flexWrap: 'wrap' }}>
        <input name="q" defaultValue={data.q} placeholder="Search name or email" maxLength={100} />
        <select name="filter" defaultValue={filter}>
          <option value="pending">Waiting for password</option>
          <option value="completed">Password chosen</option>
          <option value="all">All order-made accounts</option>
        </select>
        <button type="submit" className="btn btn--style-primary btn--size-small">Filter</button>
      </form>
      <p>{data.totalDocs} account{data.totalDocs === 1 ? '' : 's'} · page {data.page} of {data.totalPages}</p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%' }}>
          <thead><tr><th>Customer</th><th>Email</th><th>Created</th><th>Status</th><th>Order</th><th>Setup link</th><th /></tr></thead>
          <tbody>
            {data.rows.length === 0 ? <tr><td colSpan={7}>Nothing to show.</td></tr> : data.rows.map((r) => (
              <tr key={String(r.id)}>
                <td>{r.name || '—'} <small>#{String(r.id)}</small></td>
                <td>{r.email}</td>
                <td>{fmt(r.createdAt)}</td>
                <td>{LABEL[r.state]}{r.problem ? <><br /><small>{PROBLEM[r.problem] ?? r.problem}</small></> : null}</td>
                <td>{r.orderNumber && r.orderId != null ? <a href={`${admin}/collections/orders/${r.orderId}`}>{r.orderNumber}</a> : '—'}</td>
                <td>{TOKEN[r.token]}{r.token === 'active' ? <><br /><small>until {fmt(r.tokenExpiresAt)}</small></> : null}{r.lastIssuedAt ? <><br /><small>last made {fmt(r.lastIssuedAt)}</small></> : null}</td>
                <td>{r.canResend ? <ResendSetupButton customerId={r.id} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ display: 'flex', gap: 16 }}>
        {data.page > 1 ? <a href={link(data.page - 1)}>← Previous</a> : null}
        {data.page < data.totalPages ? <a href={link(data.page + 1)}>Next →</a> : null}
      </p>
    </div>
  )
}
