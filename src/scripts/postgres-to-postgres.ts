/**
 * PostgreSQL -> PostgreSQL data copy (e.g. a local Postgres into Neon, or one Neon branch into another).
 * The source is only READ (one read-only, consistent snapshot). The target is changed in ONE transaction: all or nothing.
 *
 *   node --import tsx src/scripts/postgres-to-postgres.ts <source-url> <target-url> [--report out.json] [--sync]
 *
 * Default: the target must already have the schema (run `payload migrate` on it) and hold NO business data; schema
 * differences are only reported.
 *
 * --sync  keeps the target schema in step with the source and copies into a target that already has data:
 *           1. runs `payload migrate` on the target first (applies pending src/migrations-pg migrations);
 *           2. adds any column the source has and the target lacks (nullable, same type, never drops or alters);
 *           3. upserts rows by id (inserts new rows, overwrites rows with the same id, never deletes target-only rows).
 *         Tables guarded by a trigger (audit_log is append-only) are updated too: the trigger is disabled for that table
 *         inside the transaction and re-enabled before COMMIT. This needs the table owner, so use the DIRECT OWNER url.
 *         Source-only TABLES are only reported (write a src/migrations-pg migration for them).
 *
 * Use direct (non-pooled) URLs for both. It never prints connection strings or row contents, only per-table row counts.
 * Always rehearse on a Neon branch of the target first (see deploy.md).
 */
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import pg from 'pg'

const [srcUrl, dstUrl] = process.argv.slice(2).filter((a) => !a.startsWith('--') && a !== process.argv[process.argv.indexOf('--report') + 1])
const reportAt = process.argv.includes('--report') ? process.argv[process.argv.indexOf('--report') + 1] : null
const sync = process.argv.includes('--sync')
if (!srcUrl || !dstUrl) {
  console.error('usage: postgres-to-postgres.ts <source-url> <target-url> [--report file] [--sync]')
  process.exit(2)
}
if (srcUrl === dstUrl) {
  console.error('Refusing: source and target are the same database.')
  process.exit(2)
}
const SKIP = new Set(['payload_migrations', 'payload_locked_documents', 'payload_locked_documents_rels']) // target keeps its own records

if (sync) {
  console.log('--sync: applying pending Postgres migrations to the target…')
  execFileSync('npx', ['payload', 'migrate'], { stdio: 'inherit', env: { ...process.env, DATABASE_URI: dstUrl } })
}

const srcPool = new pg.Pool({ connectionString: srcUrl, max: 1 })
const dstPool = new pg.Pool({ connectionString: dstUrl, max: 2 })

type Col = { name: string; type: string; identityAlways: boolean }
const tablesOf = async (c: { query: any }): Promise<string[]> =>
  (await c.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type='BASE TABLE'`)).rows.map((r: any) => r.table_name as string)
// format_type gives the exact type (e.g. numeric(10,2), timestamp(3) with time zone); generated columns are never copied.
const colsOf = async (c: { query: any }, t: string): Promise<Col[]> =>
  (await c.query(
    `SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type, a.attidentity = 'a' AS "identityAlways"
       FROM pg_attribute a WHERE a.attrelid = to_regclass(quote_ident(current_schema()) || '.' || quote_ident($1))
        AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '' ORDER BY a.attnum`, [t])).rows

const srcTables = await tablesOf(srcPool)
const dstTables = await tablesOf(dstPool)

// 1. without --sync the target must be empty of business data
if (!sync) {
  const dirty: string[] = []
  for (const t of dstTables) if (!SKIP.has(t) && Number((await dstPool.query(`SELECT count(*) c FROM "${t}"`)).rows[0].c) > 0) dirty.push(t)
  if (dirty.length) {
    console.error('Refusing: target is not empty:', dirty.join(', '), '\n(use --sync to merge into a target that already has data)')
    process.exit(3)
  }
}

// 2. insert order: parents before children (foreign keys, taken from the target)
const fk = (await dstPool.query(`SELECT tc.table_name child, ccu.table_name parent FROM information_schema.table_constraints tc
  JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
  WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = current_schema()`)).rows as { child: string; parent: string }[]
const todo = srcTables.filter((t) => dstTables.includes(t) && !SKIP.has(t))
const done = new Set<string>()
const order: string[] = []
while (order.length < todo.length) {
  const next = todo.filter((t) => !done.has(t) && fk.filter((f) => f.child === t && f.parent !== t && todo.includes(f.parent)).every((f) => done.has(f.parent)))
  if (!next.length) {
    console.error('Foreign-key cycle among:', todo.filter((t) => !done.has(t)).join(', '))
    process.exit(4)
  }
  for (const t of next) {
    done.add(t)
    order.push(t)
  }
}

// Tables with a user trigger (e.g. the append-only audit_log) reject updates; --sync switches the trigger off per table inside the transaction.
const guarded = new Set<string>((await dstPool.query(`SELECT DISTINCT c.relname FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT tg.tgisinternal AND n.nspname = current_schema()`)).rows.map((r: any) => r.relname as string))

// the driver already parses jsonb into objects; they must go back as JSON text
const toValue = (v: unknown, type: string) => (v !== null && v !== undefined && /^jsonb?$/.test(type) && typeof v !== 'string' ? JSON.stringify(v) : v)

const report: any = {
  tables: {} as Record<string, any>,
  sourceOnlyTables: srcTables.filter((t) => !dstTables.includes(t) && !SKIP.has(t)),
  targetOnlyTables: dstTables.filter((t) => !srcTables.includes(t) && !SKIP.has(t)),
}
const reader = await srcPool.connect()
const writer = await dstPool.connect()
try {
  await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY') // one consistent snapshot of the source
  await writer.query('BEGIN')
  for (const t of order) {
    const sCols = await colsOf(reader, t)
    const added: string[] = []
    if (sync) {
      const have = (await colsOf(writer, t)).map((c) => c.name)
      for (const c of sCols.filter((c) => !have.includes(c.name))) {
        await writer.query(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "${c.name}" ${c.type}`)
        added.push(c.name)
      }
    }
    const dCols = await colsOf(writer, t)
    const common = dCols.filter((c) => sCols.some((s) => s.name === c.name))
    const entry: any = {
      addedColumns: added,
      sourceOnlyColumns: sCols.filter((c) => !dCols.some((x) => x.name === c.name)).map((c) => c.name),
      targetOnlyColumns: dCols.filter((c) => !sCols.some((x) => x.name === c.name)).map((c) => c.name),
    }
    const list = common.map((c) => `"${c.name}"`).join(', ')
    const rows = (await reader.query(`SELECT ${list} FROM "${t}"${common.some((c) => c.name === 'id') ? ' ORDER BY "id"' : ''}`)).rows as Record<string, unknown>[]
    entry.source = rows.length
    const unguard = sync && guarded.has(t)
    if (unguard) await writer.query(`ALTER TABLE "${t}" DISABLE TRIGGER USER`)
    const hasId = common.some((c) => c.name === 'id')
    const others = common.filter((c) => c.name !== 'id')
    const upsert = sync && hasId ? ` ON CONFLICT ("id") DO UPDATE SET ${others.map((c) => `"${c.name}" = EXCLUDED."${c.name}"`).join(', ') || '"id" = EXCLUDED."id"'}` : ''
    const perBatch = Math.max(1, Math.floor(30000 / Math.max(1, common.length)))
    for (let i = 0; i < rows.length; i += perBatch) {
      const params: unknown[] = []
      const values = rows
        .slice(i, i + perBatch)
        .map((r) => `(${common.map((c) => { params.push(toValue(r[c.name], c.type)); return `$${params.length}` }).join(', ')})`)
        .join(', ')
      await writer.query(`INSERT INTO "${t}" (${list}) OVERRIDING SYSTEM VALUE VALUES ${values}${upsert}`, params as any)
    }
    if (unguard) await writer.query(`ALTER TABLE "${t}" ENABLE TRIGGER USER`)
    // keep serial sequences ahead of the copied ids
    const seq = (await writer.query(`SELECT pg_get_serial_sequence($1, 'id') s`, [`"${t}"`])).rows[0]?.s
    if (seq && rows.length) await writer.query(`SELECT setval($1, (SELECT COALESCE(MAX(id), 1) FROM "${t}"))`, [seq])
    entry.target = Number((await writer.query(`SELECT count(*) c FROM "${t}"`)).rows[0].c)
    report.tables[t] = entry
  }
  const bad = Object.entries(report.tables).filter(([, e]: any) => (sync ? e.target < e.source : e.source !== e.target))
  if (bad.length) throw new Error('row count mismatch: ' + bad.map(([t]) => t).join(', '))
  await writer.query('COMMIT')
  report.committed = true
} catch (e: any) {
  await writer.query('ROLLBACK').catch(() => {})
  report.committed = false
  report.error = e.message
} finally {
  await reader.query('ROLLBACK').catch(() => {})
  reader.release()
  writer.release()
  await srcPool.end()
  await dstPool.end()
}

const lines = Object.entries(report.tables)
  .filter(([, e]: any) => e.source || e.sourceOnlyColumns.length || e.targetOnlyColumns.length || e.addedColumns.length)
  .map(([t, e]: any) => `${t}: ${e.source} -> ${e.target}${e.addedColumns.length ? '  ADDED cols: ' + e.addedColumns.join(',') : ''}${e.sourceOnlyColumns.length ? '  NOT COPIED cols: ' + e.sourceOnlyColumns.join(',') : ''}`)
console.log(lines.join('\n'))
console.log(report.committed ? 'COMMITTED' : 'ROLLED BACK: ' + report.error)
if (report.sourceOnlyTables.length) console.log('Source-only tables NOT copied:', report.sourceOnlyTables.join(', '))
if (reportAt) writeFileSync(reportAt, JSON.stringify(report, null, 2))
process.exit(report.committed ? 0 : 1)
