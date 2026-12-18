/**
 * RBAC registry (B02). Code-owned: the only place permission IDs, ceilings, dependencies and default grants live.
 *
 * - Exactly five fixed staff roles. Super Admin's permissions are fixed (every active permission, computed from code).
 * - The other four roles hold explicit grants that must stay inside their CEILING (the most they can ever be given).
 *   `DEFAULT_GRANTS` are the approved starting point (instructions.md section 2 / permission-matrix.md).
 * - `status: 'reserved'` = a future capability: the ID exists so it can be planned, but it never authorizes anything
 *   and is never shown. Unlisted IDs are always denied.
 * Changing this file changes security: review it like a policy, and never add a role-name check anywhere else.
 */
export const ROLES = ['superAdmin', 'storeManager', 'financeManager', 'orderManager', 'contentManager'] as const
export type Role = (typeof ROLES)[number]
export const CONFIGURABLE_ROLES = ROLES.filter((r) => r !== 'superAdmin') as Exclude<Role, 'superAdmin'>[]

const SA: Role = 'superAdmin', SM: Role = 'storeManager', FM: Role = 'financeManager', OM: Role = 'orderManager', CM: Role = 'contentManager'

export type PermissionGroup = 'Administration' | 'Commerce' | 'Finance' | 'Storefront' | 'Workspace' | 'Account'
export type PermissionDef = {
  id: string
  group: PermissionGroup
  label: string
  /** Roles that may ever hold this permission. Super Admin is listed for completeness (it holds all active ones). */
  ceiling: readonly Role[]
  /** Must also be granted (read before write/export/approve). */
  requires?: readonly string[]
  /** Staff must give a reason when using it (enforced by the caller through audit, B04+). */
  reasonRequired?: boolean
  status: 'active' | 'reserved'
  note?: string
}

const p = (id: string, group: PermissionGroup, label: string, ceiling: readonly Role[], extra: Partial<PermissionDef> = {}): PermissionDef =>
  ({ id, group, label, ceiling, status: 'active', ...extra })

export const PERMISSIONS: readonly PermissionDef[] = [
  // ---- Account (every active staff member) ----
  p('profile.edit', 'Account', 'Edit own name, phone, photo and password', ROLES),
  p('permissions.viewOwn', 'Account', 'See own permissions', ROLES),

  // ---- Administration (Super Admin only) ----
  p('staff.read', 'Administration', 'View staff accounts', [SA]),
  p('staff.manage', 'Administration', 'Create and edit staff accounts', [SA], { requires: ['staff.read'] }),
  p('staff.role.assign', 'Administration', 'Assign staff roles', [SA], { requires: ['staff.read'], reasonRequired: true }),
  p('staff.activate', 'Administration', 'Activate or deactivate staff', [SA], { requires: ['staff.read'], reasonRequired: true }),
  p('roles.read', 'Administration', 'View role definitions', [SA]),
  p('roles.configure', 'Administration', 'Draft role permission changes', [SA], { requires: ['roles.read'] }),
  p('roles.publish', 'Administration', 'Publish, restore or reset role configuration', [SA], { requires: ['roles.configure'], reasonRequired: true }),
  p('audit.read.system', 'Administration', 'Read the full audit history', [SA]),
  p('audit.export', 'Administration', 'Export audit history', [SA], { requires: ['audit.read.system'], reasonRequired: true }),
  p('audit.read.scoped', 'Workspace', 'See history relevant to own work', ROLES),

  // ---- Commerce: catalogue ----
  p('catalog.read', 'Commerce', 'View products and variants', [SA, SM, OM, CM]),
  p('catalog.draft', 'Commerce', 'Create product drafts', [SA, SM, CM], { requires: ['catalog.read'] }),
  p('catalog.edit.descriptive', 'Commerce', 'Edit descriptions, images and other descriptive fields', [SA, SM, CM], { requires: ['catalog.read'] }),
  p('catalog.publish.descriptive', 'Commerce', 'Publish descriptive changes to live products', [SA, SM, CM], { requires: ['catalog.edit.descriptive'] }),
  p('catalog.publish.new', 'Commerce', 'Publish new products (commercial fields complete)', [SA, SM], { requires: ['catalog.edit.commercial'] }),
  p('catalog.edit.commercial', 'Commerce', 'Edit price, SKU and other commercial fields', [SA, SM], { requires: ['catalog.read'] }),
  p('catalog.archive', 'Commerce', 'Archive, unpublish and restore products', [SA, SM], { requires: ['catalog.read'] }),
  p('catalog.taxonomy.manage', 'Commerce', 'Manage categories and tags', [SA, SM, CM], { requires: ['catalog.read'] }),
  p('catalog.variant.descriptive', 'Commerce', 'Manage descriptive variant details (names, swatches, images, order)', [SA, SM, CM], { requires: ['catalog.read'] }),
  p('catalog.variant.commercial', 'Commerce', 'Manage variant price, SKU, activation', [SA, SM], { requires: ['catalog.read'] }),
  p('inventory.read', 'Commerce', 'View stock', [SA, SM, OM, CM]),
  p('inventory.adjust', 'Commerce', 'Adjust stock (reason required)', [SA, SM], { requires: ['inventory.read'], reasonRequired: true }),

  // ---- Commerce: orders & customers ----
  p('orders.read', 'Commerce', 'View orders', [SA, SM, FM, OM]),
  p('orders.process', 'Commerce', 'Process and pack eligible orders', [SA, SM, OM], { requires: ['orders.read'] }),
  p('orders.dispatch', 'Commerce', 'Dispatch paid, eligible orders', [SA, SM, OM], { requires: ['orders.process'], note: 'Never for unpaid orders; enforced by business state, not only by this grant.' }),
  p('orders.cancel.unpaid', 'Commerce', 'Cancel eligible unpaid orders', [SA, SM, OM], { requires: ['orders.read'], reasonRequired: true }),
  p('orders.cancelRequest.paid', 'Commerce', 'Request cancellation of a paid order', [SA, SM, OM], { requires: ['orders.read'], reasonRequired: true }),
  p('orders.cancelReview.financial', 'Finance', 'Review a paid cancellation financially', [SA, FM], { requires: ['orders.read', 'payments.read'], reasonRequired: true }),
  p('customers.read', 'Commerce', 'View customer contact details and order history', [SA, SM, FM, OM], { requires: ['orders.read'] }),
  p('customers.setup.resend', 'Commerce', 'Resend the account setup link to a customer', [SA, SM], { requires: ['customers.read'], note: 'T33. Only for order-made accounts still waiting for a password; each use is audited.' }),
  p('customers.edit', 'Commerce', 'Edit customer accounts', [SA], { requires: ['customers.read'], reasonRequired: true, note: 'Proposed default (open matrix point C4).' }),
  p('subscribers.manage', 'Commerce', 'Manage newsletter subscribers', [SA, SM], { note: 'Proposed default (open matrix point C3).' }),

  // ---- Finance ----
  p('payments.read', 'Finance', 'View payment records', [SA, SM, FM]),
  p('payments.confirmManual', 'Finance', 'Confirm a verified manual payment', [SA, FM], { requires: ['payments.read', 'orders.read'], reasonRequired: true }),
  p('payments.settings.manage', 'Finance', 'Payment settings, QR, switches and connection tests', [SA], { status: 'reserved', note: 'PAY-01 gating in B06.' }),

  // ---- Storefront ----
  p('content.site.edit', 'Storefront', 'Edit website content, page SEO and storefront text', [SA, SM, CM]),
  p('content.appearance.edit', 'Storefront', 'Edit global appearance', [SA, SM]),
  p('media.read', 'Storefront', 'View ordinary media', [SA, SM, CM]),
  p('media.upload', 'Storefront', 'Upload and edit ordinary media', [SA, SM, CM], { requires: ['media.read'] }),
  p('media.archive', 'Storefront', 'Archive and restore ordinary media', [SA, SM, CM], { requires: ['media.read'] }),
  p('email.templates.edit', 'Storefront', 'Edit approved email content', [SA, SM, CM]),
  p('email.log.read', 'Administration', 'View the email log', [SA]),
  p('email.transport.manage', 'Administration', 'Email delivery settings and secrets', [SA]),
  p('email.transport.test', 'Administration', 'Send a test email', [SA], { requires: ['email.transport.manage'] }),

  // ---- Reserved: future capabilities. Inactive, hidden, never authorize. ----
  p('store.availability.set', 'Commerce', 'Pause or resume the store', [SA, SM], { status: 'reserved', reasonRequired: true, note: 'STORE-01 (B06).' }),
  p('orders.create.manual', 'Commerce', 'Create orders manually', [SA, SM], { status: 'reserved', note: 'ORD-01.' }),
  p('orders.export.operational', 'Commerce', 'Export fulfilment data', [SA, SM, OM], { status: 'reserved', reasonRequired: true, note: 'ORD-04.' }),
  p('orders.returns.recommend', 'Commerce', 'Recommend return outcomes', [SA, SM, OM], { status: 'reserved', note: 'RET-01.' }),
  p('orders.returns.resolve', 'Commerce', 'Approve return and delivery resolutions', [SA, SM], { status: 'reserved', note: 'RET-01.' }),
  p('refunds.request', 'Finance', 'Request a refund', [SA, FM], { status: 'reserved', note: 'FIN-02.' }),
  p('refunds.execute', 'Finance', 'Approve and execute refunds', [SA], { status: 'reserved', reasonRequired: true, note: 'FIN-02.' }),
  p('finance.reconcile', 'Finance', 'Reconciliation, invoices and credit notes', [SA, FM], { status: 'reserved', note: 'FIN-04/05.' }),
  p('finance.correct.authorize', 'Finance', 'Authorize exceptional financial corrections', [SA], { status: 'reserved', reasonRequired: true, note: 'FIN-06.' }),
  p('finance.export', 'Finance', 'Export financial data', [SA, FM], { status: 'reserved', reasonRequired: true, note: 'FIN-01.' }),
  p('analytics.content.read', 'Workspace', 'Aggregate content and traffic analytics', [SA, SM, CM], { status: 'reserved', note: 'ANA-01.' }),
]

export const PERMISSION_BY_ID: ReadonlyMap<string, PermissionDef> = new Map(PERMISSIONS.map((d) => [d.id, d]))
export const ACTIVE_PERMISSION_IDS: readonly string[] = PERMISSIONS.filter((d) => d.status === 'active').map((d) => d.id)

/**
 * Approved default grants for the four configurable roles (matrix: A and C cells grant, R cells grant read only,
 * "-" grants nothing). Conditional (C) cells are granted here and narrowed by scope/state rules in the engine callers.
 * Every entry must stay inside its ceiling; `validateRegistry()` and the tests prove it.
 */
export const DEFAULT_GRANTS: Record<Exclude<Role, 'superAdmin'>, readonly string[]> = {
  storeManager: [
    'profile.edit', 'permissions.viewOwn', 'audit.read.scoped',
    'catalog.read', 'catalog.draft', 'catalog.edit.descriptive', 'catalog.publish.descriptive', 'catalog.publish.new',
    'catalog.edit.commercial', 'catalog.archive', 'catalog.taxonomy.manage', 'catalog.variant.descriptive', 'catalog.variant.commercial',
    'inventory.read', 'inventory.adjust',
    'orders.read', 'orders.process', 'orders.dispatch', 'orders.cancel.unpaid', 'orders.cancelRequest.paid',
    'customers.read', 'customers.setup.resend', 'subscribers.manage', 'payments.read',
    'content.site.edit', 'content.appearance.edit', 'media.read', 'media.upload', 'media.archive', 'email.templates.edit',
  ],
  financeManager: [
    'profile.edit', 'permissions.viewOwn', 'audit.read.scoped',
    'orders.read', 'orders.cancelReview.financial', 'customers.read',
    'payments.read', 'payments.confirmManual',
  ],
  orderManager: [
    'profile.edit', 'permissions.viewOwn', 'audit.read.scoped',
    'catalog.read', 'inventory.read',
    'orders.read', 'orders.process', 'orders.dispatch', 'orders.cancel.unpaid', 'orders.cancelRequest.paid',
    'customers.read',
  ],
  contentManager: [
    'profile.edit', 'permissions.viewOwn', 'audit.read.scoped',
    'catalog.read', 'catalog.draft', 'catalog.edit.descriptive', 'catalog.publish.descriptive',
    'catalog.taxonomy.manage', 'catalog.variant.descriptive', 'inventory.read',
    'content.site.edit', 'media.read', 'media.upload', 'media.archive', 'email.templates.edit',
  ],
}

/** Checks the registry itself: unique IDs, ceilings, defaults inside ceilings, dependencies exist and are grantable. */
export function validateRegistry(): string[] {
  const errors: string[] = []
  const seen = new Set<string>()
  for (const d of PERMISSIONS) {
    if (seen.has(d.id)) errors.push(`duplicate id ${d.id}`)
    seen.add(d.id)
    if (!d.ceiling.includes('superAdmin')) errors.push(`${d.id}: Super Admin must be in every ceiling`)
    for (const r of d.requires ?? []) {
      const dep = PERMISSION_BY_ID.get(r)
      if (!dep) errors.push(`${d.id}: unknown dependency ${r}`)
      else if (d.ceiling.some((role) => !dep.ceiling.includes(role))) errors.push(`${d.id}: dependency ${r} is not available to every role that may hold ${d.id}`)
    }
  }
  for (const role of CONFIGURABLE_ROLES) {
    for (const id of DEFAULT_GRANTS[role]) {
      const d = PERMISSION_BY_ID.get(id)
      if (!d) errors.push(`${role}: unknown default ${id}`)
      else if (d.status !== 'active') errors.push(`${role}: default ${id} is reserved`)
      else if (!d.ceiling.includes(role)) errors.push(`${role}: default ${id} exceeds ceiling`)
      else for (const r of d.requires ?? []) if (!DEFAULT_GRANTS[role].includes(r)) errors.push(`${role}: default ${id} lacks dependency ${r}`)
    }
  }
  return errors
}

// ---------- B05: what the role editor may change ----------
/** Always held by every staff role; the editor cannot remove them. */
export const MANDATORY_PERMISSIONS: readonly string[] = ['profile.edit', 'permissions.viewOwn']
/** Where a permission really gates something today. Anything not listed is not enforced until B06. */
const ENFORCED: readonly string[] = ['orders.read', 'payments.read', 'payments.confirmManual', 'customers.read', 'customers.setup.resend', 'audit.read.scoped']
const PARTLY: readonly string[] = ['orders.process', 'orders.cancel.unpaid', 'orders.cancelRequest.paid']
export type Enforcement = 'enforced' | 'partly' | 'not-yet'
export const enforcementOf = (id: string): Enforcement => (ENFORCED.includes(id) ? 'enforced' : PARTLY.includes(id) ? 'partly' : 'not-yet')
/** Locked in the editor: mandatory, or removing it would change nothing yet. */
export const isLocked = (id: string): boolean => MANDATORY_PERMISSIONS.includes(id) || enforcementOf(id) === 'not-yet'
export const SENSITIVE_GROUP_PREFIXES: readonly string[] = ['orders.', 'payments.', 'customers.', 'inventory.']
export const isSensitive = (id: string): boolean => SENSITIVE_GROUP_PREFIXES.some((p) => id.startsWith(p))
