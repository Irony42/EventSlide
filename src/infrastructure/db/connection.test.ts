import { existsSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CapturingLogger } from '../../application/testing/capturingLogger'
import { applyPragmas, closeDatabase, openDatabase, optimizeDatabase, type Db } from './connection'

/**
 * A real file per test rather than `:memory:`, because the two properties under test
 * here — the journal mode and the directory the file needs — do not exist for an
 * in-memory database.
 */
describe('openDatabase', () => {
  let directory: string
  let file: string
  let opened: Db[]

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'eventslide-db-'))
    file = join(directory, 'data', 'eventslide.sqlite')
    opened = []
  })

  afterEach(async () => {
    for (const db of opened) closeDatabase(db)
    await rm(directory, { recursive: true, force: true })
  })

  const open = (options: { path?: string; readonly?: boolean } = {}): Db => {
    const db = openDatabase({ path: options.path ?? file, readonly: options.readonly ?? false })
    opened.push(db)
    return db
  }

  it('creates the directory the database file lives in', () => {
    // A first run on a fresh box has no `./data`, and better-sqlite3 refuses to open a
    // file whose directory does not exist rather than creating it.
    expect(existsSync(join(directory, 'data'))).toBe(false)

    open()

    expect(existsSync(file)).toBe(true)
  })

  it('enables WAL, so a reader is never blocked by an upload', () => {
    // During an event the projector polls the playlist while guests insert photos.
    // Without WAL every insert stalls the reader and the wall visibly stutters.
    const db = open()

    expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
  })

  it('enforces foreign keys on the connection it is handed, whatever state it was in', () => {
    // SQLite scopes `foreign_keys` to one connection, so it can be off on one while
    // every other one enforces it — and with it off, every REFERENCES and every
    // ON DELETE CASCADE in the schema is decorative. That is why the pragmas are
    // applied per connection and nowhere else.
    const unmanaged = new Database(join(directory, 'elsewhere.sqlite'))
    opened.push(unmanaged)
    unmanaged.pragma('foreign_keys = OFF')

    applyPragmas(unmanaged)

    expect(unmanaged.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('reads a database that is not in WAL mode through a read-only connection', () => {
    // Switching the journal mode is itself a write, so a read-only connection that
    // tried it would fail to open at all. A backup or an export is exactly the caller
    // that opens a database it is not allowed to change.
    const plain = join(directory, 'plain.sqlite')
    const writer = new Database(plain)
    writer.exec(`CREATE TABLE note (body TEXT)`)
    writer.prepare(`INSERT INTO note (body) VALUES ('bonjour')`).run()
    writer.close()

    const reader = open({ path: plain, readonly: true })

    expect(reader.prepare<[], { body: string }>(`SELECT body FROM note`).get()?.body).toBe(
      'bonjour',
    )
  })

  it('refuses a write through a read-only connection', () => {
    const writer = open()
    writer.exec(`CREATE TABLE note (body TEXT)`)

    const reader = open({ readonly: true })

    expect(() => reader.prepare(`INSERT INTO note (body) VALUES ('x')`).run()).toThrow(/readonly/i)
  })

  it('refuses a read-only open of a missing path and creates neither the file nor its directory', () => {
    // A read-only open is a promise not to change anything: a typo in the path must
    // not leave an empty database (and its parent directory) behind.
    expect(() => open({ readonly: true })).toThrow()

    expect(existsSync(file)).toBe(false)
    expect(existsSync(join(directory, 'data'))).toBe(false)
  })
})

describe('closeDatabase', () => {
  it('is safe to call on a connection that is already closed', () => {
    // The graceful-shutdown path and a signal handler can both reach it, and 1.0's
    // `process.on('exit')` close is exactly the kind of caller that runs twice.
    const db = openDatabase({ path: ':memory:' })
    closeDatabase(db)

    expect(() => closeDatabase(db)).not.toThrow()
    expect(db.open).toBe(false)
  })

  /**
   * SQLite itself checkpoints and removes `-wal` when the **last** connection to a
   * database closes, whatever this file asked for — which would make every mode below
   * look identical if these cases closed the only open handle. A second connection kept
   * open throughout is what isolates `closeDatabase`'s own behaviour from SQLite's.
   */
  describe('the shutdown checkpoint mode', () => {
    let directory: string
    let file: string
    let writer: Db
    let reader: Db

    beforeEach(async () => {
      directory = await mkdtemp(join(tmpdir(), 'eventslide-checkpoint-'))
      file = join(directory, 'eventslide.sqlite')
      writer = openDatabase({ path: file })
      writer.exec('CREATE TABLE note (body TEXT)')
      const insert = writer.prepare('INSERT INTO note (body) VALUES (?)')
      // Enough rows that the WAL file is unambiguously non-empty before any checkpoint.
      for (let index = 0; index < 500; index += 1) insert.run('x'.repeat(200))
      reader = openDatabase({ path: file, readonly: true })
    })

    afterEach(async () => {
      if (writer.open) closeDatabase(writer)
      if (reader.open) closeDatabase(reader)
      await rm(directory, { recursive: true, force: true })
    })

    const walBytes = (): number => statSync(`${file}-wal`).size

    it('truncates the WAL on the default mode, which is what a bare file copy relies on', () => {
      expect(walBytes()).toBeGreaterThan(0)

      closeDatabase(writer)

      expect(walBytes()).toBe(0)
    })

    it('leaves the WAL exactly as it was on "none", issuing no checkpoint at all', () => {
      const before = walBytes()
      expect(before).toBeGreaterThan(0)

      closeDatabase(writer, 'none')

      expect(walBytes()).toBe(before)
    })

    it('checkpoints without truncating on "passive", which is the mode Litestream needs', () => {
      // `passive` merges the WAL into the main file (provable here only through the
      // adapter's own call, since SQLite replays an untruncated WAL identically either
      // way on the next open) but — unlike `truncate` — never shrinks the WAL file
      // itself, which is exactly why it never blocks on a reader still attached to it.
      const before = walBytes()

      closeDatabase(writer, 'passive')

      expect(walBytes()).toBe(before)
    })

    it('issues no checkpoint pragma at all on "none"', () => {
      const pragma = vi.spyOn(writer, 'pragma')

      closeDatabase(writer, 'none')

      // `PRAGMA optimize` still runs on close (below); the mode only governs the checkpoint.
      expect(pragma).not.toHaveBeenCalledWith(expect.stringContaining('wal_checkpoint'))
    })

    it('issues exactly the pragma the mode names on "passive"', () => {
      const pragma = vi.spyOn(writer, 'pragma')

      closeDatabase(writer, 'passive')

      expect(pragma).toHaveBeenCalledWith('wal_checkpoint(PASSIVE)')
    })
  })
})

/**
 * The planner's statistics (review finding S3). Nothing in the code base ever ran
 * `ANALYZE`, so every index choice was made blind. SQLite's own advice for a long-lived
 * connection is `PRAGMA optimize` before it closes and once in a while while it runs.
 */
describe('optimizeDatabase', () => {
  const seed = (db: Db): void => {
    db.exec('CREATE TABLE note (kind INTEGER, body TEXT); CREATE INDEX note_kind ON note (kind)')
    const insert = db.prepare('INSERT INTO note (kind, body) VALUES (?, ?)')
    for (let index = 0; index < 2_000; index += 1) insert.run(index % 4, 'x')
  }
  const statRows = (db: Db): number =>
    (db.prepare('SELECT COUNT(*) AS n FROM sqlite_stat1').get() as { n: number }).n

  it('gathers statistics for a table that has an index and no statistics yet', () => {
    const db = openDatabase({ path: ':memory:' })
    seed(db)
    // No statistics table at all before the first analysis.
    expect(
      db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_stat1'").get(),
    ).toBeUndefined()

    optimizeDatabase(db)

    expect(statRows(db)).toBeGreaterThan(0)
    db.close()
  })

  it('never runs through a read-only connection', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'eventslide-optimize-ro-'))
    try {
      const file = join(directory, 'eventslide.sqlite')
      const writer = openDatabase({ path: file })
      seed(writer)
      writer.close()
      const db = openDatabase({ path: file, readonly: true })
      const pragma = vi.spyOn(db, 'pragma')

      optimizeDatabase(db)

      expect(pragma).not.toHaveBeenCalled()
      db.close()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('does nothing on a connection that is already closed', () => {
    const db = openDatabase({ path: ':memory:' })
    const pragma = vi.spyOn(db, 'pragma')
    db.close()

    expect(() => optimizeDatabase(db)).not.toThrow()
    expect(pragma).not.toHaveBeenCalled()
  })

  it('logs a failing pragma at warn and does not throw', () => {
    const db = openDatabase({ path: ':memory:' })
    vi.spyOn(db, 'pragma').mockImplementation(() => {
      throw new Error('database is locked')
    })
    const logger = new CapturingLogger()

    expect(() => optimizeDatabase(db, logger)).not.toThrow()

    expect(logger.find('sqlite optimize failed')?.context).toEqual({
      error: 'database is locked',
    })
    expect(logger.lines.map((line) => line.level)).toEqual(['warn'])
    db.close()
  })
})

describe('closeDatabase and PRAGMA optimize', () => {
  let directory: string
  let file: string

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'eventslide-optimize-'))
    file = join(directory, 'eventslide.sqlite')
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  const seed = (path: string): void => {
    const db = openDatabase({ path })
    db.exec('CREATE TABLE note (kind INTEGER); CREATE INDEX note_kind ON note (kind)')
    const insert = db.prepare('INSERT INTO note (kind) VALUES (?)')
    for (let index = 0; index < 2_000; index += 1) insert.run(index % 4)
    // Closed with no statistics: `optimize` is closeDatabase's job, not this seed's.
    db.close()
  }

  const hasStatistics = (path: string): boolean => {
    const db = new Database(path, { readonly: true })
    try {
      return (
        db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_stat1'").get() !== undefined
      )
    } finally {
      db.close()
    }
  }

  it('optimizes a read-write connection before closing it', () => {
    seed(file)
    const db = openDatabase({ path: file })

    closeDatabase(db)

    expect(hasStatistics(file)).toBe(true)
  })

  it('runs the pragma before the checkpoint, so the statistics it writes reach the main file', () => {
    seed(file)
    const db = openDatabase({ path: file })
    const pragma = vi.spyOn(db, 'pragma')

    closeDatabase(db)

    expect(pragma.mock.calls.map(([sql]) => sql)).toEqual(['optimize', 'wal_checkpoint(TRUNCATE)'])
  })

  it('does not optimize a read-only connection, which must never change the disk', () => {
    seed(file)
    const db = openDatabase({ path: file, readonly: true })
    const pragma = vi.spyOn(db, 'pragma')

    closeDatabase(db)

    expect(pragma).not.toHaveBeenCalledWith('optimize')
    expect(hasStatistics(file)).toBe(false)
  })

  it('still checkpoints and closes when the pragma throws, and says so in the log', () => {
    seed(file)
    const db = openDatabase({ path: file })
    const realPragma = db.pragma.bind(db)
    const calls: string[] = []
    vi.spyOn(db, 'pragma').mockImplementation(((sql: string) => {
      calls.push(sql)
      if (sql === 'optimize') throw new Error('disk I/O error')
      return realPragma(sql)
    }) as typeof db.pragma)
    const logger = new CapturingLogger()

    expect(() => closeDatabase(db, 'truncate', { logger })).not.toThrow()

    expect(db.open).toBe(false)
    expect(calls).toEqual(['optimize', 'wal_checkpoint(TRUNCATE)'])
    expect(logger.messages('warn')).toEqual(['sqlite optimize failed'])
  })
})
