// True if `text` appears in any table: SQLite file (default) or the disposable Postgres (TEST_DATABASE_URI).
import { DatabaseSync } from 'node:sqlite'

const big = (_k: string, v: unknown) => (typeof v === 'bigint' ? String(v) : v)

export const makeDbContains = (p: any) => async (text: string): Promise<boolean> => {
  const pool = p.db?.pool
  if (pool) {
    const tables = (await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()`)).rows
    for (const t of tables) if (JSON.stringify((await pool.query(`SELECT * FROM "${t.table_name}"`)).rows, big).includes(text)) return true
    return false
  }
  const db = new DatabaseSync(process.env.DATABASE_URI!.replace(/^file:/, ''), { readOnly: true })
  try {
    for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[]) {
      if (JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all(), big).includes(text)) return true
    }
    return false
  } finally { db.close() }
}
