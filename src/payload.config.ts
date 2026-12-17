import path from 'path'
import { fileURLToPath } from 'url'
import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Products } from './collections/Products'
import { Orders } from './collections/Orders'
import { Subscribers } from './collections/Subscribers'
import { HomePage } from './globals/HomePage'
import { SiteSettings } from './globals/SiteSettings'

import { Customers } from './collections/Customers'
import { EmailLog } from './collections/EmailLog'
import { EmailOutbox } from './collections/EmailOutbox'
import { StaffNotifications, StaffNotificationReads } from './collections/StaffNotifications'
import { SetupTokens } from './collections/SetupTokens'
import { PaymentCredentials } from './collections/PaymentCredentials'
import { PaymentAudit } from './collections/PaymentAudit'
import { PaymentProofs } from './collections/PaymentProofs'
import { AuditLog } from './collections/AuditLog'
import { installAuditStore } from './lib/rbac/audit-store/install'
import { PaymentSettings } from './globals/PaymentSettings'

import { AuthThrottle, StaffSessions, StaffTokens } from './collections/StaffSecurity'
import { EmailSettings } from './globals/EmailSettings'
import { AccountSettings } from './globals/AccountSettings'
import { secureCollections, secureGlobals } from './lib/secure'


const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// An empty secret would silently weaken every login, so stop with a clear message instead.
const secret = process.env.PAYLOAD_SECRET
if (!secret) throw new Error('PAYLOAD_SECRET is not set. Add a long random value to .env (see the progress log).')

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { titleSuffix: ' — SATSUKI Admin' },
    components: {
        providers: ['/components/admin/SessionWatcher#SessionWatcher'],
        // beforeDashboard: ['/components/admin/DashboardKpis#DashboardKpis']
        views: {
          dashboard: { Component : '/components/admin/Dashboard#Dashboard' },
          // T34: read-only list of order-made accounts waiting for a password (server checks customers.read).
          pendingAccounts: { Component: '/components/admin/PendingAccounts#PendingAccounts', path: '/pending-accounts' },
        },
        afterNavLinks:['/components/admin/NavScrollKeeper#NavScrollKeeper']
      },
    theme: 'all'
  },
  collections: secureCollections([Users, Media, Products, Orders, Subscribers, Customers, EmailLog, EmailOutbox, StaffNotifications, StaffNotificationReads, SetupTokens, PaymentCredentials, PaymentAudit, PaymentProofs, StaffTokens, StaffSessions, AuthThrottle, AuditLog]),
  globals: secureGlobals([SiteSettings, HomePage, EmailSettings, AccountSettings, PaymentSettings]),
  // B04B: the durable audit store is installed once Payload is up, so mandatory auditing stops failing closed.
  onInit: async (payload) => { await installAuditStore(payload) },
  editor: lexicalEditor(),
  secret,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  // SQLite is perfect for local dev. For production switch to @payloadcms/db-postgres
  // (or db-mongodb) and use cloud storage for media.
  db: sqliteAdapter({
    client: { url: process.env.DATABASE_URI || 'file:./satsuki.db' },
    // Stock holds, confirmation and expiry all run inside database transactions; SQLite has them off unless this is set.
    transactionOptions: {},
    push: process.env.DB_PUSH !== 'false',
  }),
  sharp,
})