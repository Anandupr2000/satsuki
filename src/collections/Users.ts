import { APIError, AuthenticationError, type CollectionConfig, type Field, type FieldAccess } from 'payload'
import { adminOnly, isAdminUser, isStaffUser, staffOnly } from '../lib/access'
import { alertSuperAdmins } from '../lib/rbac/alerts'
import { afterOperation } from '../lib/rbac/tx'
import { tryAudit } from '../lib/rbac/audit'
import { checkPassword } from '../lib/rbac/passwordPolicy'
import { clearLoginFailures, clientIp, gateLoginAttempt } from '../lib/rbac/loginThrottle'
import { ABSOLUTE_MS, recordSession, revokeStaffSessions, sidFromToken, staffSessionStrategy } from '../lib/rbac/sessions'
import { roleConfigVersionFor } from '../lib/rbac/roleConfigRead'
import { staffEndpoints } from '../lib/rbac/staffEndpoints'

/**
 * Staff accounts (RBAC B02 + B03). Who staff are, their role, status and credentials change ONLY through
 * lib/rbac/staffService.ts (which sets context.staffService); this collection strips such changes from any other path
 * (REST, admin form, Local API) and refuses email changes entirely until the approval workflow exists (B08).
 */
const deny = (message: string, status = 403) => new APIError(message, status, undefined, true)
const never: FieldAccess = () => false
const SELF_EDITABLE = ['name', 'phone', 'photo']
// Fields only the staff service may change.
const SERVICE_ONLY = ['role', 'status', 'onboardingState', 'mustChangePassword', 'tempPasswordExpiresAt', 'tempPasswordFingerprint', 'isEmergency', 'permissionVersion', 'roleHistory', 'createdBy', 'lastLoginAt']

const SETUP_HIDDEN = new Set(['phone', 'photo', 'role', 'designation', 'status', 'onboardingState', 'mustChangePassword', 'isEmergency', 'permissionVersion', 'createdBy', 'lastLoginAt', 'roleHistory'])
const hideOnSetup = (fields: Field[]): Field[] =>
  fields.map((f) =>
    'name' in f && SETUP_HIDDEN.has(f.name)
      ? ({ ...f, admin: { ...(f as any).admin, condition: (data: any, _sibling: unknown, { user }: { user?: unknown }) => Boolean(user) || Boolean(data?.role)} } as Field)
      : f,
  )

// Local development only. Never takes effect in production.
const RELAXED_PASSWORDS = process.env.NODE_ENV !== 'production' && process.env.RBAC_DEV_RELAXED_PASSWORDS === '1'
if (RELAXED_PASSWORDS) console.warn('[rbac] RBAC_DEV_RELAXED_PASSWORDS is on: the staff password policy is relaxed. Development only.')

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { components: { beforeList: ['/components/admin/InviteStaffLink#InviteStaffLink', '/components/admin/EmergencyInviteLink#EmergencyInviteLink'] }, useAsTitle: 'email', group: 'Administration', defaultColumns: ['email', 'name', 'role', 'status'] },
  auth: {
    // Payload's own lockout is replaced by the progressive account/IP limits in lib/rbac/loginThrottle.ts.
    maxLoginAttempts: 0,
    // Absolute session limit. Sessions cannot be refreshed (endpoint replaced), idle limit is in lib/rbac/sessions.ts.
    tokenExpiration: ABSOLUTE_MS / 1000,
    useSessions: true,
    strategies: [staffSessionStrategy],
    cookies: { sameSite: 'Lax', secure: process.env.NODE_ENV === 'production' },
    forgotPassword: { expiration: 30 * 60_000 },
  },
  endpoints: staffEndpoints,
  access: {
    admin: ({ req }) => isStaffUser(req.user), // inactive, unfinished-onboarding and role-less accounts never open the CMS
    read: staffOnly,
    create: () => false, // B07: no direct create (hides Create New). First user: Payload's setup screen; everyone else: the Invite staff popup on the Users list (createStaff)
    update: ({ req, id }) => isAdminUser(req.user) || (isStaffUser(req.user) && String(req.user!.id) === String(id)),
    delete: () => false, // accounts are deactivated, never deleted: history stays
  },
  hooks: {
    beforeOperation: [
      async ({ args, operation, req }) => {
        if (operation !== 'login') return args
        const email = String((args as any)?.data?.email ?? '').trim().toLowerCase()
        const ip = clientIp(req.headers)
        const gate = await gateLoginAttempt(req.payload, { email, ip, req })
        if (!gate.allowed) throw deny('Too many sign-in attempts. Please wait and try again later.', 429)
        if (gate.newCooldown) {
          await tryAudit({ collection: 'anonymous' }, { category: 'security', action: 'staff.login.cooldown', outcome: 'denied', after: { failedAttempts: gate.newCooldown.count, cooldownMinutes: gate.newCooldown.minutes }, network: { ip } }, { req })
          const payload = req.payload
          afterOperation(async () => {
            const known = await payload.count({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true })
            if (known.totalDocs) await alertSuperAdmins(payload, { subject: 'SATSUKI security notice: repeated failed staff sign-ins', text: 'Repeated failed sign-in attempts were blocked for a staff account. Sign-in is paused for a while. No action is needed unless this was not expected; review the audit history.' })
          })
        }
        return args
      },
    ],
    beforeLogin: [
      ({ user }) => {
        // Runs after the password was accepted. Same generic answer for every refusal.
        const u: any = user
        const onboarding = u.onboardingState === 'pending'
        const tempOk = onboarding && u.mustChangePassword && u.tempPasswordExpiresAt && new Date(u.tempPasswordExpiresAt).getTime() > Date.now()
        if (u.status === 'inactive' && !tempOk) throw new AuthenticationError()
        if (onboarding && !tempOk) throw new AuthenticationError()
        return user
      },
    ],
    afterLogin: [
      async ({ user, token, req }) => {
        const u: any = user
        const sid = sidFromToken(token)
        await clearLoginFailures(req.payload, u.email, req)
        if (sid) await recordSession(req.payload, { sid, userId: u.id, permissionVersion: u.permissionVersion, roleConfigVersion: await roleConfigVersionFor(req.payload, u.role, req), req })
        await req.payload.update({ collection: 'users', id: u.id, req, depth: 0, overrideAccess: true, context: { staffService: true }, data: { lastLoginAt: new Date().toISOString() } as any })
        await tryAudit({ ...u, collection: 'users' }, { category: 'auth', action: u.isEmergency ? 'staff.login.emergency' : 'staff.login', resource: { type: 'users', id: u.id }, network: { ip: clientIp(req.headers), userAgent: req.headers.get('user-agent') ?? undefined } }, { req })
        if (u.isEmergency) {
          const payload = req.payload
          afterOperation(() => alertSuperAdmins(payload, { excludeUserId: u.id, subject: 'SATSUKI security alert: emergency Super Administrator sign-in', text: 'The protected emergency Super Administrator account was just used to sign in. If this was not planned, deactivate access and rotate its credentials immediately, then review the audit history.' }))
        }
        return user
      },
    ],
    afterLogout: [
      async ({ req }) => {
        const u: any = req.user
        if (u?.collection === 'users' && u._sid) await revokeStaffSessions(req.payload, u.id, { onlySid: u._sid }).catch(() => undefined)
      },
    ],
    beforeValidate: [
      async ({ data, operation, originalDoc, context, req }) => {

        if (operation === 'create' && !data?.role && !(context as any)?.staffService) {
          const n = (await req.payload.count({ collection: 'users', req, overrideAccess: true })).totalDocs
          if (n === 0) data = { ...data, role: 'superAdmin' }
        }

        if (data?.password === undefined || (context as any)?.generatedSecret) return data
        
        if (RELAXED_PASSWORDS) {
          if (String(data.password).length < 8) throw deny('Password must be at least 8 characters (relaxed development mode).', 400)
          return data
        }

        const res = await checkPassword(data.password, { email: data.email ?? originalDoc?.email, name: data.name ?? originalDoc?.name })
        if (!res.ok) throw deny(res.problems.join(' '), 400)
        return data
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, operation, req, context }) => {
        const service = Boolean((context as any)?.staffService)
        if (operation === 'create') {
          const first = !service && (await req.payload.count({ collection: 'users', req, overrideAccess: true })).totalDocs === 0
          if (first) return { ...data, role: 'superAdmin', status: 'active', onboardingState: 'complete', mustChangePassword: false, isEmergency: false } // the very first account, created through Payload's setup screen
          if (!service) throw deny('New staff accounts are created from the staff invitation screen.')
          if (!data?.role) throw deny('A role is required.', 400)
          if (data?.isEmergency && !(context as any)?.trustedProvisioning) throw deny('This account type cannot be created here.')
          return data
        }
        // B08: an email can only change through the approved-and-verified workflow (staffApprovals.completeEmailChange sets this flag in code).
        if (data?.email !== undefined && String(data.email).toLowerCase() !== String(originalDoc?.email ?? '').toLowerCase() && !(service && (context as any)?.approvedEmailChange === true)) throw deny('Changing a staff email address needs approval from another Super Administrator. Use My Approvals.')
        if (!service) {
          const next: Record<string, unknown> = { ...data }
          // Put the stored value back (never delete: required fields must stay present for validation).
          for (const f of SERVICE_ONLY) { if (originalDoc && f in originalDoc) next[f] = originalDoc[f]; else delete next[f] }
          // Only the person themselves edits name/phone/photo through the form; everything else goes through staff actions.
          if (req.user && String(req.user.id) !== String(originalDoc?.id)) for (const f of SELF_EDITABLE) { if (originalDoc && f in originalDoc) next[f] = originalDoc[f]; else delete next[f] }
          return next
        }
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
  fields: hideOnSetup([
    { name: 'name', type: 'text' },
    { name: 'phone', type: 'text' },
    { name: 'photo', type: 'relationship', relationTo: 'media' },
    {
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
      access: { update: never },
      admin: { position: 'sidebar', description: 'Changed only through the staff role action (needs a reason).' },
    },
    { name: 'designation', type: 'text', access: { update: ({ req }) => isAdminUser(req.user) }, admin: { position: 'sidebar', description: 'Optional job title. Editable by admins.' } },
    {
      name: 'status', type: 'select', defaultValue: 'active', required: true,
      options: [{ label: 'Active', value: 'active' }, { label: 'Inactive', value: 'inactive' }],
      access: { update: never },
      admin: { position: 'sidebar', description: 'Inactive accounts cannot use the CMS. History is kept; accounts are never deleted.' },
    },
    {
      name: 'onboardingState', type: 'select', defaultValue: 'complete',
      options: [{ label: 'Complete', value: 'complete' }, { label: 'Waiting for the person to set up', value: 'pending' }],
      access: { update: never }, admin: { position: 'sidebar', readOnly: true },
    },
    { name: 'mustChangePassword', type: 'checkbox', defaultValue: false, access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'tempPasswordExpiresAt', type: 'date', access: { read: never, update: never }, admin: { hidden: true } },
    { name: 'tempPasswordFingerprint', type: 'text', access: { read: never, update: never }, admin: { hidden: true } },
    { name: 'staffAccessActions', type: 'ui', admin: { position: 'sidebar', components: { Field: '/components/admin/StaffAccessActions#StaffAccessActions' } } },
    { name: 'resendInvite', type: 'ui', admin: { components: { Field: '/components/admin/ResendInviteButton#ResendInviteButton' } } },
    { name: 'isEmergency', label: 'Protected emergency account', type: 'checkbox', defaultValue: false, access: { create: never, update: never }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'permissionVersion', type: 'number', defaultValue: 0, access: { create: never, update: never }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'lastLoginAt', type: 'date', access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
    {
      name: 'roleHistory', type: 'array', access: { update: never }, admin: { readOnly: true, description: 'Every role this person has held, who set it and why.' },
      fields: [{ name: 'role', type: 'text' }, { name: 'at', type: 'date' }, { name: 'by', type: 'text' }, { name: 'reason', type: 'text' }],
    },
  ]),
  
  // fields: [
  //   { name: 'name', type: 'text' },
  //   { name: 'phone', type: 'text' },
  //   { name: 'photo', type: 'relationship', relationTo: 'media' },
  //   {
  //     name: 'role', type: 'select', required: true,
  //     options: [
  //       { label: 'Super Administrator', value: 'superAdmin' },
  //       { label: 'Store Manager', value: 'storeManager' },
  //       { label: 'Finance Manager', value: 'financeManager' },
  //       { label: 'Order Manager', value: 'orderManager' },
  //       { label: 'Content Manager', value: 'contentManager' },
  //       { label: 'Admin (older value, counts as Super Administrator)', value: 'admin' },
  //       { label: 'Finance (older value, counts as Finance Manager)', value: 'finance' },
  //     ],
  //     access: { update: never },
  //     admin: { position: 'sidebar', description: 'Changed only through the staff role action (needs a reason).' },
  //   },
  //   { name: 'designation', type: 'text', access: { update: never }, admin: { position: 'sidebar', description: 'Optional job title.' } },
  //   {
  //     name: 'status', type: 'select', defaultValue: 'active', required: true,
  //     options: [{ label: 'Active', value: 'active' }, { label: 'Inactive', value: 'inactive' }],
  //     access: { update: never },
  //     admin: { position: 'sidebar', description: 'Inactive accounts cannot use the CMS. History is kept; accounts are never deleted.' },
  //   },
  //   {
  //     name: 'onboardingState', type: 'select', defaultValue: 'complete',
  //     options: [{ label: 'Complete', value: 'complete' }, { label: 'Waiting for the person to set up', value: 'pending' }],
  //     access: { update: never }, admin: { position: 'sidebar', readOnly: true },
  //   },
  //   { name: 'mustChangePassword', type: 'checkbox', defaultValue: false, access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
  //   { name: 'tempPasswordExpiresAt', type: 'date', access: { read: never, update: never }, admin: { hidden: true } },
  //   { name: 'tempPasswordFingerprint', type: 'text', access: { read: never, update: never }, admin: { hidden: true } },
  //   { name: 'isEmergency', label: 'Protected emergency account', type: 'checkbox', defaultValue: false, access: { create: never, update: never }, admin: { position: 'sidebar', readOnly: true } },
  //   { name: 'permissionVersion', type: 'number', defaultValue: 0, access: { create: never, update: never }, admin: { position: 'sidebar', readOnly: true } },
  //   { name: 'createdBy', type: 'relationship', relationTo: 'users', access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
  //   { name: 'lastLoginAt', type: 'date', access: { update: never }, admin: { position: 'sidebar', readOnly: true } },
  //   {
  //     name: 'roleHistory', type: 'array', access: { update: never }, admin: { readOnly: true, description: 'Every role this person has held, who set it and why.' },
  //     fields: [{ name: 'role', type: 'text' }, { name: 'at', type: 'date' }, { name: 'by', type: 'text' }, { name: 'reason', type: 'text' }],
  //   },
  // ],
}
