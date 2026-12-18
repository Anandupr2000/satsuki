/**
 * B05 role permission configuration. The only writer of drafts and published versions.
 *
 * - Published versions are append-only; the highest version of a role IS its live configuration.
 * - Two writers trying to take the same next number collide on a unique key, so this holds across instances
 *   and does not rely on a process lock.
 * - Committing a new version invalidates older sessions of that role (checked in sessions.ts on every request).
 */
import type { Payload } from 'payload'
import { atomic } from '../inventory'
import { recordAudit, requireReason } from './audit'
import { redactString } from './audit-foundation/redact'
import { assertCan, validateGrants } from './engine'
import { resolveRole } from './identity'
import { CONFIGURABLE_ROLES, DEFAULT_GRANTS, PERMISSION_BY_ID, isLocked, isSensitive, enforcementOf } from './registry'
import { currentRoleConfig, VERSIONS } from './roleConfigRead'
import { runAsRoleConfigWriter } from './roleConfigScope'
import { revokeStaffSessions } from './sessions'

export const DRAFTS = 'role-config-drafts' as any
export const MAX_REASON_LENGTH = 500
type ConfigurableRole = (typeof CONFIGURABLE_ROLES)[number]
export type Operation = 'publish' | 'restore' | 'reset'

const err = (message: string, code: string, status = 400) => Object.assign(new Error(message), { status, code })
const CONFLICT = () => err('Someone else changed this role first. Reload and review again.', 'CONFLICT', 409)

function asRole(raw: unknown): ConfigurableRole {
  if (!(CONFIGURABLE_ROLES as readonly string[]).includes(raw as string)) throw err('Choose a configurable role.', 'BAD_ROLE')
  return raw as ConfigurableRole
}
const asList = (raw: unknown): string[] => {
  if (!Array.isArray(raw) || raw.length > 200 || raw.some((x) => typeof x !== 'string')) throw err('Invalid permission list.', 'BAD_GRANTS')
  return raw as string[]
}
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Registry rules (ceiling, unknown, reserved, duplicate, dependency) plus the editor's locks. */
export function checkGrants(role: ConfigurableRole, grants: readonly string[]) {
  const problems = validateGrants({ [role]: grants })
  const have = new Set(grants)
  for (const id of DEFAULT_GRANTS[role]) {
    // A locked permission may only be absent when something it depends on has been removed.
    if (!have.has(id) && isLocked(id) && (PERMISSION_BY_ID.get(id)!.requires ?? []).every((r) => have.has(r))) problems.push({ role, id, problem: 'locked: cannot be removed' })
  }
  return problems
}
function mustBeValid(role: ConfigurableRole, grants: readonly string[]) {
  const problems = checkGrants(role, grants)
  if (problems.length) throw Object.assign(err('That set of permissions is not allowed.', 'INVALID_GRANTS'), { problems })
}

async function latestDraft(payload: Payload, role: string, baseVersion: number, req?: any): Promise<any | null> {
  return (await payload.find({ collection: DRAFTS, req, depth: 0, limit: 1, sort: '-revision', overrideAccess: true, where: { and: [{ role: { equals: role } }, { baseVersion: { equals: baseVersion } }] } })).docs[0] ?? null
}

export async function roleState(payload: Payload, actor: any, rawRole: unknown) {
  assertCan(actor, 'roles.read')
  const role = asRole(rawRole)
  const live = await currentRoleConfig(payload, role)
  const draft = await latestDraft(payload, role, live.version)
  const history = (await payload.find({ collection: VERSIONS, depth: 0, limit: 100, sort: '-version', overrideAccess: true, where: { role: { equals: role } } })).docs as any[]
  return {
    role, live,
    revision: draft ? Number(draft.revision) : 0,
    draft: draft && !draft.discarded ? (draft.grants as string[]) : null,
    history: history.map((h) => ({ version: h.version, operation: h.operation, reason: h.reason, actorName: h.actorName, at: h.at, restoredFromVersion: h.restoredFromVersion, grants: h.grants as string[], previousGrants: h.previousGrants as string[] })),
  }
}

async function writeDraft(payload: Payload, actor: any, role: ConfigurableRole, input: { baseVersion: unknown; revision: unknown }, data: { grants: string[]; discarded: boolean }) {
  return atomic(payload, async (req) => {
    const live = await currentRoleConfig(payload, role, req)
    const latest = await latestDraft(payload, role, live.version, req)
    const revision = latest ? Number(latest.revision) : 0
    if (Number(input.baseVersion) !== live.version || Number(input.revision) !== revision) throw CONFLICT()
    await runAsRoleConfigWriter(() => payload.create({ collection: DRAFTS, req, depth: 0, overrideAccess: true, data: {
      key: `${role}:${live.version}:${revision + 1}`, role, baseVersion: live.version, revision: revision + 1, ...data, actorId: String(actor.id), at: new Date().toISOString(),
    } as any }))
    return { revision: revision + 1 }
  })
}

export async function saveDraft(payload: Payload, actor: any, input: { role: unknown; grants: unknown; baseVersion: unknown; revision: unknown }) {
  assertCan(actor, 'roles.configure')
  const role = asRole(input.role)
  const grants = asList(input.grants)
  mustBeValid(role, grants)
  return writeDraft(payload, actor, role, input, { grants, discarded: false })
}

export async function discardDraft(payload: Payload, actor: any, input: { role: unknown; baseVersion: unknown; revision: unknown }) {
  assertCan(actor, 'roles.configure')
  return writeDraft(payload, actor, asRole(input.role), input, { grants: [], discarded: true })
}

async function staffOfRole(payload: Payload, role: string): Promise<{ id: string | number; name: string; email: string }[]> {
  const { docs } = await payload.find({ collection: 'users', depth: 0, pagination: false, overrideAccess: true })
  return (docs as any[]).filter((u) => u.status !== 'inactive' && resolveRole(u.role) === role).map((u) => ({ id: u.id, name: u.name || '', email: u.email }))
}

async function sourceGrants(payload: Payload, role: ConfigurableRole, live: { version: number }, op: Operation, input: { revision?: unknown; version?: unknown }, req?: any): Promise<{ grants: string[]; restoredFromVersion?: number }> {
  if (op === 'reset') return { grants: [...DEFAULT_GRANTS[role]] }
  if (op === 'restore') {
    const row: any = (await payload.find({ collection: VERSIONS, req, depth: 0, limit: 1, overrideAccess: true, where: { key: { equals: `${role}:${Number(input.version)}` } } })).docs[0]
    if (!row) throw err('That version was not found.', 'NOT_FOUND', 404)
    return { grants: row.grants as string[], restoredFromVersion: Number(row.version) }
  }
  const draft = await latestDraft(payload, role, live.version, req)
  if (!draft || draft.discarded || Number(draft.revision) !== Number(input.revision)) throw CONFLICT()
  return { grants: draft.grants as string[] }
}

/** What would change. Informational only: publishing checks everything again. */
export async function reviewChange(payload: Payload, actor: any, input: { role: unknown; operation: Operation; revision?: unknown; version?: unknown }) {
  assertCan(actor, 'roles.read')
  const role = asRole(input.role)
  if (!['publish', 'restore', 'reset'].includes(input.operation)) throw err('Unknown operation.', 'BAD_OPERATION')
  const live = await currentRoleConfig(payload, role)
  const { grants } = await sourceGrants(payload, role, live, input.operation, input)
  const describe = (id: string) => ({ id, label: PERMISSION_BY_ID.get(id)?.label ?? id, sensitive: isSensitive(id), enforcement: enforcementOf(id) })
  const added = grants.filter((id) => !live.grants.includes(id)).map(describe)
  const removed = live.grants.filter((id) => !grants.includes(id)).map(describe)
  return {
    baseVersion: live.version, added, removed,
    unchanged: grants.filter((id) => live.grants.includes(id)).map(describe),
    problems: checkGrants(role, grants),
    affectedStaff: added.length || removed.length ? await staffOfRole(payload, role) : [],
  }
}

export type ChangeInput = { role: unknown; baseVersion: unknown; revision?: unknown; version?: unknown; reason: unknown }

async function commit(payload: Payload, actor: any, operation: Operation, input: ChangeInput) {
  assertCan(actor, 'roles.publish')
  const role = asRole(input.role)
  const action = `role-config.${operation}`
  if (typeof input.reason === 'string' && input.reason.trim().length > MAX_REASON_LENGTH) throw err(`Keep the reason under ${MAX_REASON_LENGTH} characters.`, 'REASON_TOO_LONG')
  const reason = redactString(requireReason(action, input.reason)!, MAX_REASON_LENGTH).value
  let target = 0
  let version: number
  try {
    version = await atomic(payload, async (req) => {
      const fresh: any = await payload.findByID({ collection: 'users', id: actor.id, req, depth: 0, overrideAccess: true })
      assertCan({ ...fresh, collection: 'users' }, 'roles.publish')
      const live = await currentRoleConfig(payload, role, req)
      if (Number(input.baseVersion) !== live.version) throw CONFLICT()
      const { grants, restoredFromVersion } = await sourceGrants(payload, role, live, operation, input, req)
      mustBeValid(role, grants)
      if (sameSet(grants, live.grants)) throw err('Nothing would change.', 'NO_CHANGE', 409)
      target = live.version + 1
      const added = grants.filter((id) => !live.grants.includes(id))
      const removed = live.grants.filter((id) => !grants.includes(id))
      const event = await recordAudit(actor, { category: 'role-config', action, reason, resource: { type: 'role-config', id: role }, after: { role, version: target, grantCount: grants.length, addedPermissions: added, removedPermissions: removed } }, { req })
      await runAsRoleConfigWriter(() => payload.create({ collection: VERSIONS, req, depth: 0, overrideAccess: true, data: {
        key: `${role}:${target}`, role, version: target, previousGrants: live.grants, grants, operation, restoredFromVersion, reason,
        actorId: String(actor.id), actorName: fresh.name || fresh.email, at: event.at, auditEventId: event.id,
      } as any }))
      return target
    })
  } catch (e) {
    // The unique key is the cross-instance guard: if the number is taken now, someone else published first.
    if (target && (await currentRoleConfig(payload, role)).version >= target) throw CONFLICT()
    throw e
  }
  // Housekeeping only: old sessions are already refused because their version no longer matches.
  let cleaned = 0, cleanupFailed = 0
  try {
    for (const u of await staffOfRole(payload, role)) {
      try { await revokeStaffSessions(payload, u.id); cleaned++ } catch { cleanupFailed++ }
    }
  } catch { cleanupFailed++ }
  if (cleanupFailed) console.error(`[rbac] ${action} ${role} v${version}: session record cleanup failed for ${cleanupFailed}`)
  return { version, cleaned, cleanupFailed }
}

export const publishDraft = (p: Payload, actor: any, input: ChangeInput) => commit(p, actor, 'publish', input)
export const restoreVersion = (p: Payload, actor: any, input: ChangeInput) => commit(p, actor, 'restore', input)
export const resetToDefault = (p: Payload, actor: any, input: ChangeInput) => commit(p, actor, 'reset', input)
