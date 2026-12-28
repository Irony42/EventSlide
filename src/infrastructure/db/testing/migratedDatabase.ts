import { writeFile } from 'node:fs/promises'
import Database from 'better-sqlite3'
import { applyPragmas, openDatabase, type Db } from '../connection'
import { migrations } from '../migrations'
import { migrate } from '../migrator'

/**
 * A database at the head of the schema, **copied** instead of migrated again.
 *
 * Replaying every migration costs about a hundred milliseconds and a suite does it once per test.
 * Here it happens once per test file (vitest isolates each one), and every call after that opens
 * its own copy of the resulting image: nothing is shared between two copies.
 *
 * Not for a test whose subject is the migrator or the boot: those open an empty database.
 */
let image: Buffer | undefined

const migratedImage = (): Buffer => {
  if (image === undefined) {
    const db = openDatabase({ path: ':memory:' })
    try {
      migrate(db, migrations)
      image = db.serialize()
    } finally {
      db.close()
    }
  }
  return image
}

/** A migrated in-memory database, with the pragmas `openDatabase` sets. */
export const migratedDb = (): Db => {
  const db = new Database(migratedImage())
  applyPragmas(db)
  return db
}

/** Puts a migrated database at `path`, so that what boots on it has nothing left to apply. */
export const writeMigratedDatabase = (path: string): Promise<void> =>
  writeFile(path, migratedImage())
