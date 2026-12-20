// One-off LOCAL DEV import of store content from an old SQLite file into the current one, in ONE transaction:
//   1. Catalog      media, products (+ details, variants, image links)          [skipped if the target already has them]
//   2. Direct UPI   QR image, payee name, UPI ID and UPI page wording            [payment_settings upi_* columns only]
//   3. Pages        Home page (+ featured products), Site settings (+ nav/footer links), Account/tracking wording,
//                   Email settings WORDING (sender name, limit, templates)
// Never copied: users, orders, customers, Stripe/Razorpay settings or credentials, email passwords/API keys, email send status.
// Usage: node scripts/import-from-old-db.mjs <old.db> <current.db> [mediaDir=media]     (stop the dev server first)
// Makes a backup of <current.db> first; any error rolls everything back. Safe to run again: the catalog step is skipped
// once the target has products and media, the other steps overwrite with the old content. Media FILES are not in the
// database; the script lists any that are missing from mediaDir.
import { DatabaseSync } from 'node:sqlite'
import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const [oldPath, newPath, mediaDir = 'media'] = process.argv.slice(2)
if (!oldPath || !newPath || !existsSync(oldPath) || !existsSync(newPath)) { console.error('Usage: node scripts/import-from-old-db.mjs <old.db> <current.db> [mediaDir]'); process.exit(1) }

const bare = new DatabaseSync(newPath); bare.exec('PRAGMA wal_checkpoint(TRUNCATE)'); bare.close()
const backup = `${newPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`
copyFileSync(newPath, backup); console.log('backup:', backup)

const src = new DatabaseSync(oldPath, { readOnly: true })
const dst = new DatabaseSync(newPath)
dst.exec('PRAGMA foreign_keys = ON')
const q = (c) => `"${c}"`
const has = (db, t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)
const info = (db, t) => db.prepare(`PRAGMA table_info("${t}")`).all()
const count = (t) => dst.prepare(`SELECT count(*) n FROM "${t}"`).get().n
const exists = (table, id) => id == null || !!dst.prepare(`SELECT 1 FROM "${table}" WHERE id = ?`).get(id)
const notes = []
const note = (m) => { if (!notes.includes(m)) notes.push(m) }
const drift = new Map() // table -> columns the old file has that the current database lacks (NOT copied)
const shared = (table, skip = () => false) => {
  const s = new Set(info(src, table).map((c) => c.name))
  const d = new Set(info(dst, table).map((c) => c.name))
  const lost = [...s].filter((c) => !d.has(c) && !skip(c))
  if (lost.length) drift.set(table, [...new Set([...(drift.get(table) ?? []), ...lost])])
  return info(dst, table).map((c) => c.name).filter((c) => s.has(c) && !skip(c))
}
const insert = (table, cols) => dst.prepare(`INSERT INTO "${table}" (${cols.map(q).join(',')}) VALUES (${cols.map(() => '?').join(',')})`)

// ---------- 1. catalog ----------
function importCatalog() {
  const TABLES = ['media', 'products', 'products_details', 'products_variants', 'products_rels'] // parents first
  for (const t of TABLES) if (!has(src, t) || !has(dst, t)) throw new Error(`table "${t}" is missing in one of the files`)
  const [m, p] = [count('media'), count('products')]
  if (m && p) { console.log(`catalog: target already has ${m} media / ${p} products, skipped`); return }
  if (m || p) throw new Error(`target has ${m} media and ${p} products (one is empty). Clear both or neither, then run again.`)
  for (const t of TABLES) {
    const cols = shared(t)
    const blocked = info(dst, t).filter((c) => !cols.includes(c.name) && c.notnull && c.dflt_value === null && !c.pk).map((c) => c.name)
    if (blocked.length) throw new Error(`"${t}" has required new column(s) the old file lacks: ${blocked.join(', ')}`)
    const rows = src.prepare(`SELECT ${cols.map(q).join(',')} FROM "${t}"`).all()
    const ins = insert(t, cols)
    for (const r of rows) ins.run(...cols.map((c) => r[c]))
    console.log(`catalog: ${t} ${rows.length} row(s)`)
  }
}

// ---------- 2. Direct UPI QR ----------
function importUpi() {
  const dcols = new Set(info(dst, 'payment_settings').map((c) => c.name))
  const upi = info(src, 'payment_settings').map((c) => c.name).filter((c) => c.startsWith('upi_') && dcols.has(c))
  const old = src.prepare(`SELECT ${upi.map(q).join(',')} FROM payment_settings ORDER BY id LIMIT 1`).get()
  if (!old) { note('payment_settings: old file has no UPI settings'); return }
  if (old.upi_qr_image_id != null && !exists('media', old.upi_qr_image_id)) { note('UPI QR image link cleared: that media is not in the current database'); old.upi_qr_image_id = null }
  const row = dst.prepare('SELECT id FROM payment_settings ORDER BY id LIMIT 1').get()
  if (row) dst.prepare(`UPDATE payment_settings SET ${upi.map((c) => `${q(c)}=?`).join(',')} WHERE id=?`).run(...upi.map((c) => old[c]), row.id)
  else insert('payment_settings', upi).run(...upi.map((c) => old[c]))
  console.log(`upi: ${upi.length} setting(s) ${row ? 'updated' : 'inserted'}`)
}

// ---------- 3. pages ----------
const SECRET_OR_STATUS = /^(google_user|google_app_password|google_app_password_set|resend_api_key|resend_api_key_set|last_success_at|last_error)$/
const clearMissingMedia = (v) => { if (v != null && !exists('media', v)) { note('a media link was cleared because that media is not in the current database'); return null } return v }

/** Copies the single row of a global plus its child tables; overwrites an existing row. */
function copyGlobal(table, { children = [], skip = () => false, fkFix = {} } = {}) {
  if (!has(src, table) || !has(dst, table)) { note(`${table}: table missing, skipped`); return }
  const old = src.prepare(`SELECT * FROM "${table}" ORDER BY id LIMIT 1`).get()
  if (!old) { note(`${table}: old file has no content, left as is`); return }
  const cols = shared(table, (c) => c === 'id' || skip(c))
  const vals = (r) => cols.map((c) => (fkFix[c] ? fkFix[c](r[c]) : r[c]))
  let target = dst.prepare(`SELECT id FROM "${table}" ORDER BY id LIMIT 1`).get()
  if (target) dst.prepare(`UPDATE "${table}" SET ${cols.map((c) => `${q(c)}=?`).join(',')} WHERE id=?`).run(...vals(old), target.id)
  else { insert(table, ['id', ...cols]).run(old.id, ...vals(old)); target = { id: old.id } }
  console.log(`pages: ${table} copied`)
  for (const child of children) {
    if (!has(src, child.table) || !has(dst, child.table)) continue
    const parentCol = child.parent ?? '_parent_id'
    const ccols = shared(child.table, (c) => c === parentCol || (child.autoId && c === 'id'))
    dst.prepare(`DELETE FROM "${child.table}" WHERE ${parentCol} = ?`).run(target.id)
    const ins = insert(child.table, [parentCol, ...ccols])
    let n = 0
    for (const r of src.prepare(`SELECT * FROM "${child.table}" WHERE ${parentCol} = ?`).all(old.id)) {
      if (child.requires && !Object.entries(child.requires).every(([col, t]) => exists(t, r[col]))) { note(`${child.table}: skipped a row whose linked ${Object.values(child.requires).join('/')} is missing`); continue }
      ins.run(target.id, ...ccols.map((c) => r[c])); n++
    }
    console.log(`pages:   ${child.table} ${n} row(s)`)
  }
}
function importPages() {
  copyGlobal('home_page', { fkFix: { hero_image_id: clearMissingMedia }, children: [{ table: 'home_page_rels', parent: 'parent_id', autoId: true, requires: { products_id: 'products' } }] })
  copyGlobal('site_settings', { fkFix: { logo_id: clearMissingMedia }, children: [{ table: 'site_settings_header_nav_links' }, { table: 'site_settings_footer_links' }] })
  copyGlobal('account_settings')
  copyGlobal('email_settings', { skip: (c) => SECRET_OR_STATUS.test(c) })
}

dst.exec('BEGIN')
try {
  importCatalog(); importUpi(); importPages()
  const bad = dst.prepare('PRAGMA foreign_key_check').all()
  if (bad.length) throw new Error(`foreign key problems: ${JSON.stringify(bad.slice(0, 3))}`)
  dst.exec('COMMIT')
} catch (e) { dst.exec('ROLLBACK'); console.error('FAILED, rolled back, nothing changed:', e.message); process.exit(1) }

for (const n of notes) console.log('note:', n)
for (const [t, cols] of drift) console.log(`SCHEMA DIFFERENCE: "${t}" in the old file has column(s) the current database lacks, so their data was NOT copied: ${cols.join(', ')}`)
if (drift.size) console.log('To keep that data, bring the current database up to date first (run the app or its migrations so the columns exist), then run this import again.')
const missing = dst.prepare('SELECT filename FROM media').all().map((r) => r.filename).filter((f) => f && !existsSync(join(mediaDir, f)))
console.log(missing.length ? `MISSING media files in "${mediaDir}/": ${missing.join(', ')}` : `all media files found in "${mediaDir}/"`)
console.log('done')