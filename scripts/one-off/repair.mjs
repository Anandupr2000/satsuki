import { DatabaseSync, backup } from 'node:sqlite'
import {
  existsSync,
  mkdtempSync,
  linkSync,
  rmSync
} from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const input = resolve(process.argv[2] || 'satsuki.db')
const out = join(dirname(input), 'satsuki-t3-t11.db')

assert(
  existsSync(input),
  'Check your original database path'
)

for (const suffix of ['', '-wal', '-shm', '-journal']) {
  assert(
    !existsSync(out + suffix),
    'Output already exists. Stop here.'
  )
}

const dir = mkdtempSync('.satsuki-check-')
const tmp = join(dir, 'copy.db')

try {
  // Generate a clean schema using the current Payload config.
  process.env.DATABASE_URI = 'file:./' + dir + '/schema.db'
  process.env.PAYLOAD_SECRET = randomUUID()
  process.env.PAYLOAD_DROP_DATABASE = 'false'
  process.env.NODE_ENV = 'development'

  const { default: config } =
    await import('./src/payload.config.ts')

  const { getPayload } = await import('payload')

  const app = await getPayload({ config })

  await app.destroy()

  // Open the original database in read-only mode.
  const src = new DatabaseSync(input, {
    readOnly: true
  })

  try {
    await backup(src, tmp)
  } finally {
    src.close()
  }

  const db = new DatabaseSync(tmp)

  try {
    const all = (sql, ...args) =>
      db.prepare(sql).all(...args)

    const count = t =>
      all('SELECT count(*) n FROM ' + t)[0].n

    db.prepare(
      'ATTACH DATABASE ? AS target'
    ).run(join(dir, 'schema.db'))

    db.exec(`
      PRAGMA journal_mode=DELETE;
      PRAGMA foreign_keys=OFF;
      BEGIN;
    `)

    const tables = [
      'users',
      'orders',
      'orders_items',
      'account_settings',
      'site_settings'
    ]

    // Prevent accidental changes to staff permissions.
    assert.equal(
      count(
        "users WHERE role IS NULL OR role NOT IN ('admin','finance')"
      ),
      0
    )

    for (const t of tables) {
      console.log('Repairing:', t)

      const meta = all(
        `SELECT *
         FROM target.sqlite_master
         WHERE tbl_name=?
         AND sql IS NOT NULL`,
        t
      )

      const ddl = meta.find(
        x => x.type === 'table'
      ).sql

      if (t === 'orders') {
        assert(
          ddl.includes('needs_review'),
          'Apply T3–T11 first'
        )
      }

      const idx = meta.filter(
        x => x.type === 'index'
      )

      // Stop if an unexpected custom index or trigger exists.
      for (const x of all(
        `SELECT *
         FROM main.sqlite_master
         WHERE tbl_name=?
         AND type IN ('index','trigger')
         AND sql IS NOT NULL`,
        t
      )) {
        assert(
          idx.some(
            i => i.name === x.name &&
              x.type === 'index'
          ),
          'Custom schema: ' + x.name
        )
      }

      // Handle empty tables left by a failed migration.
      const stage = '__new_' + t

      if (
        all(
          'SELECT name FROM main.sqlite_master WHERE name=?',
          stage
        ).length
      ) {
        assert.equal(
          count(stage),
          0,
          'Staging table contains data'
        )

        db.exec('DROP TABLE ' + stage)
      }

      const cols = all(
        'PRAGMA main.table_info(' + t + ')'
      ).map(x => x.name)

      assert(
        cols.includes('id') &&
        cols.every(c => /^\w+$/.test(c))
      )

      const fields = cols
        .map(c => '"' + c + '"')
        .join(',')

      // Create the replacement table inside the copy.
      db.exec(
        ddl.replace(
          /^CREATE TABLE `[^`]+`/,
          'CREATE TABLE _repair'
        )
      )

      // Copy existing values.
      db.exec(
        'INSERT INTO _repair (' +
        fields +
        ') SELECT ' +
        fields +
        ' FROM main.' +
        t
      )

      // Validate row counts.
      assert.equal(
        count('_repair'),
        count('main.' + t)
      )

      // Validate original column values.
      assert.equal(
        count(
          '(SELECT ' +
          fields +
          ' FROM main.' +
          t +
          ' EXCEPT SELECT ' +
          fields +
          ' FROM _repair)'
        ),
        0
      )

      // Replace the table in the copied database.
      db.exec(
        'DROP TABLE main.' +
        t +
        '; ALTER TABLE _repair RENAME TO ' +
        t
      )

      // Recreate each required index exactly once.
      for (const i of idx) {
        db.exec(i.sql)
      }
    }

    // Final database integrity checks.
    assert.equal(
      all('PRAGMA main.foreign_key_check').length,
      0
    )

    assert.equal(
      all('PRAGMA main.integrity_check')[0].integrity_check,
      'ok'
    )

    db.exec('COMMIT')
  } finally {
    db.close()
  }

  linkSync(tmp, out)

  console.log('Verified copy created:', out)
  console.log('Original database preserved.')
} finally {
  rmSync(dir, {
    recursive: true,
    force: true
  })
}