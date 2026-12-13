/**
 * B04A / AUD-04 — pure CSV/JSON serialisation of ALREADY AUTHORISED, ALREADY SANITISED audit records.
 * No endpoint, no permission check, no files, no storage: it returns a string. Authorisation, scope, reason/confirmation,
 * filters and auditing of the export itself belong to B04B.
 *
 * Defence in depth: each record's free text and before/after are re-run through the redactor (idempotent on clean data);
 * a record that is not a valid event shape makes the whole export FAIL rather than being skipped silently.
 */
import type { AuditEvent } from '../audit'
import { redactDeep, redactString } from './redact'

export class AuditExportError extends Error {
  readonly code: 'TOO_MANY_RECORDS' | 'INVALID_RECORD' | 'INVALID_INPUT'
  readonly index?: number
  constructor(code: AuditExportError['code'], message: string, index?: number) {
    super(message)
    this.name = 'AuditExportError'
    this.code = code
    this.index = index
  }
}

export const DEFAULT_MAX_EXPORT_RECORDS = 10_000
export type ExportOptions = { maxRecords?: number; includeNetwork?: boolean }

const BASE_COLUMNS = ['id', 'at', 'correlationId', 'category', 'action', 'outcome', 'actorKind', 'actorId', 'actorRole', 'actorName', 'permissionVersion', 'resourceType', 'resourceId', 'reason', 'before', 'after'] as const
const NETWORK_COLUMNS = ['ip', 'userAgent'] as const

type Flat = Record<string, string | number | null>

function flatten(rec: unknown, index: number, includeNetwork: boolean): Flat {
  const bad = () => new AuditExportError('INVALID_RECORD', `Record ${index} is not a valid audit event.`, index)
  const e = rec as Partial<AuditEvent> | null
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw bad()
  if (typeof e.id !== 'string' || typeof e.at !== 'string' || Number.isNaN(Date.parse(e.at))) throw bad()
  if (typeof e.correlationId !== 'string' || typeof e.category !== 'string' || typeof e.action !== 'string' || typeof e.outcome !== 'string') throw bad()
  if (!e.actor || typeof e.actor !== 'object' || typeof e.actor.kind !== 'string') throw bad()
  const str = (v: unknown, max = 500): string | null => (typeof v === 'string' ? redactString(v, max).value : v == null ? null : typeof v === 'number' && Number.isFinite(v) ? String(v) : null)
  const json = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(redactDeep(v, { redactPiiKeys: false }).value))
  const flat: Flat = {
    id: str(e.id, 100), at: e.at, correlationId: str(e.correlationId, 100), category: str(e.category, 60), action: str(e.action, 100), outcome: str(e.outcome, 20),
    actorKind: str(e.actor.kind, 20), actorId: str(e.actor.id as any, 100), actorRole: str(e.actor.role, 40), actorName: str(e.actor.name, 120),
    permissionVersion: typeof e.actor.permissionVersion === 'number' && Number.isFinite(e.actor.permissionVersion) ? e.actor.permissionVersion : null,
    resourceType: str(e.resource?.type, 60), resourceId: str(e.resource?.id as any, 120), reason: str(e.reason), before: json(e.before), after: json(e.after),
  }
  if (includeNetwork) { flat.ip = str(e.network?.ip, 64); flat.userAgent = str(e.network?.userAgent, 200) }
  return flat
}

function prepare(records: unknown, options: ExportOptions): { rows: Flat[]; columns: readonly string[] } {
  if (!Array.isArray(records)) throw new AuditExportError('INVALID_INPUT', 'Records must be an array.')
  const max = options.maxRecords ?? DEFAULT_MAX_EXPORT_RECORDS
  if (records.length > max) throw new AuditExportError('TOO_MANY_RECORDS', 'Too many records for one export; narrow the filters.')
  const includeNetwork = options.includeNetwork === true
  return { rows: records.map((r, i) => flatten(r, i, includeNetwork)), columns: includeNetwork ? [...BASE_COLUMNS, ...NETWORK_COLUMNS] : BASE_COLUMNS }
}

// ---------- CSV ----------
/** Characters that may sit in front of a formula and be ignored by spreadsheet apps: whitespace, zero-width, bidi, BOM. */
const LEADING_IGNORABLE = /^[\s\u0000-\u001F\u007F\u00A0\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]*/
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g

/** Neutralises formula injection: if the first meaningful character is = + - @ (or the cell starts with TAB/CR), prefix an apostrophe. */
export function neutralizeFormula(s: string): string {
  const lead = s.match(LEADING_IGNORABLE)?.[0] ?? ''
  const first = s.charAt(lead.length)
  if (/^[=+\-@]/.test(first) || s.startsWith('\t') || s.startsWith('\r')) return "'" + s
  return s
}

/** Every cell is quoted (so commas, quotes and newlines are always safe), control characters stripped, formulas neutralised. */
export function csvField(value: string | number | null): string {
  const s = value === null ? '' : typeof value === 'number' ? String(value) : neutralizeFormula(value.replace(CTRL, ''))
  return '"' + s.replace(/"/g, '""') + '"'
}

export function serializeAuditCsv(records: readonly AuditEvent[], options: ExportOptions = {}): string {
  const { rows, columns } = prepare(records, options)
  const lines = [columns.map(csvField).join(',')]
  for (const r of rows) lines.push(columns.map((c) => csvField(r[c] ?? null)).join(','))
  return lines.join('\r\n') + '\r\n'
}

// ---------- JSON ----------
export function serializeAuditJson(records: readonly AuditEvent[], options: ExportOptions & { pretty?: boolean } = {}): string {
  const { rows, columns } = prepare(records, options)
  const out = rows.map((r) => {
    const o: Record<string, unknown> = {}
    for (const c of columns) o[c] = c === 'before' || c === 'after' ? (r[c] == null ? null : JSON.parse(r[c] as string)) : r[c] ?? null
    return o
  })
  return JSON.stringify({ format: 'satsuki-audit-export', version: 1, count: out.length, records: out }, null, options.pretty ? 2 : undefined)
}
