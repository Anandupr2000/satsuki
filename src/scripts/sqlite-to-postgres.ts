/**
 * B04C data-copy rehearsal: copies a SQLite BACKUP COPY into an EMPTY PostgreSQL database that already has the baseline
 * migration. Read-only on SQLite; refuses a target that already holds business data. One Postgres transaction: all or nothing.
 *
 *   node --import tsx src/scripts/sqlite-to-postgres.ts <sqlite-copy.db> <postgres-url> [--report out.json] [--sync]
 *
 * --sync  keeps the target schema in step with the source and copies into a target that already has data:
 *           1. runs `payload migrate` on the target first (applies any pending src/migrations-pg migrations);
 *           2. adds any column the source has and the target still lacks (nullable, additive only, never drops or alters);
 *           3. upserts rows by id (inserts new rows, overwrites rows with the same id, never deletes target-only rows).
 *         Tables guarded by a trigger (audit_log is append-only) are updated too: the trigger is disabled for that table
 *         inside the transaction and re-enabled before COMMIT. Needs the table owner (use the direct owner URL).
 *         Source-only TABLES are only reported (write a src/migrations-pg migration for them). Without --sync the script
 *         behaves as before: empty target required, schema differences are only reported.
 *
 * It never prints row contents. Output: per-table row counts (source vs target), columns that exist on one side only,
 * and integrity checks. The sqlite file is opened readOnly; use a COPY of the database, never the live file.
 */
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import pg from 'pg'

const [src, url] = process.argv.slice(2)
const reportAt = process.argv.includes('--report') ? process.argv[process.argv.indexOf('--report') + 1] : null
if (!src || !url) {
  console.error('usage: sqlite-to-postgres.ts <sqlite-copy.db> <postgres-url> [--report file]')
  process.exit(2)
}
const sync = process.argv.includes('--sync')
const SKIP = new Set(['payload_migrations', 'payload_locked_documents', 'payload_locked_documents_rels']) // target keeps its own migration record

if (sync) {
  console.log('--sync: applying pending Postgres migrations to the target…')
  execFileSync('npx', ['payload', 'migrate'], { stdio: 'inherit', env: { ...process.env, DATABASE_URI: url } })
}

const lite = new DatabaseSync(src, { readOnly: true })
const pool = new pg.Pool({ connectionString: url, max: 2 })
const q = (text: string, params?: unknown[]) => pool.query(text, params as any)

const liteTables = (lite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[]).map((r) => r.name)
const pgTables = (await q(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type='BASE TABLE'`)).rows.map((r) => r.table_name as string)
const cols = async (t: string, c: { query: typeof q } = { query: q }) => (await c.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1`, [t])).rows as { column_name: string; data_type: string }[]

// 1. the target must be empty of business data
const dirty: string[] = []
if (!sync) for (const t of pgTables) if (!SKIP.has(t) && Number((await q(`SELECT count(*) c FROM "${t}"`)).rows[0].c) > 0) dirty.push(t)
if (dirty.length) {
  console.error('Refusing: target is not empty:', dirty.join(', '))
  process.exit(3)
}

// 2. insert order: parents before children (foreign keys)
const fk = (await q(`SELECT tc.table_name child, ccu.table_name parent FROM information_schema.table_constraints tc
  JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
  WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = current_schema()`)).rows as { child: string; parent: string }[]
const todo = liteTables.filter((t) => pgTables.includes(t) && !SKIP.has(t))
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

// Tables guarded by a trigger (e.g. the append-only audit_log) reject updates. --sync switches the trigger off for that one table
// inside the transaction, copies, and switches it back on before COMMIT (a failure rolls the whole thing back, trigger included).
const guarded = new Set<string>((await q(`SELECT DISTINCT c.relname FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT tg.tgisinternal AND n.nspname = current_schema()`)).rows.map((r) => r.relname as string))

// SQLite declared type -> a safe additive Postgres type (booleans arrive as integers; add a proper _pg migration to tidy up)
const pgType = (decl: string) => (/int/i.test(decl) ? 'bigint' : /real|floa|doub|numeric|decimal/i.test(decl) ? 'numeric' : 'text')

const toValue = (v: unknown, type: string): unknown => {
  if (v === null || v === undefined) return null
  if (typeof v === 'bigint') v = Number(v)
  switch (type) {
    case 'boolean':
      return v === 1 || v === '1' || v === true || v === 'true'
    case 'timestamp with time zone':
    case 'timestamp without time zone': {
      const d = typeof v === 'number' || /^\d{10,}$/.test(String(v)) ? new Date(Number(v)) : new Date(String(v))
      return Number.isNaN(d.getTime()) ? null : d.toISOString()
    }
    case 'jsonb':
    case 'json':
      return typeof v === 'string' ? v : JSON.stringify(v)
    case 'integer':
    case 'numeric':
    case 'bigint':
    case 'double precision':
    case 'real':
      return Number(v)
    default:
      return String(v)
  }
}

const report: any = {
  source: src,
  tables: {} as Record<string, any>,
  sourceOnlyTables: liteTables.filter((t) => !pgTables.includes(t) && !SKIP.has(t)),
  targetOnlyTables: pgTables.filter((t) => !liteTables.includes(t) && !SKIP.has(t)),
}
const client = await pool.connect()
try {
  await client.query('BEGIN')
  for (const t of order) {
    const liteInfo = lite.prepare(`PRAGMA table_info("${t}")`).all() as { name: string; type: string }[]
    const liteCols = liteInfo.map((c) => c.name)
    const added: string[] = []
    if (sync) {
      const have = (await cols(t, client as any)).map((c) => c.column_name)
      for (const c of liteInfo.filter((c) => !have.includes(c.name))) {
        await client.query(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "${c.name}" ${pgType(c.type)}`)
        added.push(c.name)
      }
    }
    const tcols = await cols(t, client as any)
    const common = tcols.filter((c) => liteCols.includes(c.column_name))
    const entry: any = {
      addedColumns: added,
      sourceOnlyColumns: liteCols.filter((c) => !tcols.some((x) => x.column_name === c)),
      targetOnlyColumns: tcols.filter((c) => !liteCols.includes(c.column_name)).map((c) => c.column_name),
    }
    const unguard = sync && guarded.has(t)
    if (unguard) await client.query(`ALTER TABLE "${t}" DISABLE TRIGGER USER`)
    const rows = lite.prepare(`SELECT ${common.map((c) => `"${c.column_name}"`).join(', ')} FROM "${t}"`).all() as Record<string, unknown>[]
    entry.source = rows.length
    for (let i = 0; i < rows.length; i += 200) {
      const batch = rows.slice(i, i + 200)
      const params: unknown[] = []
      const values = batch
        .map((r) => `(${common.map((c) => { params.push(toValue(r[c.column_name], c.data_type)); return `$${params.length}` }).join(', ')})`)
        .join(', ')
      const upsert = sync && common.some((c) => c.column_name === 'id')
        ? ` ON CONFLICT ("id") DO UPDATE SET ${common.filter((c) => c.column_name !== 'id').map((c) => `"${c.column_name}" = EXCLUDED."${c.column_name}"`).join(', ') || '"id" = EXCLUDED."id"'}`
        : ''
      await client.query(`INSERT INTO "${t}" (${common.map((c) => `"${c.column_name}"`).join(', ')}) VALUES ${values}${upsert}`, params as any)
    }
    if (unguard) await client.query(`ALTER TABLE "${t}" ENABLE TRIGGER USER`)
    // keep serial sequences ahead of the copied ids
    const seq = (await client.query(`SELECT pg_get_serial_sequence($1, 'id') s`, [`"${t}"`])).rows[0]?.s
    if (seq && rows.length) await client.query(`SELECT setval($1, (SELECT COALESCE(MAX(id), 1) FROM "${t}"))`, [seq])
    entry.target = Number((await client.query(`SELECT count(*) c FROM "${t}"`)).rows[0].c)
    report.tables[t] = entry
  }
  const bad = Object.entries(report.tables).filter(([, e]: any) => (sync ? e.target < e.source : e.source !== e.target))
  if (bad.length) throw new Error('row count mismatch: ' + bad.map(([t]) => t).join(', '))
  await client.query('COMMIT')
  report.committed = true
} catch (e: any) {
  await client.query('ROLLBACK')
  report.committed = false
  report.error = e.message
} finally {
  client.release()
  await pool.end()
  lite.close()
}

const lines = Object.entries(report.tables)
  .filter(([, e]: any) => e.source || e.sourceOnlyColumns.length || e.targetOnlyColumns.length || e.addedColumns?.length)
  .map(([t, e]: any) => `${t}: ${e.source} -> ${e.target}${e.addedColumns?.length ? '  ADDED cols: ' + e.addedColumns.join(',') : ''}${!sync && e.sourceOnlyColumns.length ? '  DROPPED cols: ' + e.sourceOnlyColumns.join(',') : ''}`)
console.log(lines.join('\n'))
console.log(report.committed ? 'COMMITTED' : 'ROLLED BACK: ' + report.error)
if (report.sourceOnlyTables.length) console.log('Source-only tables NOT copied:', report.sourceOnlyTables.join(', '))
if (reportAt) writeFileSync(reportAt, JSON.stringify(report, null, 2))
process.exit(report.committed ? 0 : 1)
