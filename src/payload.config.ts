import path from 'path'
import { fileURLToPath } from 'url'
import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Products } from './collections/Products'
import { Orders } from './collections/Orders'
import { Subscribers } from './collections/Subscribers'
import { RestockNotices, RestockRequests, RestockSettings } from './collections/Restock'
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
import { captureError, isExpected } from './lib/obs/capture'
import { installObservability } from './lib/obs/install'
import { captureCollectionEndpoints, captureGlobalEndpoints } from './lib/obs/endpoints'
import { ProductCollections } from './collections/ProductCollections'
import { ErrorEvents } from './collections/ErrorEvents'
import { ObservabilitySettings } from './globals/ObservabilitySettings'
import { installAuditStore } from './lib/rbac/audit-store/install'
import { RoleConfigDrafts, RoleConfigVersions } from './collections/RoleConfig'
import { blockStaffJwtFallback } from './lib/rbac/sessions'
import { PaymentSettings } from './globals/PaymentSettings'
import { StorageSettings } from './globals/StorageSettings'

import { StaffApprovals } from './collections/StaffApprovals'
import { AuthThrottle, StaffSessions, StaffTokens } from './collections/StaffSecurity'
import { EmailSettings } from './globals/EmailSettings'
import { AccountSettings } from './globals/AccountSettings'
import { secureCollections, secureGlobals } from './lib/secure'
import { storagePlugins } from './lib/storage'


const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// An empty secret would silently weaken every login, so stop with a clear message instead.
const secret = process.env.PAYLOAD_SECRET
if (!secret) throw new Error('PAYLOAD_SECRET is not set. Add a long random value to .env (see the progress log).')

const usePostgres = /^postgres(ql)?:\/\//.test(process.env.DATABASE_URI || '')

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
          roleEditor: { Component: '/components/admin/RoleEditor#RoleEditor', path: '/roles' },
          myApprovals: { Component: '/components/admin/MyApprovals#MyApprovals', path: '/approvals' },
          myPermissions: { Component: '/components/admin/MyPermissions#MyPermissions', path: '/my-permissions' },
          pendingAccounts: { Component: '/components/admin/PendingAccounts#PendingAccounts', path: '/pending-accounts' },
        },
        afterNavLinks:['/components/admin/NavScrollKeeper#NavScrollKeeper']
      },
    theme: 'all'
  },
  collections: captureCollectionEndpoints(secureCollections([Users, Media, Products, ProductCollections, Orders, Subscribers, RestockRequests, RestockNotices, Customers, EmailLog, EmailOutbox, StaffNotifications, StaffNotificationReads, SetupTokens, PaymentCredentials, PaymentAudit, PaymentProofs, StaffTokens, StaffSessions, AuthThrottle, AuditLog, RoleConfigVersions, RoleConfigDrafts, StaffApprovals, ErrorEvents])),
  globals: captureGlobalEndpoints(secureGlobals([SiteSettings, HomePage, EmailSettings, AccountSettings, PaymentSettings, StorageSettings, ObservabilitySettings, RestockSettings])),
  // B04B: the durable audit store is installed once Payload is up, so mandatory auditing stops failing closed.
  onInit: async (payload) => {
    blockStaffJwtFallback(payload)
    await installAuditStore(payload)
    installObservability(payload)
  },
  // OBS-01: unexpected failures inside collections, hooks and admin operations. Caller-caused 4xx are not system errors.
  hooks: {
    afterError: [({ error, collection, req }: any) => {
      if (isExpected(error)) return
      captureError({ category: 'cms_admin', module: collection ? `collection:${collection.slug}` : 'payload', operation: String(req?.pathname || '').slice(0, 120), error, context: { collection: collection?.slug, route: req?.pathname } })
    }],
  },
  editor: lexicalEditor(),
  secret,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  // SQLite is perfect for local dev. For production switch to @payloadcms/db-postgres
  // (or db-mongodb) and use cloud storage for media.
  // B04C: PostgreSQL (Neon) when DATABASE_URI is a postgres:// URL; SQLite for local development otherwise.
  // Postgres never uses `push`: schema changes ship only as reviewed migrations in src/migrations-pg (a separate
  // baseline; the SQLite migrations in src/migrations are never run against Postgres).
  db: usePostgres
    ? postgresAdapter({
        pool: { connectionString: process.env.DATABASE_URI, max: Number(process.env.DB_POOL_MAX) || 5 },
        migrationDir: path.resolve(dirname, 'migrations-pg'),
        push: false,
      })
    : sqliteAdapter({
        client: { url: process.env.DATABASE_URI || 'file:./satsuki.db' },
        // Stock holds, confirmation and expiry all run inside database transactions; SQLite has them off unless this is set.
        transactionOptions: {},
        push: process.env.DB_PUSH !== 'false',
      }),
  plugins: storagePlugins(),
  sharp,
})