/**
 * B04A / AUD-01 — catalogue of audit actions. PURE data + validation; no registration with Payload, no persistence.
 * Reuses the B02 contract (`../audit`): category/outcome types and REASON_REQUIRED_ACTIONS are imported, never redefined.
 *
 * The per-action field lists are PROPOSALS for B04B/B03/B06 to confirm; each integration may extend them via a new entry
 * (with the same validation) but must not widen them with secret/evidence-looking fields (assertSafeSchema rejects those).
 */
import { REASON_REQUIRED_ACTIONS, type AuditCategory } from '../audit'
import { ROLES } from '../registry'
import { assertSafeSchema, type ObjectSpec } from './redact'

export type ActorKind = 'staff' | 'system' | 'anonymous'
export type AuditActionDef = {
  action: string
  category: AuditCategory
  resource: { type: string; /** id must be present when outcome is "success" */ idRequired: boolean }
  /** Allowlist for both `before` and `after`. Anything else is dropped. */
  fields?: ObjectSpec
  /** Extra to B02's REASON_REQUIRED_ACTIONS (which always applies). */
  reasonRequired?: boolean
  /** Who may be the actor. Default: staff only. */
  actors?: readonly ActorKind[]
  /** Restricted IP/user-agent are kept only for actions that set this (security-relevant events). */
  captureNetwork?: boolean
}
export type AuditActionEntry = Readonly<Required<Pick<AuditActionDef, 'action' | 'category' | 'resource'>> & {
  fields: ObjectSpec; reasonRequired: boolean; actors: readonly ActorKind[]; captureNetwork: boolean
}>
export type AuditCatalog = ReadonlyMap<string, AuditActionEntry>

export const ACTION_PATTERN = /^[a-z][a-z0-9-]*(\.[A-Za-z][A-Za-z0-9-]*)+$/
export const AUDIT_CATEGORIES: readonly AuditCategory[] = ['staff', 'role-config', 'auth', 'catalog', 'inventory', 'order', 'payment', 'store', 'content', 'email', 'export', 'security', 'system']

export function buildCatalog(defs: readonly AuditActionDef[]): AuditCatalog {
  const map = new Map<string, AuditActionEntry>()
  for (const d of defs) {
    if (!ACTION_PATTERN.test(d.action)) throw new Error(`Audit catalogue: invalid action name "${d.action}"`)
    if (map.has(d.action)) throw new Error(`Audit catalogue: duplicate action "${d.action}"`)
    if (!AUDIT_CATEGORIES.includes(d.category)) throw new Error(`Audit catalogue: unknown category for "${d.action}"`)
    if (!/^[a-z][a-z0-9-]{1,40}$/.test(d.resource.type)) throw new Error(`Audit catalogue: invalid resource type for "${d.action}"`)
    const fields = d.fields ?? {}
    assertSafeSchema(fields)
    map.set(d.action, Object.freeze({
      action: d.action,
      category: d.category,
      resource: Object.freeze({ ...d.resource }),
      fields,
      // B02's set always wins: a definition can add a reason requirement but never remove one.
      reasonRequired: REASON_REQUIRED_ACTIONS.has(d.action) || d.reasonRequired === true,
      actors: Object.freeze([...(d.actors ?? ['staff'])]) as readonly ActorKind[],
      captureNetwork: d.captureNetwork === true,
    }))
  }
  return map
}

const role = { enum: ROLES }
const status = { enum: ['active', 'inactive'] as const }
const staffFields: ObjectSpec = { status, role, permissionVersion: 'number', isEmergency: 'boolean' }
const roleConfigFields: ObjectSpec = { role, version: 'number', grantCount: 'number', addedPermissions: { array: 'id', max: 100 }, removedPermissions: { array: 'id', max: 100 } }
const orderState: ObjectSpec = { status: 'string', paymentStatus: 'string' }

export const DEFAULT_ACTION_DEFS: readonly AuditActionDef[] = [
  // staff lifecycle (B03 connects these in integration)
  { action: 'staff.create', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: staffFields },
  { action: 'staff.activate', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: staffFields },
  { action: 'staff.deactivate', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: staffFields },
  { action: 'staff.role.assign', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: staffFields },
  // credential changes: record THAT and HOW, never any credential value
  { action: 'staff.credentials.change', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: { method: { enum: ['invitation', 'temporary-password', 'password-reset', 'self-service'] as const } }, captureNetwork: true },
  // names B03 (staffService.ts, Users.ts) actually emits. Resource type is "staff" here; B03 currently passes "users",
  // so B04B must map it (or change B03) before routing B03 events through buildAuditEvent (RESOURCE_MISMATCH otherwise).
  // B08: staff email change approval. Addresses are PII: only the domains are recorded, never the full address.
  { action: 'staff.emailChange.request', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: { workflow: 'string', newDomain: 'string' } },
  { action: 'staff.emailChange.approve', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: { workflow: 'string', requester: 'id' } },
  { action: 'staff.emailChange.reject', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: { workflow: 'string', requester: 'id' } },
  { action: 'staff.emailChange.cancel', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: { workflow: 'string' } },
  { action: 'staff.emailChange.expire', category: 'staff', resource: { type: 'staff', idRequired: true }, actors: ['system', 'staff'], fields: { workflow: 'string', stage: 'string' } },
  { action: 'staff.emailChange.complete', category: 'auth', resource: { type: 'staff', idRequired: true }, actors: ['staff', 'anonymous'], captureNetwork: true, fields: { workflow: 'string', oldDomain: 'string', newDomain: 'string' } },
  { action: 'staff.superAdmin.appoint', category: 'staff', resource: { type: 'staff', idRequired: true }, fields: staffFields },
  { action: 'staff.resetPassword.admin', category: 'staff', resource: { type: 'staff', idRequired: true }, captureNetwork: true },
  { action: 'staff.onboarding.complete', category: 'auth', resource: { type: 'staff', idRequired: true }, actors: ['staff', 'anonymous'], captureNetwork: true },
  { action: 'staff.password.reset', category: 'auth', resource: { type: 'staff', idRequired: true }, actors: ['staff', 'anonymous'], captureNetwork: true },
  { action: 'staff.login', category: 'auth', resource: { type: 'staff', idRequired: true }, actors: ['staff', 'anonymous'], captureNetwork: true },
  { action: 'staff.login.emergency', category: 'security', resource: { type: 'staff', idRequired: true }, actors: ['staff', 'anonymous'], captureNetwork: true },
  { action: 'staff.login.cooldown', category: 'security', resource: { type: 'staff', idRequired: false }, actors: ['system', 'anonymous'], fields: { failedAttempts: 'number', cooldownMinutes: 'number' }, captureNetwork: true },
  // authentication / security events (anonymous or system actors are valid here)
  { action: 'auth.login.success', category: 'auth', resource: { type: 'staff', idRequired: true }, actors: ['staff'], captureNetwork: true },
  { action: 'auth.login.failure', category: 'auth', resource: { type: 'staff', idRequired: false }, actors: ['anonymous', 'system'], fields: { attemptCount: 'number' }, captureNetwork: true },
  { action: 'auth.logout', category: 'auth', resource: { type: 'staff', idRequired: true }, captureNetwork: true },
  { action: 'security.lockout', category: 'security', resource: { type: 'staff', idRequired: false }, actors: ['system', 'anonymous'], fields: { attemptCount: 'number', cooldownMinutes: 'number' }, captureNetwork: true },
  { action: 'security.emergency.login', category: 'security', resource: { type: 'staff', idRequired: true }, captureNetwork: true },
  { action: 'security.access.restricted', category: 'security', resource: { type: 'restricted-record', idRequired: false }, fields: { area: 'string', recordType: 'string' }, actors: ['staff', 'anonymous'], captureNetwork: true },
  // role configuration (B05)
  { action: 'role-config.publish', category: 'role-config', resource: { type: 'role-config', idRequired: true }, fields: roleConfigFields },
  { action: 'role-config.restore', category: 'role-config', resource: { type: 'role-config', idRequired: true }, fields: roleConfigFields },
  { action: 'role-config.reset', category: 'role-config', resource: { type: 'role-config', idRequired: true }, fields: roleConfigFields },
  // business actions (B06 connects these before enabling them)
  { action: 'payment.manualConfirm', category: 'payment', resource: { type: 'order', idRequired: true }, fields: { ...orderState, confirmedVia: 'string', amountPaid: 'number', paidAt: 'date' } },
  { action: 'payment.master.switch', category: 'payment', resource: { type: 'payment-settings', idRequired: true }, fields: { enabled: 'boolean' } },
  { action: 'payment.gateway.switch', category: 'payment', resource: { type: 'payment-settings', idRequired: true }, fields: { provider: 'string', enabled: 'boolean', mode: 'string' } },
  { action: 'system.error.status', category: 'system', resource: { type: 'error-event', idRequired: true }, fields: { status: 'string' } },
  { action: 'system.error.requeue', category: 'system', resource: { type: 'error-event', idRequired: false }, fields: { count: 'number' } },
  { action: 'system.observability.change', category: 'system', resource: { type: 'observability-settings', idRequired: false }, fields: { enabled: 'boolean', hostChanged: 'boolean', keyChanged: 'boolean' } },
  { action: 'system.storage.change', category: 'system', resource: { type: 'storage-settings', idRequired: false }, fields: { provider: 'string', endpointHost: 'string', bucketsChanged: 'boolean', accessChanged: 'boolean' } },
  { action: 'store.availability.set', category: 'store', resource: { type: 'store-settings', idRequired: true }, fields: { available: 'boolean' } },
  { action: 'inventory.adjust', category: 'inventory', resource: { type: 'product', idRequired: true }, fields: { variantId: 'id', quantity: 'number', reserved: 'number', delta: 'number' } },
  { action: 'order.cancel', category: 'order', resource: { type: 'order', idRequired: true }, fields: { ...orderState, stockReleased: 'boolean' } },
  // address detail (line1/line2, recipient) is deliberately NOT allowlisted: names of changed fields + coarse location only
  { action: 'order.shipping.correct', category: 'order', resource: { type: 'order', idRequired: true }, fields: { changedFields: { array: 'string', max: 20 }, city: 'string', state: 'string', postalCode: 'string', country: 'string' } },
  { action: 'order.tracking.correct', category: 'order', resource: { type: 'order', idRequired: true }, fields: { trackingNumber: 'string', carrier: 'string' } },
  { action: 'finance.correct', category: 'payment', resource: { type: 'order', idRequired: true }, fields: { ...orderState, amount: 'number', currency: 'string' } },
  // T33: a staff member re-sent an account setup link. Never the link, the code or the address: order number and outcome only.
  { action: 'customer.setupLink.resend', category: 'auth', resource: { type: 'customer', idRequired: false }, fields: { orderNumber: 'string', status: 'string' } },
  // export (B04B): metadata only, never exported content
  { action: 'audit.export', category: 'export', resource: { type: 'audit-export', idRequired: false }, fields: { format: { enum: ['csv', 'json'] as const }, recordCount: 'number', categories: { array: { enum: AUDIT_CATEGORIES }, max: 20 }, from: 'date', to: 'date' }, actors: ['staff', 'anonymous'], captureNetwork: true },
]

export const DEFAULT_CATALOG: AuditCatalog = buildCatalog(DEFAULT_ACTION_DEFS)
