import { can, permissionSummary } from '../../lib/rbac/engine'
import { DEFAULT_GRANTS, PERMISSIONS, enforcementOf } from '../../lib/rbac/registry'

// B05.9. Own permissions only: it reads the signed-in user from the server and takes no ID from the browser.
export async function MyPermissions(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  const summary = can(user, 'permissions.viewOwn') ? permissionSummary(user) : null
  if (!summary) return <div style={{ padding: 24 }}><h1>My permissions</h1><p>You do not have permission to view this page.</p></div>
  const held = new Set(Object.values(summary.groups).flat().map((p) => p.id))
  const names: Record<string, string> = { superAdmin: 'Super Administrator', storeManager: 'Store Manager', financeManager: 'Finance Manager', orderManager: 'Order Manager', contentManager: 'Content Manager' }
  const relevant = PERMISSIONS.filter((p) => p.status === 'active' && (summary.role === 'superAdmin' || held.has(p.id) || DEFAULT_GRANTS[summary.role].includes(p.id)))
  return (
    <div style={{ padding: 24 }}>
      <h1>My permissions</h1>
      <p>Role: <strong>{names[summary.role]}</strong>. This page is read-only.</p>
      <table>
        <thead><tr><th style={{ textAlign: 'left' }}>Permission</th><th>Granted</th><th style={{ textAlign: 'left' }}>Note</th></tr></thead>
        <tbody>{relevant.map((p) => (
          <tr key={p.id}><td>{p.label}</td><td style={{ textAlign: 'center' }}>{held.has(p.id) ? 'Yes' : 'No'}</td><td>{enforcementOf(p.id) === 'not-yet' && summary.role !== 'superAdmin' ? 'Not yet enforced by this setting' : ''}</td></tr>
        ))}</tbody>
      </table>
    </div>
  )
}
