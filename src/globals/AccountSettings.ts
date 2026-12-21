import type { Field, GlobalConfig } from 'payload'
import { dropCacheHook } from '../lib/cache'
import { ACCOUNT_DEFAULTS, GROUP_LABELS } from '../lib/accountText'
import { staffOnly } from '../lib/access'

const toFields = (defs: Record<string, string | boolean>): Field[] =>
  Object.entries(defs).map(([name, def]) =>
    typeof def === 'boolean'
      ? ({ name, type: 'checkbox', defaultValue: def } as Field)
      : ({ name, type: def.length > 90 ? 'textarea' : 'text', defaultValue: def } as Field),
  )

export const AccountSettings: GlobalConfig = {
  slug: 'account-settings',
  hooks: { afterChange: [dropCacheHook] },
  label: 'Account and order tracking',
  admin: { group: 'Content', description: 'All text on the account pages, the order progress page and the thank-you page.' },
  access: { read: () => true, update: staffOnly },
  fields: [
    {
      type: 'tabs',
      tabs: (Object.keys(ACCOUNT_DEFAULTS) as (keyof typeof ACCOUNT_DEFAULTS)[]).map((g) => ({
        name: g,
        label: GROUP_LABELS[g],
        fields: toFields(ACCOUNT_DEFAULTS[g] as Record<string, string | boolean>),
      })),
    },
  ],
}