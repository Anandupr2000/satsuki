import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Local emergency store: small JSON files on the app server's own disk, used only for things that must keep working when
 * the database does not (outage log, last-known catalogue, alert recipients). It is NOT a second source of truth: the
 * database always wins, and these files are overwritten from it whenever it answers.
 *
 * On Render the disk is wiped on every deploy and restart, so the files only cover an outage that starts after the app has
 * served at least one request (catalogue) or one scheduler run (recipients). Never put passwords, hashes, tokens or card
 * data here. Every function swallows its own errors: an unwritable disk must never break a page.
 */
const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.EMERGENCY_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.emergency'))
const safe = (name: string) => name.replace(/[^a-z0-9._-]/gi, '_').slice(0, 120)
const file = (name: string) => path.join(/*turbopackIgnore: true*/ dir(), safe(name))

function ensure() { const d = dir(); if (!existsSync(/*turbopackIgnore: true*/ d)) mkdirSync(/*turbopackIgnore: true*/ d, { recursive: true, mode: 0o700 }) }

export function writeJson(name: string, value: unknown): boolean {
  try {
    ensure()
    const target = file(name)
    const tmp = `${target}.${process.pid}.tmp`
    writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(value), { mode: 0o600 })
    renameSync(/*turbopackIgnore: true*/ tmp, target) // atomic: a reader never sees half a file
    return true
  } catch { return false }
}

export function readJson<T>(name: string): T | undefined {
  try { return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file(name), 'utf8')) as T } catch { return undefined }
}

export function appendLine(name: string, value: unknown, maxLines = 500): void {
  try {
    ensure()
    appendFileSync(/*turbopackIgnore: true*/ file(name), JSON.stringify(value) + '\n', { mode: 0o600 })
    // bounded: a very long outage keeps the first and the latest entries, not an unbounded file
    const lines = readLines(name)
    if (lines.length > maxLines) writeFileSync(/*turbopackIgnore: true*/ file(name), [...lines.slice(0, 50), ...lines.slice(-(maxLines - 50))].map((l) => JSON.stringify(l)).join('\n') + '\n', { mode: 0o600 })
  } catch { /* ignore */ }
}

export function readLines<T = any>(name: string): T[] {
  try {
    return readFileSync(/*turbopackIgnore: true*/ file(name), 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) as T } catch { return undefined as any } }).filter((x) => x !== undefined)
  } catch { return [] }
}

export function remove(name: string): void { try { rmSync(/*turbopackIgnore: true*/ file(name), { force: true }) } catch { /* ignore */ } }

/** Names of the files whose name starts with `prefix` (temp files from an interrupted write are ignored). */
export function listFiles(prefix: string): string[] {
  try { return readdirSync(/*turbopackIgnore: true*/ dir()).filter((f) => f.startsWith(prefix) && !f.endsWith('.tmp')) } catch { return [] }
}
