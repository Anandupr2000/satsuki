import { can } from '../../lib/rbac/engine'
import { CONFIGURABLE_ROLES, DEFAULT_GRANTS, PERMISSION_BY_ID, enforcementOf, isLocked } from '../../lib/rbac/registry'
import { roleState } from '../../lib/rbac/roleConfig'
import { RoleEditorClient } from './RoleEditorClient'

const NAMES: Record<string, string> = { storeManager: 'Store Manager', financeManager: 'Finance Manager', orderManager: 'Order Manager', contentManager: 'Content Manager' }

// B05. Server-rendered: the permission is checked here, and again by every endpoint the client part calls.
export async function RoleEditor(props: any) {
  const payload = props.payload ?? props.initPageResult?.req?.payload
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'roles.read')) return <div style={{ padding: 24 }}><h1>Role editor</h1><p>You do not have permission to view this page.</p></div>
  const sp: any = await Promise.resolve(props.searchParams ?? {})
  const role = (CONFIGURABLE_ROLES as string[]).includes(sp.role) ? sp.role : CONFIGURABLE_ROLES[0]
  const state = await roleState(payload, user, role)
  const admin = payload.config.routes?.admin || '/admin'
  const permissions = DEFAULT_GRANTS[role as keyof typeof DEFAULT_GRANTS].map((id) => {
    const d = PERMISSION_BY_ID.get(id)!
    return { id, label: d.label, group: d.group, requires: [...(d.requires ?? [])], locked: isLocked(id), enforcement: enforcementOf(id) }
  })
  return (
    <div style={{ padding: 24 }}>
      <h1>Role editor</h1>
      <p>Choose which permissions each role has. Saving a draft changes nothing; only Publish does. Super Administrator is fixed.</p>
      <nav style={{ display: 'flex', gap: 16, margin: '16px 0' }}>
        {CONFIGURABLE_ROLES.map((r) => <a key={r} href={`${admin}/roles?role=${r}`} aria-current={r === role ? 'page' : undefined} style={{ fontWeight: r === role ? 700 : 400 }}>{NAMES[r]}</a>)}
      </nav>
      <RoleEditorClient key={`${role}:${state.live.version}:${state.revision}`} name={NAMES[role]} permissions={permissions} state={{ role, version: state.live.version, live: [...state.live.grants], draft: state.draft, revision: state.revision, history: state.history }} />
    </div>
  )
}
