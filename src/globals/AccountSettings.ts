import type { Field, GlobalConfig } from 'payload'
import { dropCacheHook } from '../lib/cache'
import { ACCOUNT_DEFAULTS, GROUP_LABELS } from '../lib/accountText'
import { staffOnly } from '../lib/access'
import { previewField } from '../fields/preview'

// The page each tab controls. Tabs without links need a real order or show no page of their own.
const PREVIEWS: Record<keyof typeof ACCOUNT_DEFAULTS, { links?: [string, string][]; note?: string }> = {
  general: {},
  tracking: { note: 'This page belongs to a real order, so it has no general preview. Use the private tracking link of a test order.' },
  login: { links: [['log in page', '/account/login']] },
  register: { links: [['create account page', '/account/register']] },
  forgot: { links: [['forgot password page', '/account/forgot-password']] },
  reset: { links: [['reset password page', '/account/reset-password']], note: 'Without an emailed link this shows only the "link not valid" message.' },
  setup: { links: [['set password page', '/account/setup']], note: 'Without an emailed link this shows only the "link not valid" message.' },
  verify: { links: [['email confirmation page', '/account/verify']], note: 'Without an emailed link this shows only the "link not valid" message.' },
  account: { links: [['account page', '/account']], note: 'You are sent to the log in page unless this browser is signed in as a shopper.' },
  confirm: { note: 'This page appears only after a real payment, so it has no general preview. Place a test order to see it.' },
  reminder: { note: 'This is a pop-up shown to a shopper with an unpaid order, so it has no page to preview.' },
}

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
        fields: [
          // General holds shared labels and settings, not a page, so it has no preview. These settings have no drafts.
          ...(PREVIEWS[g].links || PREVIEWS[g].note ? [previewField('preview', (PREVIEWS[g].links || []).map(([label, href]) => ({ label, href })), PREVIEWS[g].note || 'Click Save to see your changes.')] : []),
          ...toFields(ACCOUNT_DEFAULTS[g] as Record<string, string | boolean>),
        ],
      })),
    },
  ],
}