import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * **The rehearsal's photograph and guest never leave the rehearsal** (spec 38, ADR 0022).
 *
 * "Tester mon événement" sends a real photograph by the real path and erases it. For the minutes it
 * stands, it is a row of `photos` authored by a row of `guests`, and **an exception forgotten in one
 * reader is a privacy defect**: a count that includes it, a ZIP that carries it, a guest list that names
 * it. So the exclusion is the default and the readers that do see it are a closed list.
 *
 * Two halves, both read from source, as `publicReaders.guard.test.ts` reads the use cases:
 *
 * 1. **Every statement of the database layer that reads `photos` or `guests`** (`FROM` or `JOIN`) says
 *    what it does with `is_test`: it filters `is_test = 0` (or, for the two methods that take an
 *    option, `(is_test = 0 OR …)`), or it carries the comment `is_test: voulu` and the reason. A
 *    statement with more readings than answers fails here, naming the file and the statement.
 * 2. **The opt-in that makes a reader see the rehearsal** (`includeTest`, `tests: 'include'`,
 *    `tests: 'only'`) is written only by the files of the closed list below, each with the reason.
 *
 * The first half is a pure function, `unfilteredReaders`, so its own test can show it bites.
 */

/** Statements that read the two tables, and how many answers about `is_test` each one gives. */
interface Reading {
  readonly statement: string
  readonly reads: number
  readonly answers: number
}

const READS = /\b(?:FROM|JOIN)\s+(?:photos|guests)\b/gi
const ANSWERS = /\bis_test\s*=\s*0\b|\bis_test:\s*voulu\b/g

/** The template literals of a source file: where this codebase writes its SQL. */
const templateLiterals = (source: string): readonly string[] =>
  source.match(/`(?:[^`\\]|\\.)*`/gs) ?? []

/**
 * The statements of `source` that read `photos` or `guests` with fewer answers about `is_test` than
 * readings. A `DELETE` is not a reading: it names a row by its id and returns nothing.
 */
export const unfilteredReaders = (source: string): readonly Reading[] =>
  templateLiterals(source)
    .filter((statement) => !/^`\s*DELETE\b/i.test(statement))
    .map((statement) => ({
      statement,
      reads: (statement.match(READS) ?? []).length,
      answers: (statement.match(ANSWERS) ?? []).length,
    }))
    .filter(({ reads, answers }) => reads > answers)

const DB_LAYER = join(__dirname, '..', 'infrastructure', 'db')
const SRC = join(__dirname, '..')

const sourcesUnder = (directory: string): readonly string[] =>
  readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return name === 'migrations' ? [] : sourcesUnder(path)
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [path] : []
  })

const firstLine = (statement: string): string => statement.replace(/\s+/g, ' ').slice(0, 110).trim()

describe('what the rehearsal’s rows are excluded from', () => {
  it('reads every SQL statement of the database layer, so the guard cannot pass on an empty walk', () => {
    const files = sourcesUnder(DB_LAYER)
    const readers = files.flatMap((file) =>
      templateLiterals(readFileSync(file, 'utf8')).filter((statement) => {
        READS.lastIndex = 0
        return READS.test(statement)
      }),
    )

    expect(files.length).toBeGreaterThan(30)
    expect(readers.length).toBeGreaterThan(25)
  })

  it('has no statement that reads photos or guests without saying what it does with is_test', () => {
    const offenders = sourcesUnder(DB_LAYER).flatMap((file) =>
      unfilteredReaders(readFileSync(file, 'utf8')).map(
        ({ statement, reads, answers }) =>
          `${relative(SRC, file)}: ${reads} reading(s), ${answers} answer(s): ${firstLine(statement)}`,
      ),
    )

    expect(offenders, 'filter `is_test = 0`, or write `-- is_test: voulu` and the reason').toEqual(
      [],
    )
  })

  it('lets only the named files of the database layer say `is_test: voulu`', () => {
    const MAY_SEE = [
      'infrastructure/db/sqlitePhotoRepository.ts',
      'infrastructure/db/sqliteGuestRepository.ts',
      'infrastructure/db/backup/createBackup.ts',
    ]
    const saying = sourcesUnder(DB_LAYER)
      .filter((file) => /is_test:\s*voulu/.test(readFileSync(file, 'utf8')))
      .map((file) => relative(SRC, file).split('\\').join('/'))

    expect(saying.filter((name) => !MAY_SEE.includes(name))).toEqual([])
  })

  describe('unfilteredReaders', () => {
    it('catches a reader of photos that forgot the rehearsal', () => {
      const source = 'const q = `SELECT id FROM photos WHERE event_id = ?`'

      expect(unfilteredReaders(source)).toHaveLength(1)
    })

    it('catches a join of guests that forgot it, and a subquery that filtered only one of two readings', () => {
      expect(
        unfilteredReaders(
          'const q = `SELECT g.id FROM guests g JOIN photos p ON p.author_guest_id = g.id WHERE g.is_test = 0`',
        ),
      ).toHaveLength(1)
    })

    it('accepts a filtered reader, an aliased one, and a reader that says why it sees the rehearsal', () => {
      expect(
        unfilteredReaders('const q = `SELECT id FROM photos WHERE event_id = ? AND is_test = 0`'),
      ).toEqual([])
      expect(
        unfilteredReaders('const q = `SELECT 1 FROM photos p WHERE p.is_test = 0 AND p.id = ?`'),
      ).toEqual([])
      expect(
        unfilteredReaders(
          'const q = `SELECT id FROM photos WHERE id = ? -- is_test: voulu, the wall serves it`',
        ),
      ).toEqual([])
    })

    it('does not take a DELETE for a reading, nor a statement that names neither table', () => {
      expect(unfilteredReaders('const q = `DELETE FROM photos WHERE id = ?`')).toEqual([])
      expect(unfilteredReaders('const q = `SELECT id FROM reactions WHERE event_id = ?`')).toEqual(
        [],
      )
    })
  })

  describe('who may opt in to seeing the rehearsal', () => {
    /**
     * The closed list: the wall's read, the moderation queue and its actions, the media of the wall,
     * the guide that follows the rehearsal, the rehearsal's own arrival and identity, and the erasures.
     */
    const MAY_SEE_THE_REHEARSAL: Readonly<Record<string, string>> = {
      'application/usecases/slideshow/getWallPlaylist.ts':
        '(a) the wall: it serves the rehearsal’s photograph, in preparation mode and while the event is live',
      'application/usecases/photos/getPhotoMedia.ts':
        '(a) the bytes the wall asks for: the media of the rehearsal’s photograph',
      'application/usecases/moderation/getModerationQueue.ts':
        '(b) the queue, with the "Test" mark; its counter excludes it',
      'application/usecases/moderation/moderatePhoto.ts': '(b) the host’s decision on it',
      'application/usecases/moderation/moderatePhotosBulk.ts': '(b) the same decision, in bulk',
      'application/usecases/preparation/getTestState.ts': '(c) the reader of the rehearsal guide',
      'application/usecases/guests/authenticateGuest.ts':
        'the rehearsal’s guest holds a token: its own identity, and only on the upload',
      'application/usecases/guests/guestOfEvent.ts':
        'the one place a token becomes a guest: it finds the rehearsal’s guest only when the caller says so',
      'application/usecases/guests/eraseGuestContribution.ts':
        '(d) a guest’s erasure covers the rehearsal’s rows too',
    }

    /**
     * The methods that read the rehearsal's rows **by name** (they need no option): only the erasure, the
     * sweep, the join's "same phone coming back", and the test scenes may call them.
     */
    const TEST_ROW_READERS = /\.(?:listTestPhotos|findTest|listEventsHoldingTest)\(/
    const MAY_READ_TEST_ROWS: Readonly<Record<string, string>> = {
      'application/usecases/preparation/eraseTestSession.ts': '(d) the erasure',
      'application/usecases/preparation/sweepTestSessions.ts': '(d) the sweep of expired sessions',
      'application/usecases/guests/joinEvent.ts': 'the same phone coming back is the same guest',
    }

    /** Any mention of the option, whatever value it is given: the word is the opt-in. */
    const OPT_IN = /\bincludeTest\b|\btests\s*:\s*(?:'(?:include|only)'|[^,\n]*'(?:include|only)')/

    it('is written only by the files of the closed list', () => {
      const writers = sourcesUnder(join(SRC, 'application'))
        .concat(sourcesUnder(join(SRC, 'interface')), sourcesUnder(join(SRC, 'main')))
        .filter((file) => OPT_IN.test(readFileSync(file, 'utf8')))
        .map((file) => relative(SRC, file).split('\\').join('/'))
        .filter((name) => !name.includes('/testing/') && !name.startsWith('application/ports/'))

      expect(writers.filter((name) => !(name in MAY_SEE_THE_REHEARSAL))).toEqual([])
    })

    it('reads the rehearsal’s rows by name only in the files of its own closed list', () => {
      const callers = sourcesUnder(join(SRC, 'application'))
        .concat(sourcesUnder(join(SRC, 'interface')), sourcesUnder(join(SRC, 'main')))
        .filter((file) => TEST_ROW_READERS.test(readFileSync(file, 'utf8')))
        .map((file) => relative(SRC, file).split('\\').join('/'))
        .filter((name) => !name.includes('/testing/'))

      expect(callers.filter((name) => !(name in MAY_READ_TEST_ROWS))).toEqual([])
      for (const name of Object.keys(MAY_READ_TEST_ROWS)) {
        expect(TEST_ROW_READERS.test(readFileSync(join(SRC, name), 'utf8')), name).toBe(true)
      }
    })

    it('names no file that does not exist, and none that no longer opts in, so the list cannot rot', () => {
      for (const name of Object.keys(MAY_SEE_THE_REHEARSAL)) {
        expect(() => statSync(join(SRC, name)), name).not.toThrow()
        expect(OPT_IN.test(readFileSync(join(SRC, name), 'utf8')), `${name} opts in`).toBe(true)
      }
    })
  })
})
