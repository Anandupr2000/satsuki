import type { Field, GlobalConfig } from 'payload'
import { adminOnly } from '../lib/access'
import { encryptSecret, isEncrypted } from '../lib/crypto'
import { EMAIL_DEFAULTS } from '../lib/emailTemplates'

// Secret fields are write-only: the API and the admin screen never receive the stored value
// (afterRead blanks it). Server code reads it with `context: { readSecrets: true }`.
const secret = (name: string, label: string, description: string): Field => ({
  name,
  label,
  type: 'text',
  admin: { description, autoComplete: 'new-password' },
  hooks: {
    afterRead: [({ value, req }) => ((req.context as any)?.readSecrets ? value : value ? '' : value)],
  },
})
const savedFlag = (name: string, label: string): Field => ({
  name,
  label,
  type: 'checkbox',
  defaultValue: false,
  admin: { readOnly: true, description: 'Shows whether a value is saved. The value itself is never shown.' },
})

const tpl = (name: string, label: string, fields: Record<string, string>): Field => ({
  name,
  label,
  type: 'group',
  fields: Object.entries(fields).map(([n, d]) => ({ name: n, type: d.length > 80 ? 'textarea' : 'text', defaultValue: d }) as Field),
})

const SECRETS: [string, string][] = [
  ['googleAppPassword', 'googleAppPasswordSet'],
  ['resendApiKey', 'resendApiKeySet'],
]

export const EmailSettings: GlobalConfig = {
  slug: 'email-settings',
  label: 'Email settings',
  admin: { group: 'Content', description: 'How the store sends email. Admin users only.' },
  access: { read: adminOnly, update: adminOnly },
  hooks: {
    beforeChange: [
      async ({ data, req }) => {
        const prev: any = await (req.payload as any)
          .findGlobal({ slug: 'email-settings', depth: 0, req, context: { readSecrets: true } })
          .catch(() => ({}))
        for (const [key, flag] of SECRETS) {
          const incoming = typeof data[key] === 'string' ? data[key].trim() : ''
          if (incoming && !isEncrypted(incoming)) data[key] = encryptSecret(incoming) // throws a clear error if ENCRYPTION_KEY is missing
          else if (!incoming) data[key] = prev?.[key] || null // blank keeps the saved value
          data[flag] = Boolean(data[key])
        }
        return data
      },
    ],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Provider',
          fields: [
            {
              name: 'provider',
              type: 'select',
              defaultValue: 'none',
              options: [
                { label: 'Not set up (no emails are sent)', value: 'none' },
                { label: 'Google account (Gmail or Google Workspace)', value: 'google' },
                { label: 'Resend (optional, for later)', value: 'resend' },
              ],
            },
            { name: 'senderName', type: 'text', defaultValue: 'SATSUKI' },
            { name: 'senderEmail', type: 'email', admin: { description: 'The address emails come from. With Google it must be the account itself or an alias set up in Gmail.' } },
            { name: 'replyTo', type: 'email' },
            {
              name: 'dailyLimit',
              type: 'number',
              defaultValue: 400,
              min: 1,
              admin: { description: 'Stop sending after this many emails in 24 hours. Keep it below your account\u2019s real limit (free Gmail is lower than Google Workspace).' },
            },
          ],
        },
        {
          label: 'Google account',
          fields: [
            { name: 'googleUser', label: 'Google account address', type: 'email' },
            secret(
              'googleAppPassword',
              'App Password',
              'In your Google account: turn on 2-Step Verification, then create an App Password for Mail and paste the 16 characters here. Leave blank to keep the saved one.',
            ),
            savedFlag('googleAppPasswordSet', 'App Password saved'),
          ],
        },
        {
          label: 'Resend',
          fields: [
            secret('resendApiKey', 'API key', 'From your Resend dashboard. The sending domain must be verified in Resend first. Leave blank to keep the saved one.'),
            savedFlag('resendApiKeySet', 'API key saved'),
          ],
        },
        {
          label: 'Test and status',
          fields: [
            {
              name: 'emailTest',
              type: 'ui',
              admin: { components: { Field: '/components/admin/EmailTest#EmailTest' } },
            },
            { name: 'lastSuccessAt', type: 'date', admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
            { name: 'lastError', type: 'text', admin: { readOnly: true, description: 'Most recent send problem (never contains passwords)' } },
          ],
        },
        {
          label: 'Templates',
          fields: [
            { type: 'ui', name: 'emailPreview', admin: { components: { Field: '/components/admin/EmailPreview#EmailPreview' } } },
            {
              type: 'ui',
              name: 'placeholdersNote',
              admin: { components: { Field: '/components/admin/PlaceholderNote#PlaceholderNote' } },
            },
            {
              name: 'templates',
              type: 'group',
              fields: [
                tpl('orderReceived', 'Order received', EMAIL_DEFAULTS.orderReceived),
                tpl('passwordReset', 'Password reset', EMAIL_DEFAULTS.passwordReset),
                tpl('verifyEmail', 'Email confirmation', EMAIL_DEFAULTS.verifyEmail),
                {
                  name: 'backInStock',
                  label: 'Back in stock',
                  type: 'group',
                  admin: { description: 'New drafts start from this text. Drafts that already exist keep their own. Leave a field empty to use the built-in text.' },
                  fields: [
                    { name: 'subject', type: 'text', defaultValue: EMAIL_DEFAULTS.backInStock.subject },
                    { name: 'body', type: 'textarea', defaultValue: EMAIL_DEFAULTS.backInStock.body, admin: { rows: 12, description: '{item} is the product name. {productLink} is the link to it and must stay in the text.' }, validate: (v: unknown) => !v || String(v).includes('{productLink}') || 'Keep {productLink} in the text.' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
}