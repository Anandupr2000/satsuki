/** Error shapes aligned with B02 (`status` + `code`), without raw values or causes in messages. */
export type AuditIssueCode =
  | 'UNKNOWN_ACTION' | 'CATEGORY_MISMATCH' | 'INVALID_OUTCOME' | 'UNTRUSTED_FIELD' | 'INVALID_INPUT'
  | 'ACTOR_NOT_ALLOWED' | 'RESOURCE_MISMATCH' | 'RESOURCE_ID_REQUIRED' | 'INVALID_RESOURCE_ID'
  | 'REASON_REQUIRED' | 'REASON_CONTAINS_SECRET' | 'INVALID_CORRELATION_ID' | 'INVALID_TIME' | 'INVALID_ACTOR_CONTEXT'
export type AuditIssue = { code: AuditIssueCode; path: string }

export class AuditError extends Error {
  readonly status: number
  readonly code: string
  readonly issues?: readonly AuditIssue[]
  constructor(code: string, status: number, message: string, issues?: readonly AuditIssue[]) {
    super(message)
    this.name = 'AuditError'
    this.code = code
    this.status = status
    this.issues = issues
  }
}
export const auditUnavailable = () => new AuditError('AUDIT_UNAVAILABLE', 503, 'Audit is not available, so this action was stopped.')
export const auditWriteFailed = () => new AuditError('AUDIT_WRITE_FAILED', 503, 'The audit record could not be saved, so this action was stopped.')
export const auditInvalid = (issues: readonly AuditIssue[]) =>
  issues.some((i) => i.code === 'REASON_REQUIRED')
    ? new AuditError('REASON_REQUIRED', 400, 'A reason is required for this action.', issues) // same code/message as B02 requireReason
    : new AuditError('AUDIT_INVALID_EVENT', 400, 'The audit event is not valid.', issues)
