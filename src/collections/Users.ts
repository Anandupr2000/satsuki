import { APIError, type CollectionConfig } from 'payload'
import { adminOnly, isAdminUser, isStaffUser, staffOnly } from '../lib/access'
import { resolveRole } from '../lib/rbac/identity'

// Staff accounts. Exactly five fixed roles (see lib/rbac/registry.ts). The legacy values `admin` and `finance`
// stay selectable only so existing accounts keep working until the role migration (npm run rbac:migrate-roles) runs.
const deny = (message: string) => new APIError(message, 403, undefined, true)

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email' },
  auth: {
    // Set to 0 to disable lockouts completely (recommended for dev only)
    maxLoginAttempts: process.env.NODE_ENV === 'development' ? 0 : 5,
    // Or keep lockTime short during development (in milliseconds)
    lockTime: process.env.NODE_ENV === 'development' ? 10 * 1000 : 600 * 1000,
  },
  access: {
    read: staffOnly,
    create: adminOnly,
    update: ({ req, id }) => isAdminUser(req.user) || (isStaffUser(req.user) && String(req.user!.id) === String(id)),
    delete: adminOnly,
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, operation, req, context }) => {
        if (operation === 'create') {
          // Only trusted provisioning code may mark the protected emergency account.
          if (data?.isEmergency && !context?.trustedProvisioning) throw deny('This account type cannot be created here.')
          return data
        }
        const me = req.user && req.user.collection === 'users' ? String(req.user.id) : null
        const isSelf = me !== null && String(originalDoc?.id) === me
        const roleChanges = data?.role !== undefined && resolveRole(data.role) !== resolveRole(originalDoc?.role)
        const deactivates = data?.status === 'inactive' && originalDoc?.status !== 'inactive'
        // Nobody removes their own authority: no self-demotion, no self-deactivation.
        if (isSelf && (roleChanges || deactivates)) throw deny('You cannot change your own role or deactivate your own account.')
        // The emergency account is protected: always an active Super Admin, designation cannot be added or removed.
        if (originalDoc?.isEmergency && (roleChanges && resolveRole(data.role) !== 'superAdmin' || deactivates)) throw deny('This protected account cannot be demoted or deactivated.')
        if (data?.isEmergency !== undefined && Boolean(data.isEmergency) !== Boolean(originalDoc?.isEmergency) && !context?.trustedProvisioning) throw deny('The protected designation cannot be changed here.')
        return data
      },
    ],
    beforeDelete: [
      ({ req, id }) => {
        if (req.user && String(req.user.id) === String(id)) throw deny('You cannot delete your own account.')
        return undefined
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text' },
    {
      // No default on purpose: a new staff account must be given a role deliberately; nothing is ever granted silently.
      name: 'role', type: 'select', required: true,
      options: [
        { label: 'Super Administrator', value: 'superAdmin' },
        { label: 'Store Manager', value: 'storeManager' },
        { label: 'Finance Manager', value: 'financeManager' },
        { label: 'Order Manager', value: 'orderManager' },
        { label: 'Content Manager', value: 'contentManager' },
        { label: 'Admin (older value, counts as Super Administrator)', value: 'admin' },
        { label: 'Finance (older value, counts as Finance Manager)', value: 'finance' },
      ],
      access: { update: ({ req }) => isAdminUser(req.user) },
      admin: { position: 'sidebar', description: 'Only Super Administrators can change roles. An account with no valid role has no access.' },
    },
    {
      name: 'status', type: 'select', defaultValue: 'active', required: true,
      options: [{ label: 'Active', value: 'active' }, { label: 'Inactive', value: 'inactive' }],
      access: { update: ({ req }) => isAdminUser(req.user) },
      admin: { position: 'sidebar', description: 'Inactive accounts cannot use the CMS. History is kept; accounts are never deleted.' },
    },
    {
      name: 'isEmergency', label: 'Protected emergency account', type: 'checkbox', defaultValue: false,
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true, description: 'Set only by secure provisioning. Always an active Super Administrator.' },
    },
    {
      name: 'permissionVersion', type: 'number', defaultValue: 0,
      access: { create: () => false, update: () => false },
      admin: { position: 'sidebar', readOnly: true, description: 'Published permission version this account was last issued under.' },
    },
  ],
}
