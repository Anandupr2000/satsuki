import type { Field, GlobalConfig } from 'payload'
import { recordAudit } from '../lib/rbac/audit'
import { adminOnly } from '../lib/access'
import { encryptSecret, isEncrypted } from '../lib/crypto'
import { parseServiceAccount, spreadsheetIdFromUrl } from '../lib/obs/sheets'

// OBS-01. Where error reports are copied (Google Sheets). Only a Super Administrator can see or change this.
// The service-account key is write-only and stored encrypted (same rule as the email and storage secrets).
const ro = (name: string, label: string, type: 'text' | 'date' | 'checkbox' | 'number', description?: string): Field => ({ name, label, type, admin: { readOnly: true, ...(description ? { description } : {}) } } as Field)

export const ObservabilitySettings: GlobalConfig = {
  slug: 'observability-settings',
  label: 'Error reporting (Google Sheets)',
  admin: { group: 'Administration', description: 'Failures are always stored in the database. Optionally a copy is sent to one Google Sheet for easy viewing. Super Administrator only.' },
  access: { read: adminOnly, update: adminOnly },
  hooks: {
    afterChange: [
      async ({ doc, previousDoc, req }) => {
        if ((req.context as any)?.obsInternal) return doc
        // fail-closed: a change to where error reports go must be audited (never the key or the link itself)
        await recordAudit(req.user, { category: 'system', action: 'system.observability.change', resource: { type: 'observability-settings' }, after: { enabled: Boolean(doc.enabled), hostChanged: doc.spreadsheetId !== previousDoc?.spreadsheetId, keyChanged: doc.serviceAccountEmail !== previousDoc?.serviceAccountEmail } } as any, { req })
        return doc
      },
    ],
    beforeChange: [
      async ({ data, req }) => {
        const prev: any = await (req.payload as any).findGlobal({ slug: 'observability-settings', depth: 0, req, context: { readSecrets: true } }).catch(() => ({}))
        if ((req.context as any)?.obsInternal) { data.serviceAccountKey = prev?.serviceAccountKey || null; return data } // status written by the delivery worker: the saved key must survive
        // sheet link
        const url = typeof data.sheetUrl === 'string' ? data.sheetUrl.trim() : ''
        data.sheetUrl = url || null
        data.spreadsheetId = null
        if (url) {
          const id = spreadsheetIdFromUrl(url)
          if (!id) throw new Error('Paste the link of a Google Sheet (https://docs.google.com/spreadsheets/d/…).')
          data.spreadsheetId = id
        }
        // key: blank keeps the saved one; a new one must be a valid service-account JSON
        const incoming = typeof data.serviceAccountKey === 'string' ? data.serviceAccountKey.trim() : ''
        if (incoming && !isEncrypted(incoming)) {
          const sa = parseServiceAccount(incoming)
          if (!sa) throw new Error('The key is not a valid Google service-account JSON (it needs client_email and private_key).')
          data.serviceAccountEmail = sa.client_email
          data.serviceAccountKey = encryptSecret(JSON.stringify({ client_email: sa.client_email, private_key: sa.private_key, token_uri: sa.token_uri }))
        } else if (!incoming) { data.serviceAccountKey = prev?.serviceAccountKey || null; data.serviceAccountEmail = prev?.serviceAccountEmail || null }
        data.keySet = Boolean(data.serviceAccountKey)
        if (data.enabled && (!data.spreadsheetId || !data.keySet)) throw new Error('To turn delivery on, add the sheet link and the service-account key.')
        return data
      },
    ],
  },
  fields: [
    { name: 'enabled', label: 'Send a copy of errors to the Google Sheet', type: 'checkbox', defaultValue: false },
    { name: 'sheetUrl', label: 'Google Sheet link', type: 'text', admin: { description: 'Open the sheet, copy its address from the browser. Share the sheet (Editor) with the service-account email shown below; you may also share it with your own sending email account as Viewer.' } },
    ro('spreadsheetId', 'Sheet ID', 'text'),
    {
      name: 'serviceAccountKey', label: 'Service-account key (JSON)', type: 'textarea',
      admin: { description: 'Write-only. Paste the JSON key file contents. Leave blank to keep the saved key.', autoComplete: 'off' } as any,
      hooks: { afterRead: [({ value, req }) => ((req.context as any)?.readSecrets ? value : value ? '' : value)] },
    },
    ro('keySet', 'Key saved', 'checkbox', 'Shows whether a key is saved. The key itself is never shown.'),
    ro('serviceAccountEmail', 'Share the sheet with this email (Editor)', 'text'),
    ro('lastDeliveryAt', 'Last successful delivery', 'date'),
    ro('lastDeliveryError', 'Last delivery problem', 'text'),
    ro('lastAttemptAt', 'Last delivery attempt', 'date'),
    // Status of the local emergency files and their cloud archive (written by the scheduler, never edited by hand).
    {
      name: 'emergency', label: 'Emergency files (snapshots and cloud archive)', type: 'group',
      admin: { description: 'Read-only status of the housekeeping the scheduler does for the local emergency files (see deploy.md, "When the database is down").' },
      fields: [
        ro('lastPruneAt', 'Last snapshot clean-up', 'date', 'Runs about every 4 hours.'),
        ro('lastPruneRemoved', 'Snapshots deleted in that run', 'number'),
        ro('lastArchiveAt', 'Last upload of a deleted snapshot to the cloud', 'date'),
        ro('lastArchiveKey', 'Cloud object it was saved to', 'text'),
        ro('lastConsolidationCheckAt', 'Last cloud archive merge check', 'date', 'Runs about every 2 months. The same time is kept as a small marker object in the cloud bucket, so it survives restarts and database outages.'),
        ro('lastConsolidationMerged', 'Monthly archive objects merged in that check', 'number'),
        ro('consolidationMarkerSaved', 'Cloud marker saved', 'checkbox'),
        ro('lastEmergencyError', 'Last problem', 'text', 'The last emergency-file housekeeping error, if any (no secrets).'),
      ],
    },
    { name: 'failuresSinceOk', type: 'number', defaultValue: 0, admin: { hidden: true } },
    { name: 'firstFailureAt', type: 'date', admin: { hidden: true } },
    { name: 'lastAlertAt', type: 'date', admin: { hidden: true } },
  ],
}
