// Fixes "index ... already exists" at start-up. Drops ONLY ordinary indexes on the tables below; Payload recreates them
// itself on the next start. No table or row data is touched. Run with the dev server STOPPED (back up the .db file first):
//   node scripts/one-off/drop-conflicting-indexes.mjs
import { createClient } from '@libsql/client'

const db = createClient({ url: process.env.DATABASE_URI || 'file:./satsuki.db' })
for (const table of ['orders', 'payment_settings', 'payment_settings_method_order']) {
  const rows = (await db.execute(`SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='${table}' AND name NOT LIKE 'sqlite_autoindex%'`)).rows
  for (const r of rows) {
    await db.execute(`DROP INDEX IF EXISTS "${r.name}"`)
    console.log('dropped', r.name)
  }
}
console.log('Done. Start the dev server: Payload will recreate the indexes.')