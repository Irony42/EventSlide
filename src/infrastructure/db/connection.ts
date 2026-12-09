import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import type { Logger } from '../../application/ports/logger'

export type Db = Database.Database

export interface ConnectionOptions {
  /** A filesystem path, or `:memory:` for a test database. */
  readonly path: string
  readonly readonly?: boolean
}

/**
 * Opens the one database connection the process uses, applies the pragmas, and hands
 * it back. Constructing it is the composition root's job — nothing else opens a
 * connection, and nothing imports a module-level handle.
 *
 * That last point is the whole reason this file exists: 1.0 exported
 * `export let db` from `src/database.ts` and assigned it inside `initDatabase()`, so
 * import order decided whether the handle was defined and no test could substitute a
 * database.
 */
export const openDatabase = ({ path, readonly = false }: ConnectionOptions): Db => {
  if (path !== ':memory:' && !readonly) {
    // A first run on a fresh box has no ./data directory, and better-sqlite3 will not
    // create one. Never for a read-only open: it must not change the disk, and a path that
    // does not exist is an error to report, not a directory to make.
    mkdirSync(dirname(path), { recursive: true })
  }

  const db = new Database(path, { readonly })

  try {
    applyPragmas(db, { readonly })
  } catch (cause) {
    // The constructor is lazy: a file that is not a database, or one whose pages are
    // damaged, opens fine and raises at the first pragma. Without this the handle is
    // already allocated and nobody holds a reference to close it, so on Windows the
    // file stays locked for the life of the process — which turns "this archive is
    // corrupt" into "and now you cannot delete it either".
    db.close()
    throw cause
  }
  return db
}

/**
 * Pragmas are **per connection**, not per database file. Setting them anywhere other
 * than here means they silently do not apply.
 */
export const applyPragmas = (db: Db, { readonly = false }: { readonly?: boolean } = {}): void => {
  // Without this, every `REFERENCES` and every `ON DELETE CASCADE` in the schema is
  // decorative. The cascade is what makes "purge this event" atomic and complete, so
  // this line is load-bearing rather than a tuning knob.
  db.pragma('foreign_keys = ON')

  if (!readonly) {
    // Readers do not block the writer. During an event, the projector polls the
    // playlist while guests upload; without WAL the wall stutters on every insert.
    db.pragma('journal_mode = WAL')

    // NORMAL fsyncs on checkpoint rather than on every commit. The risk it accepts is
    // losing the last few transactions if the machine loses power mid-write — for a
    // photo wall that means a guest re-sends a photo, which is the right trade against
    // a per-commit fsync on the upload path.
    db.pragma('synchronous = NORMAL')

    // A single writer plus WAL readers should never actually contend, but a checkpoint
    // can hold the file briefly. Waiting five seconds beats surfacing SQLITE_BUSY to a
    // guest whose upload otherwise succeeded.
    db.pragma('busy_timeout = 5000')
  }

  // Keeps temporary B-trees for ORDER BY off the disk.
  db.pragma('temp_store = MEMORY')

  // 64 MiB of page cache (negative means kibibytes). The hot working set is the photos
  // index for one event.
  db.pragma('cache_size = -64000')
}

/** What `closeDatabase` runs before it closes. See `SQLITE_SHUTDOWN_CHECKPOINT` in config/schema.ts. */
export type ShutdownCheckpoint = 'truncate' | 'passive' | 'none'

/**
 * Lets SQLite refresh the planner's statistics where they have gone stale (`PRAGMA optimize`).
 *
 * Nothing here ever ran `ANALYZE`, so every index choice was made without statistics, on
 * tables that grow by thousands of rows during an evening. SQLite's guidance for a
 * long-lived connection is to run this just before it closes and every so often while it
 * runs (https://www.sqlite.org/pragma.html#pragma_optimize): it is a no-op when nothing
 * has changed enough to matter, and when it does analyse it only looks at the tables whose
 * statistics are missing or stale.
 *
 * **Why it is safe on the request thread** (better-sqlite3 is synchronous): the bundled
 * SQLite (3.54) bounds an analysis `optimize` starts by itself with `analysis_limit`
 * (1000 rows per index, since 3.46), so the cost does not grow with the size of the
 * table. It is milliseconds on this database. So `analysis_limit` is left alone rather
 * than set here: a connection-wide setting would also change any `ANALYZE` run by hand.
 *
 * Never on a read-only connection (it would write `sqlite_stat1`, and a read-only open must
 * not change the disk) and never on a closed one. It **never throws**: statistics are an
 * optimisation, and a locked or full database must neither fail a shutdown nor a timer
 * tick. A failure is logged at warn when a logger is given.
 */
export const optimizeDatabase = (db: Db, logger?: Pick<Logger, 'warn'>): void => {
  if (!db.open || db.readonly) return
  try {
    db.pragma('optimize')
  } catch (error) {
    logger?.warn('sqlite optimize failed', {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Closes cleanly, checkpointing the WAL so the `.sqlite` file is self-contained.
 *
 * A host who copies `data/eventslide.sqlite` to a USB stick after the party should get
 * the whole album, not a file missing everything still in `-wal`. 1.0 registered
 * `process.on('exit')` with an async `db.close()`, which never completed.
 *
 * `checkpoint` defaults to `'truncate'`, the only mode this ran before the parameter
 * existed, so every existing caller — and there are dozens, across every adapter's test
 * suite — keeps closing exactly as it always has. `'passive'` and `'none'` exist for
 * Litestream, which replicates the WAL and is sensitive to how a clean shutdown leaves
 * it: `'truncate'` can be partial while a replica is attached and still reading older
 * frames, where `'passive'` never blocks on one. **Unused by this self-hosted instance**,
 * which runs no Litestream adapter — `'truncate'` is the only mode that has ever run here
 * and the only one that keeps a bare `cp data/eventslide.sqlite` honest, since it is the
 * one mode that actually shrinks `-wal` rather than leaving its content for the next open
 * to replay.
 *
 * A read-write connection also runs `PRAGMA optimize` first (see `optimizeDatabase`); a failure of
 * it is logged to `logger` when one is given and never stops the close.
 */
export const closeDatabase = (
  db: Db,
  checkpoint: ShutdownCheckpoint = 'truncate',
  { logger }: { readonly logger?: Pick<Logger, 'warn'> } = {},
): void => {
  if (!db.open) return
  // Before the checkpoint, so the statistics it writes land in the main file like the rest.
  optimizeDatabase(db, logger)
  if (checkpoint !== 'none') {
    try {
      db.pragma(`wal_checkpoint(${checkpoint.toUpperCase()})`)
    } catch {
      // A checkpoint can fail if another connection holds a read lock. Closing is still
      // correct and the WAL stays valid, so this is not worth failing shutdown over.
    }
  }
  db.close()
}
