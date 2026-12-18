// One-time, safe schema repair for the payment features. Adds ONLY missing columns/tables/indexes; drops nothing.
// Run from the project root with the dev server STOPPED:   node scripts/one-off/fix-payment-settings-schema.mjs
// Back up your .db file first. Re-running is harmless (existing items are skipped).
import { createClient } from '@libsql/client'

const db = createClient({ url: process.env.DATABASE_URI || 'file:./satsuki.db' })

async function columns(table) {
  return new Set((await db.execute(`PRAGMA table_info("${table}")`)).rows.map((r) => String(r.name)))
}
async function ensure(table, col, type) {
  const have = await columns(table)
  if (!have.size) { console.log(`! table ${table} does not exist yet: start the dev server once, then run this again`); return }
  if (have.has(col)) return console.log('exists ', `${table}.${col}`)
  await db.execute(`ALTER TABLE "${table}" ADD COLUMN "${col}" ${type}`)
  console.log('added  ', `${table}.${col}`)
}

// --- orders (UPI reference + payment routing fields) ---
await ensure('orders', 'payment_provider', 'text')
await ensure('orders', 'payment_mode', 'text')
await ensure('orders', 'payment_revision', 'numeric')
await ensure('orders', 'upi_reference', 'text')
await ensure('orders', 'upi_reference_at', 'text')
await ensure('orders', 'upi_attempts', 'numeric')
if ((await columns('orders')).has('upi_reference')) await db.execute('CREATE INDEX IF NOT EXISTS orders_upi_reference_idx ON orders (upi_reference)')

// --- payment_settings ---
for (const c of ['upi_page_heading', 'upi_page_scan_help', 'upi_page_open_app_label', 'upi_page_reference_label', 'upi_page_reference_help',
  'upi_page_submit_label', 'upi_page_received_heading', 'upi_page_received_body', 'upi_page_expired_note', 'configure_method']) await ensure('payment_settings', c, 'text')
for (const c of ['upi_pay_hold_minutes', 'upi_verify_hold_hours']) await ensure('payment_settings', c, 'numeric')

if ((await columns('payment_settings')).size) {
  await db.execute(`CREATE TABLE IF NOT EXISTS payment_settings_method_order (
    _order integer NOT NULL, _parent_id integer NOT NULL, id text PRIMARY KEY NOT NULL, method text,
    FOREIGN KEY (_parent_id) REFERENCES payment_settings(id) ON UPDATE no action ON DELETE cascade)`)
  await db.execute('CREATE INDEX IF NOT EXISTS payment_settings_method_order_order_idx ON payment_settings_method_order (_order)')
  await db.execute('CREATE INDEX IF NOT EXISTS payment_settings_method_order_parent_id_idx ON payment_settings_method_order (_parent_id)')
}
console.log('Done. Start the dev server again.')