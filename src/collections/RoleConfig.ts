import type { CollectionConfig, Field } from 'payload'
import { adminOnly } from '../lib/access'
import { roleConfigEndpoints } from '../lib/rbac/roleConfigEndpoints'
import { inRoleConfigWrite } from '../lib/rbac/roleConfigScope'

const refuse = () => Object.assign(new Error('Role configuration can only be changed through the role editor.'), { status: 403, code: 'ROLE_CONFIG_PROTECTED' })
const appendOnly = (slug: string, fields: Field[], endpoints: CollectionConfig['endpoints'] = []): CollectionConfig => ({
  slug, graphQL: false, admin: { hidden: true },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  hooks: {
    beforeOperation: [({ operation }: any) => {
      if (operation === 'update' || operation === 'delete' || (operation === 'create' && !inRoleConfigWrite())) throw refuse()
    }],
    beforeDelete: [() => { throw refuse() }],
  },
  endpoints,
  fields: [{ name: 'key', type: 'text', required: true, unique: true, index: true }, { name: 'role', type: 'text', required: true, index: true }, ...fields],
})

export const RoleConfigVersions = appendOnly('role-config-versions', [
  { name: 'version', type: 'number', required: true },
  { name: 'previousGrants', type: 'json', required: true },
  { name: 'grants', type: 'json', required: true },
  { name: 'operation', type: 'text', required: true },
  { name: 'restoredFromVersion', type: 'number' },
  { name: 'reason', type: 'textarea', required: true },
  { name: 'actorId', type: 'text', required: true },
  { name: 'actorName', type: 'text' },
  { name: 'at', type: 'date', required: true },
  { name: 'auditEventId', type: 'text', required: true },
], roleConfigEndpoints)

export const RoleConfigDrafts = appendOnly('role-config-drafts', [
  { name: 'baseVersion', type: 'number', required: true },
  { name: 'revision', type: 'number', required: true },
  { name: 'grants', type: 'json' },
  { name: 'discarded', type: 'checkbox', defaultValue: false },
  { name: 'actorId', type: 'text', required: true },
  { name: 'at', type: 'date', required: true },
])
