import { recordAudit, type AuditInput } from '../audit'

export const DENIED_NO_REASON = 'Denied attempt, reason not supplied'

/**
 * Owner decision Q1: a DENIED attempt on a reason-required action is still recorded even when no valid reason was given.
 * It is logged under its own action when a reason exists, otherwise as `security.access.restricted` with a fixed text.
 * Best effort by design: recording a denial must never turn a denial into a different failure. Returns whether stored.
 */
export async function auditDenied(actor: unknown, input: Omit<AuditInput, 'outcome'>, ctx?: { req?: unknown }): Promise<boolean> {
  try { await recordAudit(actor, { ...input, outcome: 'denied' }, ctx); return true } catch (e: any) {
    if (e?.code !== 'REASON_REQUIRED') return false
  }
  try {
    await recordAudit(actor, {
      category: 'security', action: 'security.access.restricted', outcome: 'denied', resource: { type: 'restricted-record' },
      reason: DENIED_NO_REASON, after: { area: String(input.category), recordType: String(input.action) }, network: input.network,
    }, ctx)
    return true
  } catch { return false }
}
