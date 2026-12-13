/**
 * B04A / AUD-01 — append-only writer abstraction over the B02 `AuditSink`. NOT persistence: no sink is installed here, no
 * Payload collection exists, nothing is stored. B04B supplies a real sink; this module only guarantees the writer's API has
 * no update/delete, builds only validated/sanitised events, and FAILS CLOSED (throws) when audit cannot be recorded.
 *
 * Limitation: `assertAppendOnlySink` is a structural, name-based guard on the sink object. It does NOT prove database-level
 * immutability or transactional atomicity — that is B04B's job and must be proven there with fault injection.
 */
import type { AuditEvent, AuditSink } from '../audit'
import { DEFAULT_CATALOG, type AuditCatalog } from './catalog'
import { auditInvalid, auditUnavailable, auditWriteFailed, AuditError } from './errors'
import { buildAuditEvent, type FoundationAuditInput } from './event'

const MUTATOR_NAME = /^(update|upsert|delete|remove|destroy|clear|truncate|set|put|patch|replace|overwrite|edit|modify|purge|erase)/i

export function assertAppendOnlySink(sink: unknown): asserts sink is AuditSink {
  if (!sink || typeof (sink as any).append !== 'function') throw new AuditError('AUDIT_UNAVAILABLE', 503, 'Audit sink is missing an append function.')
  const names = new Set<string>()
  for (let o: any = sink; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const n of Object.getOwnPropertyNames(o)) names.add(n)
  for (const n of names) {
    if (MUTATOR_NAME.test(n)) throw new AuditError('AUDIT_SINK_NOT_APPEND_ONLY', 500, 'Audit sink exposes a modifying operation and was refused.')
  }
}

export type AuditWriteContext = {
  /** Authenticated request user, or null for system work. */
  actor: unknown
  /** Passed straight to the sink so the audit row joins the caller's transaction (B04B). Opaque here. */
  req?: unknown
  correlationId?: string
  network?: { ip?: unknown; userAgent?: unknown }
}
export interface AuditWriter {
  /** The ONLY operation. Resolves after the sink stored the event; throws (fail closed) otherwise. */
  readonly record: (ctx: AuditWriteContext, input: FoundationAuditInput) => Promise<AuditEvent>
}

export function createAuditWriter(opts: { sink: AuditSink | null | undefined; catalog?: AuditCatalog; clock?: () => Date; newId?: () => string }): AuditWriter {
  const { sink, catalog = DEFAULT_CATALOG, clock = () => new Date(), newId } = opts
  if (sink == null) {
    return Object.freeze({ record: async () => { throw auditUnavailable() } })
  }
  assertAppendOnlySink(sink)
  return Object.freeze({
    record: async (ctx: AuditWriteContext, input: FoundationAuditInput): Promise<AuditEvent> => {
      const built = buildAuditEvent({ actor: ctx?.actor, now: clock(), correlationId: ctx?.correlationId, network: ctx?.network, newId }, input, catalog)
      if (!built.ok) throw auditInvalid(built.issues)
      try {
        await sink.append(built.event, { req: ctx?.req })
      } catch {
        throw auditWriteFailed() // the sink's error is not forwarded: it could contain raw values
      }
      return built.event
    },
  })
}
