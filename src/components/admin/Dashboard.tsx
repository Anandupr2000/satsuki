import { can as allowed } from '../../lib/rbac/engine'
import { navVisible } from '../../lib/rbac/navAccess'
import { DashboardKpis } from './DashboardKpis'

const ORDER = ['Administration', 'Content', 'Collections', 'Payments', 'Shoppers']

export async function Dashboard(props: any) {
  const payload = props.payload ?? props.initPageResult?.req?.payload
  const user = props.user ?? props.initPageResult?.req?.user
  const perms = props.permissions ?? props.initPageResult?.permissions
  const admin = payload.config.routes?.admin || '/admin'

  const can = (x: any) => (x === undefined ? true : typeof x === 'boolean' ? x : x?.permission !== false)
  type Item = { label: string; href: string; add?: string }
  const groups: Record<string, Item[]> = {}
  const label = (v: any, fallback: string) => (typeof v === 'string' ? v : v?.en || fallback)
  const push = (g: any, item: Item) => { const k = label(g, 'Other'); (groups[k] ||= []).push(item) }

  for (const c of payload.config.collections) {
    if (c.admin?.hidden === true || !c.admin?.group || !navVisible(user, c.slug)) continue
    if (perms && !can(perms.collections?.[c.slug]?.read)) continue
    push(c.admin.group, { label: label(c.labels?.plural, c.slug), href: `${admin}/collections/${c.slug}`, add: perms && !can(perms.collections?.[c.slug]?.create) ? undefined : `${admin}/collections/${c.slug}/create` })
  }
  // T34: shortcut to the read-only pending-accounts list, for staff who may view customers.
  if ((!perms || can(perms.collections?.customers?.read)) && allowed(user, 'customers.read')) push('Shoppers', { label: 'Pending accounts', href: `${admin}/pending-accounts` })
  if (allowed(user, 'roles.read')) push('Administration', { label: 'Role editor', href: `${admin}/roles` })
  if (allowed(user, 'permissions.viewOwn')) push('Administration', { label: 'My permissions', href: `${admin}/my-permissions` })
  for (const g of payload.config.globals) {
    if (g.admin?.hidden === true || !g.admin?.group || !navVisible(user, g.slug)) continue
    if (perms && !can(perms.globals?.[g.slug]?.read)) continue
    push(g.admin.group, { label: label(g.label, g.slug), href: `${admin}/globals/${g.slug}` })
  }
  const names = [...ORDER.filter((n) => groups[n]), ...Object.keys(groups).filter((n) => !ORDER.includes(n))]

  const left = names.filter((n) => ['Administration','Content','Collections'].includes(n))
  const right = names.filter((n) => !left.includes(n))
  const panel = (n: string) =>
    groups[n] ? (
      <section key={n} className={`sat-panel sat-g--${n.toLowerCase()}`}>
        <h2>{n}</h2>
        <div className="sat-items">
          {groups[n].map((i) => (
            <div key={i.href} className="sat-item">
              <a href={i.href}>{i.label}</a>
              {i.add ? <a href={i.add} className="sat-add" aria-label={`Create ${i.label}`}>+</a> : null}
            </div>
          ))}
        </div>
      </section>
    ) : null

  return (
    <div className="sat-dash">
      <div>
        <h1>Dashboard</h1>
        <p className="sat-dash__sub">Storefront inventory, UPI payment verification, and CMS collections.</p>
      </div>
      <DashboardKpis payload={payload} user={user} />
      <div className="sat-grid">
        <div className="sat-col">
          {panel('Collections')}
          <div className="sat-row">{left.filter((n) => n !== 'Collections').map(panel)}</div>
        </div>
        <div className="sat-col">{right.map(panel)}</div>
      </div>
    </div>
  )
}
