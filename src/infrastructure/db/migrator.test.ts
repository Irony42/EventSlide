import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FakeClock } from '../../application/testing/fakeClock'
import { closeDatabase, openDatabase, type Db } from './connection'
import { MigrationError, migrate, status, type Migration } from './migrator'
import { migrations } from './migrations'
import { BLOCKING_REUPLOAD_SQL, HOLDING_BYTES_SQL } from './clipJobStatusSql'
import { CLIP_JOB_STATUSES } from '../../domain/clips/clipJobStatus'
import { AUDIT_ACTOR_KINDS } from '../../domain/audit/auditActor'
import { AUDIT_SUBJECT_TYPES } from '../../domain/audit/auditSubjectType'
import { VOICE_STATES } from '../../domain/guestbook/guestbookVoiceState'
import { VOICE_FAILURES } from '../../domain/guestbook/voiceFailure'
import { VOICE_BLOCKING_RESEND_SQL, VOICE_IN_FLIGHT_SQL } from './guestbookVoiceSql'
import { DUE_VOICE_SQL } from './sqliteGuestbookVoiceRepository'
import { legacyBookOptions } from '../../domain/book/bookOptionsV2'
import type { EventLanguage } from '../../domain/events/eventLanguage'
import { bookOptionsSchema } from '../../application/schemas/bookSchemas'

const freshDb = (): Db => openDatabase({ path: ':memory:' })

/**
 * Records the order migrations ran in, in the database itself.
 *
 * A migration is a SQL string, so it cannot push to an array in the test's scope — and
 * that makes for a better test: what the migrator promises is that these statements
 * reached SQLite in id order, and `rowid` is the database's own record of it.
 */
const marks = (n: number): string =>
  `CREATE TABLE IF NOT EXISTS applied_order (n INTEGER); INSERT INTO applied_order (n) VALUES (${n})`

const orderApplied = (db: Db): number[] =>
  (db.prepare(`SELECT n FROM applied_order ORDER BY rowid`).all() as { n: number }[]).map(
    (row) => row.n,
  )

const tableNames = (db: Db): string[] =>
  (
    db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all() as {
      name: string
    }[]
  ).map((row) => row.name)

const indexNames = (db: Db): string[] =>
  (
    db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name`,
      )
      .all() as { name: string }[]
  ).map((row) => row.name)

describe('migrator', () => {
  it('applies every pending migration in id order', () => {
    const db = freshDb()
    const applied = migrate(db, [
      { id: 2, name: 'second', sql: marks(2) },
      { id: 1, name: 'first', sql: marks(1) },
    ])

    expect(orderApplied(db)).toEqual([1, 2])
    expect(applied).toEqual([1, 2])
    closeDatabase(db)
  })

  it('is idempotent: a second run applies nothing', () => {
    const db = freshDb()
    const list: Migration[] = [{ id: 1, name: 'once', sql: marks(1) }]

    migrate(db, list)
    const second = migrate(db, list)

    expect(orderApplied(db)).toEqual([1])
    expect(second).toEqual([])
    closeDatabase(db)
  })

  it('rolls the whole migration back when its body throws', () => {
    const db = freshDb()
    const failing: Migration[] = [
      {
        id: 1,
        name: 'half_applied',
        // A valid statement, then one SQLite refuses: the first must not survive the
        // second, which is the whole point of the per-migration transaction.
        sql: `CREATE TABLE should_not_survive (a TEXT); CREATE TABLE (`,
      },
    ]

    expect(() => migrate(db, failing)).toThrow(MigrationError)
    // The table created before the throw must be gone, and the ledger must not
    // record the migration — otherwise a retry would skip it and leave the schema
    // permanently half-built.
    expect(tableNames(db)).not.toContain('should_not_survive')
    expect(status(db, failing).pending.map((row) => row.id)).toEqual([1])
    closeDatabase(db)
  })

  it('keeps the migrations that ran before the one that failed, which an older build then refuses', () => {
    const db = freshDb()
    const fine: Migration = { id: 1, name: 'fine', sql: marks(1) }
    const breaks: Migration = { id: 2, name: 'breaks', sql: `CREATE TABLE (` }

    expect(() => migrate(db, [fine, breaks])).toThrow(/Migration 2 \(breaks\)/)

    // Each migration commits in a transaction of its own, so a failed upgrade is not a
    // clean rollback: migration 1 stays applied. docs/UPGRADING.md tells a host to go
    // back through the backup after one, and not by starting the old version, because a
    // build that does not know migration 1 refuses a ledger that holds it.
    expect(status(db, [fine, breaks]).applied.map((row) => row.id)).toEqual([1])
    expect(() => migrate(db, [])).toThrow(/newer version/)
    closeDatabase(db)
  })

  it('names the migration in the failure, and says what SQLite objected to', () => {
    const db = freshDb()
    const failing: Migration[] = [
      {
        id: 1,
        name: 'bad_syntax',
        sql: `CREATE TABLE (`,
      },
    ]

    // The operator runs this from a terminal during an upgrade. The id is what tells
    // them which migration to look at, and SQLite's own words are what tell them why.
    // Since a migration is SQL, the only thing that can raise here is the driver, and it
    // always raises an `Error` — so the `String(cause)` arm in the migrator is defensive
    // and not reachable through this surface.
    expect(() => migrate(db, failing)).toThrow(/Migration 1 \(bad_syntax\).*syntax error/s)
    closeDatabase(db)
  })

  it('refuses to run when an already-applied migration has been edited', () => {
    const db = freshDb()
    migrate(db, [{ id: 1, name: 'original', sql: `SELECT 1` }])

    // Same id and name, different body: exactly the mistake that silently diverges
    // the schema of an installation that already ran the first version.
    expect(() => migrate(db, [{ id: 1, name: 'original', sql: `SELECT 2` }])).toThrow(/append-only/)
    closeDatabase(db)
  })

  it('refuses to run against a database migrated by a newer build', () => {
    const db = freshDb()
    migrate(db, [
      { id: 1, name: 'known', sql: `SELECT 1` },
      { id: 2, name: 'from_the_future', sql: `SELECT 1` },
    ])

    expect(() => migrate(db, [{ id: 1, name: 'known', sql: `SELECT 1` }])).toThrow(/newer version/)
    closeDatabase(db)
  })

  it('rejects a duplicate migration id', () => {
    const db = freshDb()
    expect(() =>
      migrate(db, [
        { id: 1, name: 'a', sql: `SELECT 1` },
        { id: 1, name: 'b', sql: `SELECT 1` },
      ]),
    ).toThrow(/Duplicate migration id 1/)
    closeDatabase(db)
  })

  it.each([0, -1, 1.5])('rejects the invalid migration id %s', (id) => {
    const db = freshDb()
    expect(() => migrate(db, [{ id, name: 'bad', sql: `SELECT 1` }])).toThrow(/positive integer/)
    closeDatabase(db)
  })

  it('stamps each migration with the instant the clock gave it', () => {
    const db = freshDb()
    const clock = new FakeClock(new Date('2031-04-05T06:07:08.000Z'))
    const list: Migration[] = [
      { id: 1, name: 'one', sql: `SELECT 1` },
      { id: 2, name: 'two', sql: `SELECT 1` },
    ]

    migrate(db, [list[0]!], clock)
    clock.advance(1_000)
    migrate(db, list, clock)

    expect(status(db, list).applied.map((row) => row.appliedAt)).toEqual([
      '2031-04-05T06:07:08.000Z',
      '2031-04-05T06:07:09.000Z',
    ])
    closeDatabase(db)
  })

  it('stamps with the real clock when it is given none', () => {
    const db = freshDb()
    const list: Migration[] = [{ id: 1, name: 'one', sql: `SELECT 1` }]
    const before = Date.now()

    migrate(db, list)

    const stamped = Date.parse(status(db, list).applied[0]?.appliedAt ?? '')
    expect(stamped).toBeGreaterThanOrEqual(before)
    expect(stamped).toBeLessThanOrEqual(Date.now())
    closeDatabase(db)
  })

  it('reports applied and pending separately', () => {
    const db = freshDb()
    const list: Migration[] = [
      { id: 1, name: 'one', sql: `SELECT 1` },
      { id: 2, name: 'two', sql: `SELECT 1` },
    ]
    migrate(db, [list[0]!])

    const report = status(db, list)

    expect(report.applied.map((row) => row.name)).toEqual(['one'])
    expect(report.pending.map((row) => row.name)).toEqual(['two'])
    expect(report.applied[0]?.appliedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    closeDatabase(db)
  })

  describe('status of a database with no ledger table yet', () => {
    const list: Migration[] = [
      { id: 1, name: 'one', sql: `SELECT 1` },
      { id: 2, name: 'two', sql: `SELECT 1` },
    ]

    /** A real file: a database that exists, holds a table of its own and has never been migrated. */
    const withBareDatabase = (use: (path: string) => void): void => {
      const directory = mkdtempSync(join(tmpdir(), 'eventslide-ledger-'))
      try {
        const path = join(directory, 'bare.sqlite')
        const bare = openDatabase({ path })
        bare.exec('CREATE TABLE restored (id INTEGER)')
        closeDatabase(bare)
        use(path)
      } finally {
        rmSync(directory, { recursive: true, force: true })
      }
    }

    it('lists every migration as pending on a read-only connection', () => {
      withBareDatabase((path) => {
        const db = openDatabase({ path, readonly: true })
        try {
          expect(status(db, list)).toEqual({
            applied: [],
            pending: [
              { id: 1, name: 'one' },
              { id: 2, name: 'two' },
            ],
          })
        } finally {
          closeDatabase(db)
        }
      })
    })

    it('does not create the ledger table, even on a connection that could', () => {
      withBareDatabase((path) => {
        const db = openDatabase({ path })
        try {
          status(db, list)
          expect(tableNames(db)).not.toContain('schema_migrations')
        } finally {
          closeDatabase(db)
        }
      })
    })
  })
})

describe('the real schema', () => {
  it('creates every table the application needs', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(tableNames(db)).toEqual([
      'account_tokens',
      'album_book_drafts',
      'album_book_requests',
      'album_books',
      'audit_log',
      'audit_prune_gate',
      'channel_bindings',
      'channel_cursors',
      'channel_media_jobs',
      'client_members',
      'clients',
      'clip_jobs',
      'event_announcements',
      'event_challenges',
      'event_export_requests',
      'event_exports',
      'event_mail_notices',
      'event_memberships',
      'event_menus',
      'event_missions',
      'event_preparation',
      'event_purge_notices',
      'event_stats_counters',
      'event_wall_remote',
      'events',
      'guest_address_changes',
      'guest_households',
      'guest_invites',
      'guest_mail_notices',
      'guest_mail_throttle',
      'guest_recover_links',
      'guest_rsvp_contacts',
      'guest_rsvps',
      'guestbook_entries',
      'guestbook_voices',
      'guests',
      'highlight_reels',
      'host_announcement_deliveries',
      'host_announcements',
      'host_feedback',
      'host_feedback_asks',
      'host_feedback_mailed',
      'mail_daily_counts',
      'photos',
      'push_subscriptions',
      'reactions',
      'schema_migrations',
      'sessions',
      'share_links',
      'signup_origin_counts',
      'signup_requests',
      'signup_site_page_counts',
      'site_metrics_daily',
      'sqlite_sequence',
      'user_recovery_codes',
      'user_totp',
      'user_tours',
      'users',
    ])
    closeDatabase(db)
  })

  it('indexes every event-scoped query path', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(indexNames(db)).toEqual(
      expect.arrayContaining([
        'idx_account_tokens_digest',
        'idx_account_tokens_email',
        'idx_account_tokens_expires',
        'idx_audit_client',
        'idx_client_members_user',
        'idx_event_announcements_event_at',
        'idx_event_missions_event',
        'idx_event_missions_event_prompt',
        'idx_event_wall_remote_photo',
        'idx_events_client',
        'idx_events_join_code',
        'idx_events_slug',
        'idx_guestbook_event_status',
        'idx_guestbook_guest',
        'idx_guestbook_reviewed_by',
        'idx_guestbook_taken_down',
        'idx_guests_event_seen',
        'idx_photos_event_author',
        'idx_photos_event_mission',
        'idx_photos_event_hash',
        'idx_photos_event_status_created',
        'idx_reactions_guest_recent',
        'idx_reactions_unique',
        'idx_sessions_expires',
        'idx_share_links_current',
        'idx_share_links_event',
        'idx_share_links_token',
        'idx_users_email',
      ]),
    )
    closeDatabase(db)
  })

  /**
   * Foreign keys whose parent table no product code path deletes a row from, so that nothing
   * ever looks their children up by the key. **Empty since migration 014**: `users` was the one
   * entry, on the ground that an account is switched off and kept, and the operator now deletes one
   * (`deleteAccount`) and the sweep deletes a finalised client's (`finalizeOffboardedClients`), so every
   * foreign key that points at `users` is indexed. A parent goes back in here only with a sentence that
   * a test holds true, as `scripts/userDeletionScope.test.ts` did for this one.
   */
  const PARENTS_NEVER_DELETED = new Map<string, string>([])

  /** Every foreign key of the migrated schema, with the plan of the lookup a delete of its parent makes. */
  const foreignKeys = (db: Db): { child: string; column: string; parent: string; plan: string }[] =>
    tableNames(db).flatMap((table) =>
      (
        db.prepare(`PRAGMA foreign_key_list(${table})`).all() as { from: string; table: string }[]
      ).map((key) => ({
        child: table,
        column: key.from,
        parent: key.table,
        // What SQLite runs against the child when the parent row goes: an equality lookup on
        // the key column, whatever the ON DELETE action is.
        plan: (
          db
            .prepare(`EXPLAIN QUERY PLAN SELECT rowid FROM ${table} WHERE ${key.from} = ?`)
            .all('any') as { detail: string }[]
        )
          .map((row) => row.detail)
          .join(' | '),
      })),
    )

  const isSearchedByKey = (key: { column: string; plan: string }): boolean =>
    new RegExp(`^SEARCH \\S+ USING (COVERING )?INDEX \\S+ \\(${key.column}=\\?\\)`).test(key.plan)

  it('looks the children of a deleted row up through an index that leads with the key', () => {
    const db = freshDb()
    migrate(db, migrations)

    // Purging an event deletes its guests, and each guest then costs one lookup per child
    // table: an index that leads with another column makes that lookup a scan of the table
    // across every event (320 ms for one event on a box of 30; migration 013).
    const scanned = foreignKeys(db)
      .filter((key) => !PARENTS_NEVER_DELETED.has(key.parent) && !isSearchedByKey(key))
      .map((key) => `${key.child}.${key.column} -> ${key.parent}: ${key.plan}`)

    expect(scanned).toEqual([])
    closeDatabase(db)
  })

  it('keeps no parent on the never-deleted list once every one of its children is indexed', () => {
    const db = freshDb()
    migrate(db, migrations)

    const keys = foreignKeys(db)
    const stale = [...PARENTS_NEVER_DELETED.keys()].filter(
      (parent) => !keys.some((key) => key.parent === parent && !isSearchedByKey(key)),
    )

    expect(stale, 'remove these from PARENTS_NEVER_DELETED').toEqual([])
    closeDatabase(db)
  })

  it('enforces foreign keys on the connection, which is what makes the cascade real', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(() =>
      db
        .prepare(
          `INSERT INTO guests (id, event_id, joined_at, last_seen_at)
           VALUES ('g1', 'no-such-event', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
        )
        .run(),
    ).toThrow(/FOREIGN KEY/)
    closeDatabase(db)
  })
})

describe('migration 002, the scheduled opening and closing', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  /** An event as 001 alone could hold it: a start date for the dashboard, nothing more. */
  const seedPreSchedule = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at, starts_at, closed_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z',
                    '2026-06-20T17:00:00.000Z', NULL)`,
    ).run()
  }

  it('adds the two schedule columns and the notice column beside them', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'events')).toEqual(
      expect.arrayContaining(['scheduled_open_at', 'scheduled_close_at', 'schedule_discarded_at']),
    )
    closeDatabase(db)
  })

  it('indexes the sweep, which is the one query in the product not scoped to an event', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(indexNames(db)).toEqual(
      expect.arrayContaining(['idx_events_scheduled_open', 'idx_events_scheduled_close']),
    )
    closeDatabase(db)
  })

  it('keeps an event that existed before the schedule did, and leaves it unscheduled', () => {
    // The upgrade path, on somebody's wedding album. A `starts_at` this migration
    // deliberately does not touch must come through untouched, and the event must not
    // acquire a timer nobody asked for.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 2),
    )
    seedPreSchedule(db)

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT name, status, starts_at, scheduled_open_at, scheduled_close_at,
                  schedule_discarded_at
             FROM events WHERE id = 'e1'`,
        )
        .get(),
    ).toEqual({
      name: 'Camille & Sacha',
      status: 'live',
      starts_at: '2026-06-20T17:00:00.000Z',
      scheduled_open_at: null,
      scheduled_close_at: null,
      schedule_discarded_at: null,
    })
    closeDatabase(db)
  })
})

describe('migration 003, short video clips', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  /** One photograph, in an album as 002 alone could hold it: no clip columns anywhere. */
  const seedPreClips = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, joined_at, last_seen_at)
            VALUES ('g1', 'e1', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO photos (id, event_id, author_guest_id, status, content_hash, width, height,
                           byte_size, created_at)
            VALUES ('p1', 'e1', 'g1', 'published', '${'a'.repeat(64)}', 1200, 800, 90000,
                    '2026-06-20T21:05:00.000Z')`,
    ).run()
  }

  it('gives photos the three facet columns', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'photos')).toEqual(
      expect.arrayContaining(['media_kind', 'duration_ms', 'poster_hash']),
    )
    closeDatabase(db)
  })

  it('creates the queue as a table of its own, because a transcoding clip is not a photo', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(tableNames(db)).toContain('clip_jobs')
    closeDatabase(db)
  })

  it('pins the frozen status literals in the schema to the predicates that define them', () => {
    // **One rule, three spellings, and only two of them can move.** The live queries are
    // rendered from `holdsStagedBytes` and `blocksReupload` (`clipJobStatusSql.ts`); the
    // migration's `CHECK` and partial indexes are append-only and carry frozen literals.
    // A sixth status added to the domain and to one predicate would otherwise be counted
    // by the quota and rejected by the CHECK, or blocked by the unique index and
    // invisible to the dedupe — and nothing would say so until a venue.
    //
    // Each object is read **separately**. Concatenating them and asking whether a status
    // appeared anywhere passed a schema whose index knew a status its `CHECK` did not,
    // which is the likeliest drift of the three: adding a status to a partial index is a
    // DROP/CREATE in a new migration, while changing a `CHECK` in SQLite needs a table
    // rebuild. The symptom would have been every write of such a row failing with
    // "CHECK constraint failed" at a venue, with this suite green.
    const db = freshDb()
    migrate(db, migrations)

    const ddlOf = (name: string): string => {
      const row = db
        .prepare<[string], { readonly sql: string }>(`SELECT sql FROM sqlite_master WHERE name = ?`)
        .get(name)
      if (row === undefined) throw new Error(`no schema object named ${name}`)
      return row.sql
    }

    // The status `CHECK` on the table itself, and nothing else in the DDL.
    const check = /CHECK \(status IN \(([^)]*)\)\)/.exec(ddlOf('clip_jobs'))
    expect(check).not.toBeNull()
    const admitted = (check?.[1] ?? '')
      .split(',')
      .map((part) => part.trim().replaceAll("'", ''))
      .filter((part) => part.length > 0)
      .sort()

    // Both directions: every status the domain has is admitted, and the column admits
    // nothing the domain has never heard of.
    expect(admitted).toEqual([...CLIP_JOB_STATUSES].sort())

    // The two partial indexes carry exactly the two predicates' sets, each asserted
    // against its own object.
    expect(ddlOf('idx_clip_jobs_event_source')).toContain(
      `WHERE status IN (${BLOCKING_REUPLOAD_SQL})`,
    )
    expect(ddlOf('idx_clip_jobs_active')).toContain(`WHERE status IN (${HOLDING_BYTES_SQL})`)
    closeDatabase(db)
  })

  it('creates every index the queue’s queries are written against', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(indexNames(db)).toEqual(
      expect.arrayContaining([
        'idx_clip_jobs_event_source',
        'idx_clip_jobs_due',
        'idx_clip_jobs_active',
        'idx_clip_jobs_running',
        'idx_clip_jobs_event_created',
        'idx_photos_event_poster',
      ]),
    )
    closeDatabase(db)
  })

  it('plans every queue query against an index rather than a table scan', () => {
    // Existence is not the property that matters — **use** is. An index the planner
    // declines to take is a row in `sqlite_master` and a full scan of every clip the
    // venue has ever accepted. That is exactly what happened when recovery was asked to
    // borrow the `status IN (...)` partial index: `SCAN clip_jobs`, plus a temp B-tree
    // for the ORDER BY, at every boot. So each of the five queries below is asserted by
    // its plan, in the shape the repository actually writes it.
    const db = freshDb()
    migrate(db, migrations)

    const planOf = (sql: string): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
        .map((row) => row.detail)
        .join('; ')

    // The retry on venue Wi-Fi. The status filter is in the query because the index is
    // partial: SQLite takes a partial index only when the query's WHERE implies the
    // index's, so dropping those three statuses here would silently turn this back into
    // a scan of every clip the venue has ever accepted.
    expect(
      planOf(
        `SELECT id FROM clip_jobs
          WHERE event_id = 'e1' AND source_hash = 'x'
            AND status IN ('reserved', 'queued', 'running', 'done')`,
      ),
    ).toContain('idx_clip_jobs_event_source')

    // And the shape that must **not** be written: the same query with the status filter
    // dropped. SQLite takes a partial index only when the query's WHERE implies the
    // index's, so this one cannot seek the digest at all — it falls back to the
    // event_id-led index and walks every clip that event has ever accepted. Asserting the
    // negative is what catches the next caller who writes it that way.
    expect(
      planOf(`SELECT id FROM clip_jobs WHERE event_id = 'e1' AND source_hash = 'x'`),
    ).not.toContain('idx_clip_jobs_event_source')

    // The worker asking what is due.
    expect(
      planOf(
        `SELECT id FROM clip_jobs
          WHERE status = 'queued' AND not_before <= '2026-06-20T21:00:00.000Z'
          ORDER BY not_before ASC, created_at ASC, id ASC
          LIMIT 1`,
      ),
    ).toContain('idx_clip_jobs_due')

    // The operator's server monitor (spec 44, migration 051): the clips that ended in the last day.
    expect(
      planOf(
        `SELECT COUNT(*) FROM clip_jobs
          WHERE status IN ('done', 'failed') AND updated_at >= '2026-06-20T21:00:00.000Z'`,
      ),
    ).toContain('idx_clip_jobs_ended')

    // Spec 44's instance statistics read photos by instant across every event.
    expect(
      planOf(`SELECT COUNT(*) FROM photos WHERE created_at >= '2026-06-20T21:00:00.000Z'`),
    ).toContain('idx_photos_created_at')

    // Backpressure, on a guest's upload.
    expect(
      planOf(`SELECT COUNT(*) FROM clip_jobs WHERE status IN ('reserved', 'queued', 'running')`),
    ).toContain('idx_clip_jobs_active')

    // The quota's half over the queue, on the same request.
    expect(
      planOf(
        `SELECT SUM(source_byte_size) FROM clip_jobs
          WHERE event_id = 'e1' AND status IN ('reserved', 'queued', 'running')`,
      ),
    ).toContain('idx_clip_jobs_active')

    // "Who else names these bytes?", on every photo delete and every object the media
    // sweep considers. Two seeks rather than one `OR`, because SQLite will not take two
    // different indexes for an `OR` across two columns — it scanned the whole album.
    const referencing = planOf(
      `SELECT id FROM photos WHERE event_id = 'e1' AND content_hash = 'x'
        UNION
       SELECT id FROM photos WHERE event_id = 'e1' AND poster_hash = 'x'`,
    )
    expect(referencing).toContain('idx_photos_event_hash')
    expect(referencing).toContain('idx_photos_event_poster')
    expect(referencing).not.toContain('SCAN photos')

    // Crash recovery, at every boot. The ordering comes from the index rather than from
    // a temp B-tree, which is what `created_at` is doing in it.
    const recovery = planOf(
      `SELECT id FROM clip_jobs WHERE status = 'running' ORDER BY created_at ASC`,
    )
    expect(recovery).toContain('idx_clip_jobs_running')
    expect(recovery).not.toContain('TEMP B-TREE')
    expect(recovery).not.toContain('SCAN clip_jobs')
    closeDatabase(db)
  })

  it('refuses a queue row that names neither a guest nor a host', () => {
    // The same one-author rule `photos` carries. A job with no author is a job whose
    // clip nobody can be told about, and whose deletion follows nobody's erasure.
    const db = freshDb()
    migrate(db, migrations)
    seedPreClips(db)

    expect(() =>
      db
        .prepare(
          `INSERT INTO clip_jobs (id, event_id, photo_id, status, source_hash, source_byte_size,
                                  attempts, created_at, updated_at, not_before)
                VALUES ('c1', 'e1', 'p9', 'queued', '${'b'.repeat(64)}', 100, 0,
                        '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z',
                        '2026-06-20T21:00:00.000Z')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed: clip_jobs_one_author/)
    closeDatabase(db)
  })

  it('keeps a photograph that existed before clips did, and calls it a photograph', () => {
    // The upgrade path, on somebody's wedding album. `media_kind` has to arrive as
    // `'photo'` on every existing row with no backfill, or the mapper refuses a row that
    // carries half a clip facet and the album stops loading.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 3),
    )
    seedPreClips(db)

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT status, byte_size, media_kind, duration_ms, poster_hash
             FROM photos WHERE id = 'p1'`,
        )
        .get(),
    ).toEqual({
      status: 'published',
      byte_size: 90000,
      media_kind: 'photo',
      duration_ms: null,
      poster_hash: null,
    })
    closeDatabase(db)
  })
})

describe('migration 004, the site-level role', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  const siteRoles = (db: Db): { id: string; site_role: string }[] =>
    db.prepare(`SELECT id, site_role FROM users ORDER BY id`).all() as {
      id: string
      site_role: string
    }[]

  /**
   * A box that has been running since before any of this existed: the account the
   * bootstrap created, and a second one it invited afterwards.
   *
   * The insert order is deliberately the reverse of the creation order, because the
   * backfill must pick the oldest account rather than the first row SQLite happens to
   * return.
   */
  const seedPreSiteRole = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u-invited', 'lea@example.test', 'hash:y', '2026-06-20T11:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at, last_login_at,
                          must_change_password)
            VALUES ('u-bootstrap', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z',
                    '2026-06-20T10:00:00.000Z', 1)`,
    ).run()
  }

  it('adds the column, and an account created before it arrives as an ordinary one', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'users')).toEqual(expect.arrayContaining(['site_role']))
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u9', 'neuf@example.test', 'hash:z', '2026-06-20T09:00:00.000Z')`,
    ).run()

    expect(siteRoles(db)).toEqual([{ id: 'u9', site_role: 'none' }])
    closeDatabase(db)
  })

  it('refuses a site role the domain does not have, in the database rather than only in code', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() =>
      db
        .prepare(
          `INSERT INTO users (id, email, password_hash, created_at, site_role)
                VALUES ('u9', 'neuf@example.test', 'hash:z', '2026-06-20T09:00:00.000Z', 'admin')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('makes the oldest account the operator, and leaves every other account alone', () => {
    // The upgrade path, on a box that has been running weddings for a year. The oldest
    // account is the one `bootstrapOwner` created — it only ever runs against an empty
    // table — and the invited moderator beside it must gain nothing.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 4),
    )
    seedPreSiteRole(db)

    migrate(db, migrations)

    expect(siteRoles(db)).toEqual([
      { id: 'u-bootstrap', site_role: 'operator' },
      { id: 'u-invited', site_role: 'none' },
    ])
    closeDatabase(db)
  })

  it('keeps every other field of the account it promotes', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 4),
    )
    seedPreSiteRole(db)

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT email, password_hash, created_at, last_login_at, must_change_password,
                  disabled_at
             FROM users WHERE id = 'u-bootstrap'`,
        )
        .get(),
    ).toEqual({
      email: 'hote@example.test',
      password_hash: 'hash:x',
      created_at: '2026-06-20T09:00:00.000Z',
      last_login_at: '2026-06-20T10:00:00.000Z',
      must_change_password: 1,
      disabled_at: null,
    })
    closeDatabase(db)
  })

  it('promotes nobody when the first account is switched off, rather than the next one along', () => {
    // The scenario this exists for: a photographer hands the studio over, the successor
    // switches the founder's login off rather than deleting it (`events.owner_id` is ON
    // DELETE RESTRICT), and the box is then upgraded. Walking past the disabled row to
    // "the oldest account that is not disabled" does not find the installer — it finds
    // whoever was invited first, which on a box that has run weddings for a year is a
    // bride who moderated one evening two summers ago.
    //
    // So the migration promotes the genuinely first account, or nobody. A box with no
    // operator loses nothing today: `requireOperator` is mounted on no production route,
    // and §10.4 — the first item that needs one — is also the item that ships a way to
    // appoint one. A box with the *wrong* operator is a grant nothing can revoke, made
    // invisibly at upgrade time, that every later item of section 10 builds on.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 4),
    )
    seedPreSiteRole(db)
    db.prepare(
      `UPDATE users SET disabled_at = '2026-06-21T09:00:00.000Z' WHERE id = 'u-bootstrap'`,
    ).run()

    migrate(db, migrations)

    expect(siteRoles(db)).toEqual([
      { id: 'u-bootstrap', site_role: 'none' },
      { id: 'u-invited', site_role: 'none' },
    ])
    closeDatabase(db)
  })

  it('promotes nobody on a box where every account is switched off', () => {
    // The same rule read from the other end, and a rule the comment stated with nothing
    // asserting it. An entirely disabled box comes out of the upgrade exactly as it went
    // in.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 4),
    )
    seedPreSiteRole(db)
    db.prepare(`UPDATE users SET disabled_at = '2026-06-21T09:00:00.000Z'`).run()

    migrate(db, migrations)

    expect(siteRoles(db)).toEqual([
      { id: 'u-bootstrap', site_role: 'none' },
      { id: 'u-invited', site_role: 'none' },
    ])
    closeDatabase(db)
  })

  it('picks one account deterministically when two share a creation instant', () => {
    // A restored or seeded database can hold two accounts stamped the same second, and a
    // migration that then depends on SQLite's row order promotes a different account on
    // two machines from the same backup. The tie-break on `id` is what makes the answer
    // the same one twice, and it is a rule with no guard if nothing asserts it.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 4),
    )
    for (const id of ['u-b', 'u-a']) {
      db.prepare<[string, string]>(
        `INSERT INTO users (id, email, password_hash, created_at)
              VALUES (?, ?, 'hash:x', '2026-06-20T09:00:00.000Z')`,
      ).run(id, `${id}@example.test`)
    }

    migrate(db, migrations)

    expect(siteRoles(db)).toEqual([
      { id: 'u-a', site_role: 'operator' },
      { id: 'u-b', site_role: 'none' },
    ])
    closeDatabase(db)
  })

  it('promotes nobody on a fresh install, where first-run bootstrap creates the operator', () => {
    const db = freshDb()

    migrate(db, migrations)

    expect(siteRoles(db)).toEqual([])
    closeDatabase(db)
  })
})

describe('migration 005, photo missions', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  const tableNames = (db: Db): string[] =>
    (
      db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as {
        name: string
      }[]
    ).map((row) => row.name)

  const AT = '2026-06-20T21:00:00.000Z'

  /** One album as 004 alone could hold it: no missions table, no tag on a photograph. */
  const seedPreMissions = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, joined_at, last_seen_at)
            VALUES ('g1', 'e1', '${AT}', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO photos (id, event_id, author_guest_id, status, content_hash, width, height,
                           byte_size, created_at)
            VALUES ('p1', 'e1', 'g1', 'published', '${'a'.repeat(64)}', 1200, 800, 90000,
                    '2026-06-20T21:05:00.000Z')`,
    ).run()
  }

  const insertMission = (db: Db, id: string, prompt: string, scope = 'guest'): void => {
    db.prepare<[string, string, string]>(
      `INSERT INTO event_missions (id, event_id, prompt, scope, created_at)
            VALUES (?, 'e1', ?, ?, '${AT}')`,
    ).run(id, prompt, scope)
  }

  it('creates the missions table and gives photos the one nullable tag', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(tableNames(db)).toContain('event_missions')
    expect(columnNames(db, 'event_missions')).toEqual([
      'id',
      'event_id',
      'prompt',
      'scope',
      'created_at',
    ])
    expect(columnNames(db, 'photos')).toEqual(expect.arrayContaining(['mission_id']))
    closeDatabase(db)
  })

  it('stores no completion at all, because it is derived from the photographs', () => {
    // The schema-level guard for the decision in `domain/missions/missionProgress.ts`. A
    // column here would need unsetting from five places, and the first one anybody
    // forgot would leave a wall saying "fait" over a photograph just taken down.
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'event_missions')).not.toContain('completed_at')
    expect(columnNames(db, 'event_missions')).not.toContain('completed_by')
    closeDatabase(db)
  })

  it('refuses a scope the domain does not have, in the database rather than only in code', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)

    expect(() => insertMission(db, 'm1', 'un selfie', 'room')).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('refuses the same prompt twice in one event, so a double-tapped form is one row', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)
    insertMission(db, 'm1', 'un selfie avec les maries')

    expect(() => insertMission(db, 'm2', 'un selfie avec les maries')).toThrow(/UNIQUE constraint/)
    closeDatabase(db)
  })

  it('lets two events each ask for the same thing', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e2', 'u1', 'Gala', 'gala', 'ZZZ999', 'live', '{}', 1000, '${AT}')`,
    ).run()
    insertMission(db, 'm1', 'un selfie avec les maries')

    expect(() =>
      db
        .prepare(
          `INSERT INTO event_missions (id, event_id, prompt, scope, created_at)
                VALUES ('m2', 'e2', 'un selfie avec les maries', 'guest', '${AT}')`,
        )
        .run(),
    ).not.toThrow()
    closeDatabase(db)
  })

  it('takes the missions with the event when the event is purged', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)
    insertMission(db, 'm1', 'un selfie avec les maries')

    db.prepare(`DELETE FROM events WHERE id = 'e1'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_missions`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('unfiles a photograph when its mission is deleted, and keeps the photograph', () => {
    // `SET NULL`, never `CASCADE`. A host removing a mistyped prompt has not asked for
    // the photographs filed under it to leave the album, and `CASCADE` there would put a
    // data-loss operation one keystroke away from a typo fix.
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)
    insertMission(db, 'm1', 'un selfie avec les maries')
    db.prepare(`UPDATE photos SET mission_id = 'm1' WHERE id = 'p1'`).run()

    db.prepare(`DELETE FROM event_missions WHERE id = 'm1'`).run()

    expect(db.prepare(`SELECT id, mission_id FROM photos WHERE id = 'p1'`).get()).toEqual({
      id: 'p1',
      mission_id: null,
    })
    closeDatabase(db)
  })

  it('refuses a tag naming a mission that does not exist', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreMissions(db)

    expect(() =>
      db.prepare(`UPDATE photos SET mission_id = 'ghost' WHERE id = 'p1'`).run(),
    ).toThrow(/FOREIGN KEY constraint failed/)
    closeDatabase(db)
  })

  it('answers the counting query from the index alone, without touching the album', () => {
    // The one query that reads `mission_id`, and it runs on every wall refresh for eight
    // hours. Covering and partial: `status` filters it, `author_guest_id` makes the
    // DISTINCT possible, and the index is the size of the tagged photographs rather than
    // of the evening.
    const db = freshDb()
    migrate(db, migrations)
    const planOf = (sql: string): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
        .map((row) => row.detail)
        .join('; ')

    const plan = planOf(
      `SELECT mission_id, COUNT(*) AS n, COUNT(DISTINCT author_guest_id) AS guests
         FROM photos
        WHERE event_id = 'e1' AND mission_id IS NOT NULL AND status = 'published'
        GROUP BY mission_id`,
    )

    expect(plan).toContain('idx_photos_event_mission')
    expect(plan).not.toContain('SCAN photos')
    closeDatabase(db)
  })

  it('keeps a photograph that existed before missions did, and files it under nothing', () => {
    // The upgrade path, on somebody's wedding album. The column has to arrive as NULL on
    // every existing row with no backfill and no table rebuild.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 5),
    )
    seedPreMissions(db)

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT status, byte_size, mission_id FROM photos WHERE id = 'p1'`).get(),
    ).toEqual({ status: 'published', byte_size: 90000, mission_id: null })
    closeDatabase(db)
  })
})

describe('migration 006, the privacy notice a guest acknowledged', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  const AT = '2026-06-20T21:00:00.000Z'

  /** One guest as 005 alone could hold them: joined, named, never shown a notice. */
  const seedPreNotice = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at)
            VALUES ('g1', 'e1', 'Léa', '${AT}', '${AT}')`,
    ).run()
  }

  const insertGuest = (db: Db, revision: string | null, at: string | null): void => {
    db.prepare<[string | null, string | null]>(
      `INSERT INTO guests (id, event_id, joined_at, last_seen_at, notice_revision,
                           notice_acknowledged_at)
            VALUES ('g2', 'e1', '${AT}', '${AT}', ?, ?)`,
    ).run(revision, at)
  }

  it('gives guests the revision they acknowledged and the instant they did', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'guests')).toEqual(
      expect.arrayContaining(['notice_revision', 'notice_acknowledged_at']),
    )
    closeDatabase(db)
  })

  it('refuses a revision with no instant, in the database rather than only in code', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreNotice(db)

    expect(() => insertGuest(db, 'publication=afterReview', null)).toThrow(
      /CHECK constraint failed/,
    )
    closeDatabase(db)
  })

  it('refuses an instant with no revision, which would date a notice without saying which', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedPreNotice(db)

    expect(() => insertGuest(db, null, AT)).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('keeps a guest who joined before notices existed, and records them as never having read one', () => {
    // The upgrade path, mid-evening. No backfill: that guest was never shown a notice,
    // and inventing an acknowledgement for them would claim they were told something
    // they were not. They are asked once, before their next upload.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 6),
    )
    seedPreNotice(db)

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT display_name, joined_at, notice_revision, notice_acknowledged_at
             FROM guests WHERE id = 'g1'`,
        )
        .get(),
    ).toEqual({
      display_name: 'Léa',
      joined_at: AT,
      notice_revision: null,
      notice_acknowledged_at: null,
    })
    closeDatabase(db)
  })
})

describe('migration 007, shared gallery links', () => {
  const AT = '2026-06-21T10:00:00.000Z'
  const LATER = '2026-07-21T10:00:00.000Z'

  const columnNames = (db: Db): string[] =>
    (db.prepare(`PRAGMA table_info(share_links)`).all() as { name: string }[]).map(
      (row) => row.name,
    )

  /** An album as 006 alone could hold it: an event, its owner, one published photograph. */
  const seedBeforeLinks = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'closed',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO photos (id, event_id, author_user_id, status, content_hash, width, height,
                           byte_size, created_at)
            VALUES ('p1', 'e1', 'u1', 'published', '${'a'.repeat(64)}', 1200, 800, 90000,
                    '2026-06-20T21:05:00.000Z')`,
    ).run()
  }

  const insertLink = (
    db: Db,
    id: string,
    digest: string,
    revokedAt: string | null = null,
  ): void => {
    db.prepare<[string, string, string | null]>(
      `INSERT INTO share_links (id, event_id, token_digest, created_by, created_at, expires_at,
                                revoked_at)
            VALUES (?, 'e1', ?, 'u1', '${AT}', '${LATER}', ?)`,
    ).run(id, digest, revokedAt)
  }

  it('creates the table, with a digest column and no column for the token itself', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db)).toEqual([
      'id',
      'event_id',
      'token_digest',
      'password_hash',
      'created_by',
      'created_at',
      'expires_at',
      'revoked_at',
    ])
    closeDatabase(db)
  })

  it('holds one current link per event in the database, not only in code', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeLinks(db)
    insertLink(db, 'l1', 'b'.repeat(64))

    expect(() => insertLink(db, 'l2', 'c'.repeat(64))).toThrow(/UNIQUE constraint/)
    closeDatabase(db)
  })

  it('keeps revoked links beside the current one', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeLinks(db)
    insertLink(db, 'l1', 'b'.repeat(64), AT)

    expect(() => insertLink(db, 'l2', 'c'.repeat(64))).not.toThrow()
    closeDatabase(db)
  })

  it('refuses two links answering to one token', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeLinks(db)
    insertLink(db, 'l1', 'b'.repeat(64), AT)

    expect(() => insertLink(db, 'l2', 'b'.repeat(64))).toThrow(/UNIQUE constraint/)
    closeDatabase(db)
  })

  it('takes the links with their creator when the account is deleted', () => {
    // A link is the creator's authority, handed out; with nobody behind it, it grants
    // nothing and should not survive as a row.
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeLinks(db)
    insertLink(db, 'l1', 'b'.repeat(64))
    db.prepare(`DELETE FROM photos`).run()
    db.prepare(`DELETE FROM events`).run()

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM share_links`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('answers the token lookup from its index', () => {
    const db = freshDb()
    migrate(db, migrations)

    const plan = (
      db.prepare(`EXPLAIN QUERY PLAN SELECT * FROM share_links WHERE token_digest = 'x'`).all() as {
        detail: string
      }[]
    )
      .map((row) => row.detail)
      .join('; ')

    expect(plan).toContain('idx_share_links_token')
    closeDatabase(db)
  })

  it('keeps an album that existed before links did, and gives it none', () => {
    // The upgrade path, on somebody's wedding album: a new table and nothing touched.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 6),
    )
    seedBeforeLinks(db)

    migrate(db, migrations)

    expect(db.prepare(`SELECT status, byte_size FROM photos WHERE id = 'p1'`).get()).toEqual({
      status: 'published',
      byte_size: 90000,
    })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM share_links`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 008, clients', () => {
  const AT = '2026-06-20T21:00:00.000Z'

  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  /** An album as 007 alone could hold it: one host, one event, no client in sight. */
  const seedBeforeClients = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '${AT}')`,
    ).run()
  }

  const insertClient = (
    db: Db,
    id: string,
    overrides: Partial<{
      name: string
      maxEvents: number | null
      maxRetentionDays: number | null
      maxLiveDays: number | null
      clipsAllowed: number
      liveAllowed: number
      locale: string
    }> = {},
  ): void => {
    db.prepare<
      [string, string, number | null, number | null, number | null, number, number, string]
    >(
      `INSERT INTO clients (id, name, created_at, max_events, max_retention_days, max_live_days,
                            clips_allowed, live_allowed, locale)
            VALUES (?, ?, '${AT}', ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      overrides.name ?? 'Atelier Photo Camille',
      overrides.maxEvents ?? null,
      overrides.maxRetentionDays ?? null,
      overrides.maxLiveDays ?? null,
      overrides.clipsAllowed ?? 1,
      overrides.liveAllowed ?? 1,
      overrides.locale ?? 'fr',
    )
  }

  it('creates the clients table with the full D-05 catalogue', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'clients')).toEqual([
      'id',
      'name',
      'contact_email',
      'created_at',
      'suspended_at',
      'purge_after',
      'max_events',
      'max_total_bytes',
      'max_event_quota_bytes',
      'max_retention_days',
      'retention_cap_since',
      'clips_allowed',
      'live_allowed',
      'max_live_days',
      'max_events_per_period',
      'period_started_at',
      'events_created_in_period',
      'locale',
      'books_allowed',
      'channels_allowed',
      'mail_locale',
    ])
    closeDatabase(db)
  })

  it('creates the client_members roster', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'client_members')).toEqual([
      'client_id',
      'user_id',
      'role',
      'granted_at',
    ])
    closeDatabase(db)
  })

  it('gives events a nullable client and the instant it first opened', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'events')).toEqual(expect.arrayContaining(['client_id', 'opened_at']))
    closeDatabase(db)
  })

  it('defaults clips_allowed and live_allowed to true, and locale to fr', () => {
    const db = freshDb()
    migrate(db, migrations)
    db.prepare(
      `INSERT INTO clients (id, name, created_at) VALUES ('c1', 'Studio Jean', '${AT}')`,
    ).run()

    expect(
      db.prepare(`SELECT clips_allowed, live_allowed, locale FROM clients WHERE id = 'c1'`).get(),
    ).toEqual({ clips_allowed: 1, live_allowed: 1, locale: 'fr' })
    closeDatabase(db)
  })

  it('refuses a name one character past the catalogue CHECK', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => insertClient(db, 'c1', { name: 'x'.repeat(201) })).toThrow(
      /CHECK constraint failed/,
    )
    closeDatabase(db)
  })

  it('refuses an empty name', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => insertClient(db, 'c1', { name: '' })).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('accepts a name at either edge of the catalogue CHECK', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => insertClient(db, 'c1', { name: 'x' })).not.toThrow()
    expect(() => insertClient(db, 'c2', { name: 'x'.repeat(200) })).not.toThrow()
    closeDatabase(db)
  })

  it.each([
    { column: 'max_events', value: 0 },
    { column: 'max_total_bytes', value: 0 },
    { column: 'max_event_quota_bytes', value: 0 },
    { column: 'max_events_per_period', value: 0 },
  ])('refuses a zero $column, matching ClientCeilings’ own bound', ({ column, value }) => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() =>
      db
        .prepare(
          `INSERT INTO clients (id, name, created_at, ${column}) VALUES ('c1', 'x', '${AT}', ?)`,
        )
        .run(value),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it.each([
    { column: 'max_retention_days', value: 0 },
    { column: 'max_retention_days', value: 3651 },
    { column: 'max_live_days', value: 0 },
    { column: 'max_live_days', value: 366 },
  ])('refuses a $column of $value, one past ClientCeilings’ own bound', ({ column, value }) => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() =>
      db
        .prepare(
          `INSERT INTO clients (id, name, created_at, ${column}) VALUES ('c1', 'x', '${AT}', ?)`,
        )
        .run(value),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it.each([
    { column: 'clips_allowed', value: 2 },
    { column: 'clips_allowed', value: -1 },
    { column: 'live_allowed', value: 2 },
    { column: 'live_allowed', value: -1 },
    // The only database guard behind "the counter never decreases": it cannot go negative.
    { column: 'events_created_in_period', value: -1 },
  ])('refuses a $column of $value', ({ column, value }) => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() =>
      db
        .prepare(
          `INSERT INTO clients (id, name, created_at, ${column}) VALUES ('c1', 'x', '${AT}', ?)`,
        )
        .run(value),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('accepts max_retention_days and max_live_days at either edge of ClientCeilings’ own bound', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => insertClient(db, 'c1', { maxRetentionDays: 1, maxLiveDays: 1 })).not.toThrow()
    expect(() => insertClient(db, 'c2', { maxRetentionDays: 3650, maxLiveDays: 365 })).not.toThrow()
    closeDatabase(db)
  })

  it('refuses a locale the catalogue does not have, in the database rather than only in code', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => insertClient(db, 'c1', { locale: 'pt' })).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('refuses a client_members role the domain does not have', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeClients(db)
    insertClient(db, 'c1')

    expect(() =>
      db
        .prepare(
          `INSERT INTO client_members (client_id, user_id, role, granted_at)
                VALUES ('c1', 'u1', 'admin', '${AT}')`,
        )
        .run(),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('refuses an event naming a client that does not exist', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeClients(db)

    expect(() => db.prepare(`UPDATE events SET client_id = 'ghost' WHERE id = 'e1'`).run()).toThrow(
      /FOREIGN KEY constraint failed/,
    )
    closeDatabase(db)
  })

  it('refuses deleting a client that still owns an event (RESTRICT)', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeClients(db)
    insertClient(db, 'c1')
    db.prepare(`UPDATE events SET client_id = 'c1' WHERE id = 'e1'`).run()

    expect(() => db.prepare(`DELETE FROM clients WHERE id = 'c1'`).run()).toThrow(
      /FOREIGN KEY constraint failed/,
    )
    closeDatabase(db)
  })

  it('deletes a client with no event straight away', () => {
    const db = freshDb()
    migrate(db, migrations)
    insertClient(db, 'c1')

    expect(() => db.prepare(`DELETE FROM clients WHERE id = 'c1'`).run()).not.toThrow()
    closeDatabase(db)
  })

  it('takes the client_members roster with the client when the client is deleted', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeClients(db)
    insertClient(db, 'c1')
    db.prepare(
      `INSERT INTO client_members (client_id, user_id, role, granted_at)
            VALUES ('c1', 'u1', 'owner', '${AT}')`,
    ).run()

    db.prepare(`DELETE FROM clients WHERE id = 'c1'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM client_members`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('takes a membership with the account when the account is deleted, leaving the client itself', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeClients(db)
    insertClient(db, 'c1')
    // Not e1's owner: events.owner_id is its own ON DELETE RESTRICT, and this test is
    // about client_members' cascade, not that pre-existing one.
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u2', 'moderatrice@example.test', 'hash:y', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO client_members (client_id, user_id, role, granted_at)
            VALUES ('c1', 'u2', 'owner', '${AT}')`,
    ).run()

    db.prepare(`DELETE FROM users WHERE id = 'u2'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM client_members`).get()).toEqual({ n: 0 })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM clients`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it('answers "which clients is this user part of" from its own index', () => {
    const db = freshDb()
    migrate(db, migrations)

    const plan = (
      db.prepare(`EXPLAIN QUERY PLAN SELECT * FROM client_members WHERE user_id = 'u1'`).all() as {
        detail: string
      }[]
    )
      .map((row) => row.detail)
      .join('; ')

    expect(plan).toContain('idx_client_members_user')
    closeDatabase(db)
  })

  it('answers "which events belong to this client" from its own index', () => {
    const db = freshDb()
    migrate(db, migrations)

    const plan = (
      db.prepare(`EXPLAIN QUERY PLAN SELECT * FROM events WHERE client_id = 'c1'`).all() as {
        detail: string
      }[]
    )
      .map((row) => row.detail)
      .join('; ')

    expect(plan).toContain('idx_events_client')
    closeDatabase(db)
  })

  it('keeps an event that existed before clients did, and gives it none', () => {
    // The upgrade path, on somebody's wedding album: two new tables and two new nullable
    // columns on events, and the existing row touched by neither.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 8),
    )
    seedBeforeClients(db)

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT name, status, client_id, opened_at FROM events WHERE id = 'e1'`).get(),
    ).toEqual({
      name: 'Camille & Sacha',
      status: 'live',
      client_id: null,
      opened_at: null,
    })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM clients`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 009, the append-only audit log', () => {
  const AT = '2026-06-20T21:00:00.000Z'
  const LONG_AGO = '2001-01-01T00:00:00.000Z'

  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  /** A box as 008 alone could hold it: two accounts, an event, one client. */
  const seedBeforeAudit = (db: Db): void => {
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES (?, ?, 'hash:x', '${AT}')`,
    )
    insertUser.run('u1', 'operateur@example.test')
    insertUser.run('u2', 'hote@example.test')
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u2', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO clients (id, name, created_at) VALUES ('c1', 'Atelier Photo Camille', '${AT}')`,
    ).run()
  }

  interface EntryRow {
    at?: string
    actorUserId?: string | null
    actorKind?: string
    actorLabel?: string | null
    action?: string
    subjectType?: string
    subjectId?: string
    clientId?: string | null
    details?: string
  }

  /** Inserts one row, defaulting everything the test is not about. Returns its seq. */
  const insertEntry = (db: Db, row: EntryRow = {}): number =>
    Number(
      db
        .prepare(
          `INSERT INTO audit_log (at, actor_user_id, actor_kind, actor_label, action, subject_type,
                                  subject_id, client_id, details)
                VALUES (@at, @actorUserId, @actorKind, @actorLabel, @action, @subjectType,
                        @subjectId, @clientId, @details)`,
        )
        .run({
          at: row.at ?? AT,
          actorUserId: row.actorUserId === undefined ? 'u1' : row.actorUserId,
          actorKind: row.actorKind ?? 'operator',
          actorLabel: row.actorLabel ?? null,
          action: row.action ?? 'client.ceilingsChanged',
          subjectType: row.subjectType ?? 'client',
          subjectId: row.subjectId ?? 'c1',
          clientId: row.clientId === undefined ? 'c1' : row.clientId,
          details: row.details ?? '{"before":{},"after":{}}',
        }).lastInsertRowid,
    )

  const migrated = (): Db => {
    const db = freshDb()
    migrate(db, migrations)
    seedBeforeAudit(db)
    return db
  }

  const gate = (db: Db): { id: number; open: number }[] =>
    db.prepare(`SELECT id, open FROM audit_prune_gate`).all() as { id: number; open: number }[]

  const count = (db: Db): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM audit_log`).get() as { n: number }).n

  const refusalOf = (action: () => unknown): string => {
    try {
      action()
    } catch (thrown) {
      return thrown instanceof Error ? thrown.message : String(thrown)
    }
    return 'it did not throw'
  }

  /** The sweep's own three steps, as one transaction. */
  const pruneAll = (db: Db, where = ''): number =>
    db.transaction(() => {
      db.prepare(`UPDATE audit_prune_gate SET open = 1 WHERE id = 1`).run()
      const deleted = db.prepare(`DELETE FROM audit_log ${where}`).run().changes
      db.prepare(`UPDATE audit_prune_gate SET open = 0 WHERE id = 1`).run()
      return deleted
    })()

  // ---------------------------------------------------------------------- shape --

  it('creates the log with its columns in the order the plan gives them', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(columnNames(db, 'audit_log')).toEqual([
      'seq',
      'at',
      'actor_user_id',
      'actor_kind',
      'actor_label',
      'action',
      'subject_type',
      'subject_id',
      'client_id',
      'details',
    ])
    closeDatabase(db)
  })

  it('creates the retention gate shut, as exactly one permanent row', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    closeDatabase(db)
  })

  it('answers "this client’s trail, newest first" from its own index', () => {
    const db = freshDb()
    migrate(db, migrations)

    const plan = (
      db
        .prepare(
          `EXPLAIN QUERY PLAN SELECT * FROM audit_log WHERE client_id = 'c1' ORDER BY seq DESC`,
        )
        .all() as { detail: string }[]
    )
      .map((row) => row.detail)
      .join('; ')

    expect(plan).toContain('idx_audit_client')
    closeDatabase(db)
  })

  // ---------------------------------------------------------------- the CHECKs --

  it.each(AUDIT_SUBJECT_TYPES)(
    'admits the subject type %s, every one the domain declares',
    (subjectType) => {
      const db = migrated()

      expect(() => insertEntry(db, { subjectType })).not.toThrow()
      closeDatabase(db)
    },
  )

  it('admits access_request from the first row, because widening this CHECK later means rebuilding the table', () => {
    const db = migrated()

    expect(() =>
      insertEntry(db, { subjectType: 'access_request', subjectId: 'req-1', clientId: null }),
    ).not.toThrow()
    closeDatabase(db)
  })

  it('refuses a subject type the domain does not declare, in the database rather than only in code', () => {
    const db = migrated()

    expect(refusalOf(() => insertEntry(db, { subjectType: 'guest' }))).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it.each(AUDIT_ACTOR_KINDS)('admits the actor kind %s', (actorKind) => {
    const db = migrated()

    expect(() => insertEntry(db, { actorKind, actorUserId: null })).not.toThrow()
    closeDatabase(db)
  })

  it('refuses an actor kind the domain does not declare', () => {
    const db = migrated()

    expect(refusalOf(() => insertEntry(db, { actorKind: 'guest' }))).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it('accepts an actor label of 80 characters and refuses one of 81', () => {
    const db = migrated()

    expect(() =>
      insertEntry(db, { actorKind: 'integration', actorUserId: null, actorLabel: 'a'.repeat(80) }),
    ).not.toThrow()
    expect(
      refusalOf(() =>
        insertEntry(db, {
          actorKind: 'integration',
          actorUserId: null,
          actorLabel: 'a'.repeat(81),
        }),
      ),
    ).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it('refuses a subject id of 65 characters, one past the longest id the domain admits', () => {
    const db = migrated()

    expect(() => insertEntry(db, { subjectId: 'a'.repeat(64) })).not.toThrow()
    expect(refusalOf(() => insertEntry(db, { subjectId: 'a'.repeat(65) }))).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it('accepts an action of 80 characters and refuses one of 81', () => {
    const db = migrated()

    expect(() => insertEntry(db, { action: 'a'.repeat(80) })).not.toThrow()
    expect(refusalOf(() => insertEntry(db, { action: 'a'.repeat(81) }))).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it('refuses an empty action and an empty subject id', () => {
    const db = migrated()

    expect(refusalOf(() => insertEntry(db, { action: '' }))).toMatch(/CHECK/)
    expect(refusalOf(() => insertEntry(db, { subjectId: '' }))).toMatch(/CHECK/)
    closeDatabase(db)
  })

  it('keeps details a JSON object whatever wrote it: not prose, and not an array', () => {
    const db = migrated()

    expect(refusalOf(() => insertEntry(db, { details: 'Une belle photo' }))).toMatch(/CHECK/)
    expect(refusalOf(() => insertEntry(db, { details: '[1,2]' }))).toMatch(/CHECK/)
    expect(() => insertEntry(db, { details: '{}' })).not.toThrow()
    closeDatabase(db)
  })

  it('defaults details to an empty object', () => {
    const db = migrated()

    db.prepare(
      `INSERT INTO audit_log (at, actor_kind, action, subject_type, subject_id)
            VALUES ('${AT}', 'system', 'client.ceilingsChanged', 'client', 'c1')`,
    ).run()

    expect(db.prepare(`SELECT details FROM audit_log`).get()).toEqual({ details: '{}' })
    closeDatabase(db)
  })

  it('refuses an actor account that does not exist, while a client that does not exist is fine', () => {
    const db = migrated()

    expect(refusalOf(() => insertEntry(db, { actorUserId: 'ghost' }))).toMatch(/FOREIGN KEY/)
    expect(() => insertEntry(db, { clientId: 'a-client-that-was-never-here' })).not.toThrow()
    closeDatabase(db)
  })

  it('keeps the history of a client after the client is deleted: there is no foreign key to cascade', () => {
    const db = migrated()
    insertEntry(db)

    db.prepare(`DELETE FROM clients WHERE id = 'c1'`).run()

    expect(db.prepare(`SELECT client_id FROM audit_log`).all()).toEqual([{ client_id: 'c1' }])
    closeDatabase(db)
  })

  // ----------------------------------------------------------- append-only --

  it.each([
    ['at', `at = '2030-01-01T00:00:00.000Z'`],
    ['actor_kind', `actor_kind = 'system'`],
    ['actor_label', `actor_label = 'rewritten'`],
    ['action', `action = 'client.nothingHappened'`],
    ['subject_type', `subject_type = 'event'`],
    ['subject_id', `subject_id = 'c2'`],
    ['client_id', `client_id = 'c2'`],
    ['details', `details = '{}'`],
    ['seq', `seq = 99`],
    ['actor_user_id, pointing at another account', `actor_user_id = 'u2'`],
  ])('refuses an UPDATE of %s', (_column, assignment) => {
    const db = migrated()
    insertEntry(db)

    expect(refusalOf(() => db.prepare(`UPDATE audit_log SET ${assignment}`).run())).toMatch(
      /append-only/,
    )
    closeDatabase(db)
  })

  it('refuses to erase who did it from a row whose account still exists, though a deleted account does it legitimately', () => {
    const db = migrated()
    insertEntry(db, { actorUserId: 'u1' })

    expect(refusalOf(() => db.prepare(`UPDATE audit_log SET actor_user_id = NULL`).run())).toMatch(
      /append-only/,
    )
    expect(db.prepare(`SELECT actor_user_id FROM audit_log`).get()).toEqual({
      actor_user_id: 'u1',
    })
    closeDatabase(db)
  })

  it('lets an account be deleted: its entries lose the pointer to it and nothing else', () => {
    const db = migrated()
    insertEntry(db, { actorUserId: 'u1', actorLabel: 'console', details: '{"a":1}' })
    const before = db.prepare(`SELECT * FROM audit_log`).get() as Record<string, unknown>

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    expect(db.prepare(`SELECT * FROM audit_log`).get()).toEqual({ ...before, actor_user_id: null })
    closeDatabase(db)
  })

  it('leaves the entries of every other account untouched when one account is deleted', () => {
    const db = migrated()
    insertEntry(db, { actorUserId: 'u1' })
    insertEntry(db, { actorUserId: 'u2' })

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    expect(db.prepare(`SELECT actor_user_id FROM audit_log ORDER BY seq`).all()).toEqual([
      { actor_user_id: null },
      { actor_user_id: 'u2' },
    ])
    closeDatabase(db)
  })

  it.each([
    ['at', `at = '2030-01-01T00:00:00.000Z'`],
    ['actor_kind', `actor_kind = 'system'`],
    ['actor_label', `actor_label = 'rewritten'`],
    ['action', `action = 'client.nothingHappened'`],
    ['subject_type', `subject_type = 'event'`],
    ['subject_id', `subject_id = 'c2'`],
    ['client_id', `client_id = 'c2'`],
    ['details', `details = '{"forged":true}'`],
    ['seq', `seq = 99`],
  ])(
    'refuses to rewrite %s even in the same statement that erases the actor of an account that is already gone',
    (_column, assignment) => {
      // The one situation in which the equality clauses of the trigger decide anything:
      // the pointer dangles because the account went with foreign keys off, so the
      // "account is gone" clause is satisfied and only the other columns stand in the way.
      const db = migrated()
      db.pragma('foreign_keys = OFF')
      insertEntry(db, { actorUserId: 'u1', actorLabel: 'console' })
      db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

      expect(
        refusalOf(() =>
          db.prepare(`UPDATE audit_log SET actor_user_id = NULL, ${assignment}`).run(),
        ),
      ).toMatch(/append-only/)
      expect(db.prepare(`SELECT actor_user_id FROM audit_log`).get()).toEqual({
        actor_user_id: 'u1',
      })
      closeDatabase(db)
    },
  )

  it('lets only the erasure through when the account is gone: nothing else changes with it', () => {
    const db = migrated()
    db.pragma('foreign_keys = OFF')
    insertEntry(db, { actorUserId: 'u1', actorLabel: 'console', details: '{"a":1}' })
    const before = db.prepare(`SELECT * FROM audit_log`).get() as Record<string, unknown>
    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    db.prepare(`UPDATE audit_log SET actor_user_id = NULL`).run()

    expect(db.prepare(`SELECT * FROM audit_log`).get()).toEqual({ ...before, actor_user_id: null })
    closeDatabase(db)
  })

  it('refuses any UPDATE of a row whose actor is already gone, even one that changes nothing', () => {
    const db = migrated()
    insertEntry(db, { actorKind: 'system', actorUserId: null })

    expect(refusalOf(() => db.prepare(`UPDATE audit_log SET actor_user_id = NULL`).run())).toMatch(
      /append-only/,
    )
    closeDatabase(db)
  })

  it('refuses a sequence number that is not positive, which would make every later append look like an overwrite', () => {
    const db = migrated()
    const insertAt = (seq: number): void => {
      db.prepare(
        `INSERT INTO audit_log (seq, at, actor_kind, action, subject_type, subject_id)
              VALUES (?, '${AT}', 'system', 'x', 'client', 'c1')`,
      ).run(seq)
    }

    expect(refusalOf(() => insertAt(-1))).toMatch(/CHECK/)
    expect(refusalOf(() => insertAt(0))).toMatch(/CHECK/)
    expect(() => insertEntry(db)).not.toThrow()
    closeDatabase(db)
  })

  it('refuses a DELETE whatever the age of the row', () => {
    const db = migrated()
    insertEntry(db, { at: LONG_AGO })

    expect(
      refusalOf(() => db.prepare(`DELETE FROM audit_log WHERE at < '2100-01-01'`).run()),
    ).toMatch(/deleted only by the retention sweep/)
    expect(count(db)).toBe(1)
    closeDatabase(db)
  })

  it('refuses a DELETE with no WHERE, which SQLite would otherwise truncate without visiting a row', () => {
    const db = migrated()
    insertEntry(db)
    insertEntry(db)

    expect(refusalOf(() => db.prepare(`DELETE FROM audit_log`).run())).toMatch(
      /deleted only by the retention sweep/,
    )
    expect(count(db)).toBe(2)
    closeDatabase(db)
  })

  it('refuses INSERT OR REPLACE over an existing seq, which would otherwise rewrite a row past both other triggers', () => {
    const db = migrated()
    const seq = insertEntry(db, { action: 'client.ceilingsChanged' })

    expect(
      refusalOf(() =>
        db
          .prepare(
            `INSERT OR REPLACE INTO audit_log (seq, at, actor_kind, action, subject_type, subject_id)
                  VALUES (?, '2030-01-01T00:00:00.000Z', 'system', 'client.periodReset', 'client', 'c9')`,
          )
          .run(seq),
      ),
    ).toMatch(/never overwritten/)
    expect(db.prepare(`SELECT action FROM audit_log WHERE seq = ?`).get(seq)).toEqual({
      action: 'client.ceilingsChanged',
    })
    closeDatabase(db)
  })

  it('refuses an upsert onto an existing seq', () => {
    const db = migrated()
    const seq = insertEntry(db)

    expect(
      refusalOf(() =>
        db
          .prepare(
            `INSERT INTO audit_log (seq, at, actor_kind, action, subject_type, subject_id)
                  VALUES (?, '${AT}', 'system', 'x', 'client', 'c1')
             ON CONFLICT (seq) DO UPDATE SET action = 'rewritten'`,
          )
          .run(seq),
      ),
    ).toMatch(/never overwritten/)
    closeDatabase(db)
  })

  it('still accepts an ordinary insert after all of that: the log can be appended to', () => {
    const db = migrated()

    const first = insertEntry(db)
    const second = insertEntry(db)

    expect(second).toBeGreaterThan(first)
    closeDatabase(db)
  })

  // ----------------------------------------------------------- the prune gate --

  it('lets the retention sweep delete: open the gate, delete, close it, in one transaction', () => {
    const db = migrated()
    insertEntry(db, { at: LONG_AGO })
    insertEntry(db, { at: AT })

    expect(pruneAll(db, `WHERE at < '2020-01-01'`)).toBe(1)

    expect(db.prepare(`SELECT at FROM audit_log`).all()).toEqual([{ at: AT }])
    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    closeDatabase(db)
  })

  it('shuts the gate again after a prune: a raw DELETE is refused once more', () => {
    const db = migrated()
    insertEntry(db, { at: LONG_AGO })
    insertEntry(db, { at: AT })
    pruneAll(db, `WHERE at < '2020-01-01'`)

    expect(refusalOf(() => db.prepare(`DELETE FROM audit_log`).run())).toMatch(
      /deleted only by the retention sweep/,
    )
    closeDatabase(db)
  })

  it('leaves the gate shut when a prune fails part way, because the gate and the delete roll back together', () => {
    const db = migrated()
    insertEntry(db, { at: LONG_AGO })

    // A trigger of this connection's own, which makes the DELETE fail after the gate opened.
    db.exec(
      `CREATE TEMP TRIGGER poison BEFORE DELETE ON audit_log
         BEGIN SELECT RAISE(ABORT, 'poisoned'); END`,
    )

    expect(refusalOf(() => pruneAll(db))).toMatch(/poisoned/)
    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    expect(count(db)).toBe(1)
    closeDatabase(db)
  })

  it('refuses to delete the gate row, because without it the log could never be pruned again', () => {
    const db = migrated()

    expect(refusalOf(() => db.prepare(`DELETE FROM audit_prune_gate`).run())).toMatch(/permanent/)
    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    closeDatabase(db)
  })

  it('holds the gate to one row that is either shut or open', () => {
    const db = migrated()

    expect(
      refusalOf(() => db.prepare(`INSERT INTO audit_prune_gate (id, open) VALUES (2, 0)`).run()),
    ).toMatch(/CHECK/)
    expect(refusalOf(() => db.prepare(`UPDATE audit_prune_gate SET open = 2`).run())).toMatch(
      /CHECK/,
    )
    closeDatabase(db)
  })

  it('never reuses a sequence number after the newest rows are pruned, so a held cursor cannot meet a different row', () => {
    const db = migrated()
    const last = insertEntry(db, { at: LONG_AGO })
    pruneAll(db)

    expect(insertEntry(db)).toBeGreaterThan(last)
    closeDatabase(db)
  })

  // -------------------------------------------------------------- upgrade path --

  it('is safe to run twice: the gate stays one shut row and an entry already written stays written', () => {
    const db = migrated()
    insertEntry(db)

    db.exec(migrations.find((migration) => migration.id === 9)?.sql ?? '')

    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    expect(count(db)).toBe(1)
    closeDatabase(db)
  })

  it('keeps a box that existed before the audit log did, and gives it an empty one', () => {
    // The upgrade path, on somebody's wedding album: two new tables and nothing else
    // touched — the accounts, the client and the event all read back as they were.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 9),
    )
    seedBeforeAudit(db)

    migrate(db, migrations)

    expect(db.prepare(`SELECT email FROM users ORDER BY id`).all()).toEqual([
      { email: 'operateur@example.test' },
      { email: 'hote@example.test' },
    ])
    expect(db.prepare(`SELECT name, status, client_id FROM events WHERE id = 'e1'`).get()).toEqual({
      name: 'Camille & Sacha',
      status: 'live',
      client_id: null,
    })
    expect(db.prepare(`SELECT name FROM clients WHERE id = 'c1'`).get()).toEqual({
      name: 'Atelier Photo Camille',
    })
    expect(count(db)).toBe(0)
    expect(gate(db)).toEqual([{ id: 1, open: 0 }])
    expect(() => insertEntry(db)).not.toThrow()
    closeDatabase(db)
  })
})

describe('migration 010, account tokens and the credentials epoch', () => {
  const AT = '2026-06-20T21:00:00.000Z'
  const LATER = '2026-06-20T22:00:00.000Z'
  const DIGEST = 'a'.repeat(64)

  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  const seedUsers = (db: Db): void => {
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at, must_change_password)
            VALUES (?, ?, 'hash:x', '${AT}', ?)`,
    )
    insertUser.run('u1', 'hote@example.test', 1)
    insertUser.run('u2', 'invitee@example.test', 0)
  }

  /** Everything a row needs and nothing optional, so a test overrides one thing at a time. */
  const insertToken = (db: Db, over: Record<string, string | number | null> = {}): void => {
    const row: Record<string, string | number | null> = {
      id: 't1',
      purpose: 'passwordReset',
      token_digest: DIGEST,
      email: 'hote@example.test',
      user_id: 'u1',
      delivery: 'mail',
      created_at: AT,
      expires_at: LATER,
      ...over,
    }
    const names = Object.keys(row)
    db.prepare(
      `INSERT INTO account_tokens (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    ).run(...Object.values(row))
  }

  const refusalOf = (action: () => unknown): string => {
    try {
      action()
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    return ''
  }

  it('adds the epoch and the verification stamp to users, both empty for an existing account', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)

    expect(columnNames(db, 'users')).toEqual(
      expect.arrayContaining(['credentials_changed_at', 'email_verified_at']),
    )
    expect(
      db
        .prepare(`SELECT credentials_changed_at, email_verified_at FROM users WHERE id = 'u1'`)
        .get(),
    ).toEqual({ credentials_changed_at: null, email_verified_at: null })
    closeDatabase(db)
  })

  it('creates the table with every column the later items rely on', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= 10),
    )

    expect(columnNames(db, 'account_tokens')).toEqual([
      'id',
      'purpose',
      'token_digest',
      'email',
      'user_id',
      'event_id',
      'event_role',
      'delivery',
      'requires_approval',
      'approved_by',
      'approved_at',
      'created_by',
      'created_at',
      'expires_at',
      'consumed_at',
      'revoked_at',
    ])
    closeDatabase(db)
  })

  it('stores a token row and defaults it to not needing approval', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)

    insertToken(db)

    expect(
      db
        .prepare(`SELECT purpose, requires_approval, consumed_at, revoked_at FROM account_tokens`)
        .get(),
    ).toEqual({
      purpose: 'passwordReset',
      requires_approval: 0,
      consumed_at: null,
      revoked_at: null,
    })
    closeDatabase(db)
  })

  it.each([
    ['a purpose the domain does not have', { purpose: 'magicLogin' }],
    ['a delivery other than mail or link', { delivery: 'sms' }],
    ['a token written instead of its digest', { token_digest: 'AbCdEf-_token-in-base64url' }],
    ['a digest in upper case', { token_digest: 'A'.repeat(64) }],
    ['a digest of the wrong length', { token_digest: 'a'.repeat(63) }],
    ['an event role other than moderator', { event_role: 'owner' }],
    ['an approval flag other than 0 or 1', { requires_approval: 2 }],
    ['a token that expires before it was created', { expires_at: '2026-06-20T20:00:00.000Z' }],
    ['a token that expires the instant it was created', { expires_at: AT }],
  ])('refuses %s, in the database rather than only in code', (_label, over) => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)

    expect(refusalOf(() => insertToken(db, over))).toMatch(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('refuses two tokens with the same digest, which is what makes the lookup a seek', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)
    insertToken(db)

    expect(refusalOf(() => insertToken(db, { id: 't2' }))).toMatch(/UNIQUE constraint failed/)
    closeDatabase(db)
  })

  it('serves the lookups from indexes', () => {
    const db = freshDb()
    migrate(db, migrations)
    const plan = (sql: string): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
        .map((row) => row.detail)
        .join(' ')

    expect(plan(`SELECT id FROM account_tokens WHERE token_digest = 'x'`)).toContain(
      'idx_account_tokens_digest',
    )
    expect(
      plan(`SELECT id FROM account_tokens WHERE email = 'x' AND purpose = 'passwordReset'`),
    ).toContain('idx_account_tokens_email')
    expect(plan(`DELETE FROM account_tokens WHERE expires_at < 'x'`)).toContain(
      'idx_account_tokens_expires',
    )
    closeDatabase(db)
  })

  it('takes a reset token with the account it was issued for', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)
    insertToken(db)

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM account_tokens`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('keeps an invitation when the person who sent it is deleted, and forgets who that was', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)
    insertToken(db, {
      purpose: 'invitation',
      user_id: null,
      email: 'nouveau@example.test',
      created_by: 'u1',
      approved_by: 'u1',
      approved_at: LATER,
    })

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()

    expect(db.prepare(`SELECT created_by, approved_by FROM account_tokens`).get()).toEqual({
      created_by: null,
      approved_by: null,
    })
    closeDatabase(db)
  })

  it('starts the epoch of an account switched off before it at the moment it was switched off', () => {
    // `User.disable` raises the epoch, but it did not exist when this account was disabled.
    // Without the backfill, re-enabling it would revive every cookie it held.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 10),
    )
    seedUsers(db)
    db.prepare(`UPDATE users SET disabled_at = '2026-06-21T08:00:00.000Z' WHERE id = 'u2'`).run()

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, credentials_changed_at FROM users ORDER BY id`).all()).toEqual([
      { id: 'u1', credentials_changed_at: null },
      { id: 'u2', credentials_changed_at: '2026-06-21T08:00:00.000Z' },
    ])
    closeDatabase(db)
  })

  it('takes an invitation to an event with the event, since a link to a purged album opens nothing', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUsers(db)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{}', 1000000000, '${AT}')`,
    ).run()
    insertToken(db, {
      purpose: 'invitation',
      user_id: null,
      email: 'nouveau@example.test',
      event_id: 'e1',
      event_role: 'moderator',
      delivery: 'link',
    })

    db.prepare(`DELETE FROM events WHERE id = 'e1'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM account_tokens`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('keeps a box that existed before it, accounts and flags intact, with no epoch', () => {
    // The upgrade path, on somebody's wedding album: two columns added to `users` and a
    // table next to it, nothing rewritten.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 10),
    )
    seedUsers(db)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{}', 1000000000, '${AT}')`,
    ).run()

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT id, email, must_change_password, credentials_changed_at FROM users ORDER BY id`,
        )
        .all(),
    ).toEqual([
      {
        id: 'u1',
        email: 'hote@example.test',
        must_change_password: 1,
        credentials_changed_at: null,
      },
      {
        id: 'u2',
        email: 'invitee@example.test',
        must_change_password: 0,
        credentials_changed_at: null,
      },
    ])
    expect(db.prepare(`SELECT name FROM events WHERE id = 'e1'`).get()).toEqual({
      name: 'Camille & Sacha',
    })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM account_tokens`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 011, the operator second factor', () => {
  const AT = '2026-06-20T21:00:00.000Z'
  const SEALED = 'aXY.dGFn.Y2lwaGVydGV4dA'
  const DIGEST = 'b'.repeat(64)

  const seedUser = (db: Db, id = 'u1'): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'hash:x', '${AT}')`,
    ).run(id, `${id}@example.test`)
  }

  const insertFactor = (db: Db, over: Record<string, string | number | null> = {}): void => {
    const row: Record<string, string | number | null> = {
      user_id: 'u1',
      secret_enc: SEALED,
      created_at: AT,
      ...over,
    }
    const names = Object.keys(row)
    db.prepare(
      `INSERT INTO user_totp (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    ).run(...Object.values(row))
  }

  const refusalOf = (action: () => unknown): string => {
    try {
      action()
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    return ''
  }

  it('creates the two tables, empty, with the columns the repository reads', () => {
    const db = freshDb()
    migrate(db, migrations)
    const columns = (table: string): string[] =>
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)

    expect(columns('user_totp')).toEqual([
      'user_id',
      'secret_enc',
      'key_version',
      'created_at',
      'confirmed_at',
      'last_used_step',
    ])
    expect(columns('user_recovery_codes')).toEqual(['user_id', 'code_digest', 'used_at'])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM user_totp`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('refuses a secret stored in the clear: the base32 text has no dots, a sealed one has two', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db)

    for (const clear of ['GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 'one.dot', 'a.b.c.d', 'a b.c.d']) {
      expect(refusalOf(() => insertFactor(db, { secret_enc: clear }))).toMatch(/CHECK/)
    }
    expect(refusalOf(() => insertFactor(db))).toBe('')
    closeDatabase(db)
  })

  it('refuses a step spent by a factor that was never confirmed', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db)

    expect(refusalOf(() => insertFactor(db, { last_used_step: 5 }))).toMatch(/CHECK/)
    expect(refusalOf(() => insertFactor(db, { confirmed_at: AT, last_used_step: 5 }))).toBe('')
    closeDatabase(db)
  })

  it('keeps one authenticator per account, and one for an account that exists', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db)
    insertFactor(db)

    expect(refusalOf(() => insertFactor(db))).toMatch(/UNIQUE|PRIMARY/)
    expect(refusalOf(() => insertFactor(db, { user_id: 'nobody' }))).toMatch(/FOREIGN KEY/)
    closeDatabase(db)
  })

  it('refuses a recovery code that is not a SHA-256 digest, and a duplicate', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db)
    insertFactor(db)
    const insert = (digest: string): void => {
      db.prepare(`INSERT INTO user_recovery_codes (user_id, code_digest) VALUES ('u1', ?)`).run(
        digest,
      )
    }

    expect(refusalOf(() => insert('K7QM-2XTR-9PHD-4VNB'))).toMatch(/CHECK/)
    expect(refusalOf(() => insert('B'.repeat(64)))).toMatch(/CHECK/)
    expect(refusalOf(() => insert(DIGEST))).toBe('')
    expect(refusalOf(() => insert(DIGEST))).toMatch(/UNIQUE|PRIMARY/)
    closeDatabase(db)
  })

  it('holds no recovery code for an account with no factor', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db)

    expect(
      refusalOf(() =>
        db
          .prepare(`INSERT INTO user_recovery_codes (user_id, code_digest) VALUES ('u1', ?)`)
          .run(DIGEST),
      ),
    ).toMatch(/FOREIGN KEY/)
    closeDatabase(db)
  })

  it('takes the factor and its codes with the account, and the codes with the factor', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedUser(db, 'u1')
    seedUser(db, 'u2')
    insertFactor(db, { user_id: 'u1' })
    insertFactor(db, { user_id: 'u2' })
    const insertCode = db.prepare(
      `INSERT INTO user_recovery_codes (user_id, code_digest) VALUES (?, ?)`,
    )
    insertCode.run('u1', DIGEST)
    insertCode.run('u2', DIGEST)

    db.prepare(`DELETE FROM users WHERE id = 'u1'`).run()
    expect(db.prepare(`SELECT user_id FROM user_totp`).all()).toEqual([{ user_id: 'u2' }])
    expect(db.prepare(`SELECT user_id FROM user_recovery_codes`).all()).toEqual([{ user_id: 'u2' }])

    db.prepare(`DELETE FROM user_totp WHERE user_id = 'u2'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM user_recovery_codes`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('keeps a box that existed before it, accounts intact and nobody enrolled', () => {
    // The upgrade path, on somebody's wedding album: two tables added, nothing rewritten.
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 11),
    )
    seedUser(db, 'u1')
    seedUser(db, 'u2')

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, email FROM users ORDER BY id`).all()).toEqual([
      { id: 'u1', email: 'u1@example.test' },
      { id: 'u2', email: 'u2@example.test' },
    ])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM user_totp`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 012, the client an invitation is for', () => {
  const AT = '2026-06-20T21:00:00.000Z'
  const LATER = '2026-06-20T22:00:00.000Z'

  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO clients (id, name, created_at) VALUES ('c1', 'Camille et Sacha', '${AT}')`,
    ).run()
  }

  let digest = 0
  /** A row with nothing optional, so a test overrides exactly the one thing it is about. */
  const insertInvitation = (db: Db, over: Record<string, string | number | null> = {}): void => {
    digest += 1
    const row: Record<string, string | number | null> = {
      id: `t${digest}`,
      purpose: 'invitation',
      token_digest: String(digest).padStart(64, 'a'),
      email: 'nouveau@example.test',
      delivery: 'link',
      created_at: AT,
      expires_at: LATER,
      ...over,
    }
    const names = Object.keys(row)
    db.prepare(
      `INSERT INTO account_tokens (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
    ).run(...Object.values(row))
  }

  const refusalOf = (action: () => unknown): string => {
    try {
      action()
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
    return ''
  }

  it('appends the client and its role to account_tokens, after every column 010 made', () => {
    const db = freshDb()
    migrate(db, migrations)

    // 056 appended `granted_event_role` after them (the co-host role).
    expect(columnNames(db, 'account_tokens').slice(-3)).toEqual([
      'client_id',
      'client_role',
      'granted_event_role',
    ])
    expect(columnNames(db, 'account_tokens')).toHaveLength(19)
    closeDatabase(db)
  })

  it('stores an invitation to a client with the role it grants', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)

    insertInvitation(db, { client_id: 'c1', client_role: 'owner' })

    expect(db.prepare(`SELECT client_id, client_role FROM account_tokens`).get()).toEqual({
      client_id: 'c1',
      client_role: 'owner',
    })
    closeDatabase(db)
  })

  it.each([
    ['a client role the domain does not have', { client_id: 'c1', client_role: 'moderator' }],
    [
      'a client role in the case the domain never writes',
      { client_id: 'c1', client_role: 'Owner' },
    ],
    ['a third client role', { client_id: 'c1', client_role: 'admin' }],
    ['a client role with no client', { client_id: null, client_role: 'owner' }],
    ['a client with no role', { client_id: 'c1', client_role: null }],
  ])('refuses %s, in the database rather than only in code', (_label, over) => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)

    expect(refusalOf(() => insertInvitation(db, over))).toMatch(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('refuses an invitation to a client that does not exist', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)

    expect(
      refusalOf(() => insertInvitation(db, { client_id: 'no-such-client', client_role: 'owner' })),
    ).toMatch(/FOREIGN KEY constraint failed/)
    closeDatabase(db)
  })

  it('takes an invitation with the client it was for, since it opens nothing without it', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    insertInvitation(db, { client_id: 'c1', client_role: 'owner' })
    insertInvitation(db, { client_id: null, client_role: null })

    db.prepare(`DELETE FROM clients WHERE id = 'c1'`).run()

    // The one that named no client is untouched: the cascade is the client's, not the table's.
    expect(db.prepare(`SELECT COUNT(*) AS n FROM account_tokens`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it('serves the cascade from an index rather than a scan of every token', () => {
    const db = freshDb()
    migrate(db, migrations)

    const plan = (
      db
        .prepare(`EXPLAIN QUERY PLAN SELECT id FROM account_tokens WHERE client_id = 'c1'`)
        .all() as { detail: string }[]
    )
      .map((row) => row.detail)
      .join(' ')

    expect(plan).toContain('idx_account_tokens_client')
    closeDatabase(db)
  })

  it('keeps the tokens a box already held, with no client, when it upgrades', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= 11),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO account_tokens (id, purpose, token_digest, email, user_id, delivery,
                                   created_at, expires_at)
            VALUES ('old', 'passwordReset', '${'b'.repeat(64)}', 'hote@example.test', 'u1',
                    'mail', '${AT}', '${LATER}')`,
    ).run()

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT id, purpose, client_id, client_role FROM account_tokens`).all(),
    ).toEqual([{ id: 'old', purpose: 'passwordReset', client_id: null, client_role: null }])
    closeDatabase(db)
  })
})

describe('migration 013, the indexes a deleted parent row is looked up through', () => {
  const AT = '2026-06-20T21:00:00.000Z'
  const LATER = '2026-06-20T22:00:00.000Z'

  const count = (db: Db, table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

  /**
   * An album as 012 alone could hold it, with something in every table a guest, a mission
   * or an event owns: two guests, so that deleting one shows the other's rows survive.
   */
  const seedPre013 = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'live',
                    '{"moderation":"manual"}', 1000, '${AT}')`,
    ).run()
    db.prepare(
      `INSERT INTO event_missions (id, event_id, prompt, scope, created_at)
            VALUES ('m1', 'e1', 'Les mariés qui dansent', 'guest', '${AT}')`,
    ).run()
    for (const [guest, photoFill, clipFill] of [
      ['g1', 'a', 'c'],
      ['g2', 'b', 'd'],
    ] as const) {
      db.prepare(
        `INSERT INTO guests (id, event_id, joined_at, last_seen_at)
              VALUES ('${guest}', 'e1', '${AT}', '${AT}')`,
      ).run()
      db.prepare(
        `INSERT INTO photos (id, event_id, author_guest_id, mission_id, status, content_hash,
                             width, height, byte_size, created_at)
              VALUES ('p-${guest}', 'e1', '${guest}', 'm1', 'published',
                      '${photoFill.repeat(64)}', 1200, 800, 90000, '${AT}')`,
      ).run()
      db.prepare(
        `INSERT INTO reactions (id, event_id, photo_id, guest_id, kind, created_at)
              VALUES ('r-${guest}', 'e1', 'p-${guest}', '${guest}', 'love', '${AT}')`,
      ).run()
      db.prepare(
        `INSERT INTO clip_jobs (id, event_id, photo_id, author_guest_id, status, source_hash,
                                source_byte_size, created_at, updated_at, not_before)
              VALUES ('j-${guest}', 'e1', 'clip-${guest}', '${guest}', 'queued', '${clipFill.repeat(64)}',
                      5000, '${AT}', '${AT}', '${AT}')`,
      ).run()
    }
    db.prepare(
      `INSERT INTO account_tokens (id, purpose, token_digest, email, event_id, event_role,
                                   delivery, created_at, expires_at)
            VALUES ('t1', 'invitation', '${'d'.repeat(64)}', 'nouveau@example.test', 'e1',
                    'moderator', 'link', '${AT}', '${LATER}')`,
    ).run()
  }

  const upgraded = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= 12),
    )
    seedPre013(db)
    migrate(db, migrations)
    return db
  }

  it('creates one index per lookup, partial where the column can be NULL', () => {
    const db = freshDb()
    migrate(db, migrations)

    const indexed = (table: string): Record<string, { partial: boolean; column: string }> =>
      Object.fromEntries(
        (db.prepare(`PRAGMA index_list(${table})`).all() as { name: string; partial: number }[])
          .filter((index) => index.name.startsWith('idx_'))
          .map((index) => [
            index.name,
            {
              partial: index.partial === 1,
              column: (
                db.prepare(`PRAGMA index_info(${index.name})`).all() as { name: string }[]
              )[0]?.name as string,
            },
          ]),
      )

    expect(indexed('photos')).toMatchObject({
      idx_photos_author_guest: { partial: true, column: 'author_guest_id' },
      idx_photos_mission: { partial: true, column: 'mission_id' },
    })
    expect(indexed('reactions')).toMatchObject({
      idx_reactions_guest: { partial: false, column: 'guest_id' },
    })
    expect(indexed('clip_jobs')).toMatchObject({
      idx_clip_jobs_author_guest: { partial: true, column: 'author_guest_id' },
    })
    expect(indexed('account_tokens')).toMatchObject({
      idx_account_tokens_event: { partial: true, column: 'event_id' },
    })
    closeDatabase(db)
  })

  it('builds them over an album that already exists, and loses none of it', () => {
    const db = upgraded()

    expect(
      ['guests', 'photos', 'reactions', 'clip_jobs', 'event_missions', 'account_tokens'].map(
        (table) => [table, count(db, table)],
      ),
    ).toEqual([
      ['guests', 2],
      ['photos', 2],
      ['reactions', 2],
      ['clip_jobs', 2],
      ['event_missions', 1],
      ['account_tokens', 1],
    ])
    closeDatabase(db)
  })

  it('still takes a deleted guest’s photographs, reactions and clip jobs with them, and nobody else’s', () => {
    const db = upgraded()

    db.prepare(`DELETE FROM guests WHERE id = 'g1'`).run()

    expect(db.prepare(`SELECT id FROM photos`).all()).toEqual([{ id: 'p-g2' }])
    expect(db.prepare(`SELECT id FROM reactions`).all()).toEqual([{ id: 'r-g2' }])
    expect(db.prepare(`SELECT id FROM clip_jobs`).all()).toEqual([{ id: 'j-g2' }])
    closeDatabase(db)
  })

  it('still unfiles the photographs of a deleted mission, and keeps them', () => {
    const db = upgraded()

    db.prepare(`DELETE FROM event_missions WHERE id = 'm1'`).run()

    expect(db.prepare(`SELECT id, mission_id FROM photos ORDER BY id`).all()).toEqual([
      { id: 'p-g1', mission_id: null },
      { id: 'p-g2', mission_id: null },
    ])
    closeDatabase(db)
  })

  it('still takes everything an event owns, invitations to it included, when it is purged', () => {
    const db = upgraded()

    db.prepare(`DELETE FROM events WHERE id = 'e1'`).run()

    expect(
      ['guests', 'photos', 'reactions', 'clip_jobs', 'event_missions', 'account_tokens'].map(
        (table) => count(db, table),
      ),
    ).toEqual([0, 0, 0, 0, 0, 0])
    closeDatabase(db)
  })
})

describe('migration 017, the proof that an account accepted the terms', () => {
  const insertUser = (db: Db, id: string): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES (?, ?, 'hash:x', '2026-06-20T21:00:00.000Z')`,
    ).run(id, `${id}@example.test`)
  }
  const insertAcceptance = (db: Db, actor: string, at: string, version: string): void => {
    db.prepare(
      `INSERT INTO audit_log (at, actor_user_id, actor_kind, action, subject_type, subject_id, details)
            VALUES (?, ?, 'member', 'account.termsAccepted', 'account', ?, ?)`,
    ).run(at, actor, actor, JSON.stringify({ version }))
  }

  it('adds two empty columns to accounts that never accepted anything', () => {
    const db = freshDb()
    migrate(db, migrations)
    insertUser(db, 'u1')

    expect(db.prepare(`SELECT terms_version, terms_accepted_at FROM users`).get()).toEqual({
      terms_version: null,
      terms_accepted_at: null,
    })
    closeDatabase(db)
  })

  it('copies the latest acceptance still in the audit log onto its account, before the log prunes it', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 17),
    )
    insertUser(db, 'u1')
    insertUser(db, 'u2')
    insertAcceptance(db, 'u1', '2026-07-01T08:00:00.000Z', '2026-07')
    insertAcceptance(db, 'u1', '2026-09-01T08:00:00.000Z', '2026-09')
    // A later line the same account wrote that is not an acceptance: it must not become one.
    db.prepare(
      `INSERT INTO audit_log (at, actor_user_id, actor_kind, action, subject_type, subject_id)
            VALUES ('2026-10-01T08:00:00.000Z', 'u1', 'member', 'account.disabled', 'account', 'u1')`,
    ).run()
    // And an account whose only line is not an acceptance gets nothing.
    db.prepare(
      `INSERT INTO audit_log (at, actor_user_id, actor_kind, action, subject_type, subject_id)
            VALUES ('2026-10-02T08:00:00.000Z', 'u2', 'member', 'account.disabled', 'account', 'u2')`,
    ).run()

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT id, terms_version, terms_accepted_at FROM users ORDER BY id`).all(),
    ).toEqual([
      { id: 'u1', terms_version: '2026-09', terms_accepted_at: '2026-09-01T08:00:00.000Z' },
      { id: 'u2', terms_version: null, terms_accepted_at: null },
    ])
    closeDatabase(db)
  })
})

describe('migration 019, the guestbook', () => {
  const columnNames = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((row) => row.name)

  it('adds one empty table and leaves an existing event and its settings as they were', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 19),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'u1@example.test', 'hash:x', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Noces', 'noces', 'NOCES1', 'live', '{"moderation":"manual"}', 1000, '2026-06-20T21:00:00.000Z')`,
    ).run()

    migrate(db, migrations)

    expect(columnNames(db, 'guestbook_entries')).toEqual([
      'id',
      'event_id',
      'guest_id',
      'body',
      'status',
      'review_kind',
      'reviewed_at',
      'reviewed_by_user_id',
      'created_at',
      'taken_down_at',
    ])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guestbook_entries`).get()).toEqual({ n: 0 })
    expect(db.prepare(`SELECT settings FROM events WHERE id = 'e1'`).get()).toEqual({
      settings: '{"moderation":"manual"}',
    })
    closeDatabase(db)
  })

  it('refuses a status the moderation machine does not have', () => {
    const db = freshDb()
    migrate(db, migrations)
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'u1@example.test', 'hash:x', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Noces', 'noces', 'NOCES1', 'live', '{}', 1000, '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at)
            VALUES ('g1', 'e1', NULL, '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
    ).run()

    expect(() =>
      db
        .prepare(
          `INSERT INTO guestbook_entries (id, event_id, guest_id, body, status, created_at)
                VALUES ('m1', 'e1', 'g1', 'Bravo', 'accepted', '2026-06-20T21:00:00.000Z')`,
        )
        .run(),
    ).toThrow(/CHECK constraint/)
    closeDatabase(db)
  })
})

describe('migration 020, the favourites column', () => {
  it('adds an empty highlighted_at to a photograph that already exists, and rewrites no row', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 20),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u1', 'hote@example.test', 'hash:x', '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings,
                           quota_bytes, created_at)
            VALUES ('e1', 'u1', 'Camille & Sacha', 'camille-et-sacha', 'H7K2QM', 'closed',
                    '{"moderation":"manual"}', 1000, '2026-06-20T09:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO photos (id, event_id, author_user_id, status, content_hash, width, height,
                           byte_size, created_at)
            VALUES ('p1', 'e1', 'u1', 'published', '${'a'.repeat(64)}', 1200, 800, 90000,
                    '2026-06-20T21:05:00.000Z')`,
    ).run()

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, status, highlighted_at FROM photos`).all()).toEqual([
      { id: 'p1', status: 'published', highlighted_at: null },
    ])
    closeDatabase(db)
  })
})

describe('migration 023 (the audit log learns the guestbook subject)', () => {
  const insert = (db: Db, seq: number, subject = 'photo'): void => {
    db.prepare(
      `INSERT INTO audit_log (seq, at, actor_kind, action, subject_type, subject_id, client_id, details)
            VALUES (?, '2026-06-20T09:00:00.000Z', 'system', 'x', ?, ?, 'c1', '{"reason":"r"}')`,
    ).run(seq, subject, `s${seq}`)
  }

  const before = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 23),
    )
    return db
  }

  it('keeps every row, and the counter, so a pruned sequence number is never handed out again', () => {
    const db = before()
    insert(db, 1)
    insert(db, 2)
    insert(db, 3, 'event')
    // Prune the top row through the gate, as the retention sweep does.
    db.prepare(`UPDATE audit_prune_gate SET open = 1`).run()
    db.prepare(`DELETE FROM audit_log WHERE seq = 3`).run()
    db.prepare(`UPDATE audit_prune_gate SET open = 0`).run()

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT seq, subject_type, details FROM audit_log ORDER BY seq`).all(),
    ).toEqual([
      { seq: 1, subject_type: 'photo', details: '{"reason":"r"}' },
      { seq: 2, subject_type: 'photo', details: '{"reason":"r"}' },
    ])
    db.prepare(
      `INSERT INTO audit_log (at, actor_kind, action, subject_type, subject_id)
            VALUES ('2026-06-20T09:00:00.000Z', 'system', 'x', 'guestbook', 'g1')`,
    ).run()
    expect(db.prepare(`SELECT MAX(seq) AS top FROM audit_log`).get()).toEqual({ top: 4 })
    closeDatabase(db)
  })

  it('keeps the log append-only and its indexes after the rebuild', () => {
    const db = before()
    insert(db, 1)
    migrate(db, migrations)

    expect(() => db.prepare(`UPDATE audit_log SET action = 'y'`).run()).toThrow(/append-only/)
    expect(() => db.prepare(`DELETE FROM audit_log`).run()).toThrow(/retention sweep/)
    expect(() => insert(db, 1)).toThrow(/never overwritten/)
    expect(indexNames(db)).toEqual(
      expect.arrayContaining(['idx_audit_client', 'idx_audit_actor_user']),
    )
    closeDatabase(db)
  })

  it('still refuses a subject the domain does not declare', () => {
    const db = before()
    migrate(db, migrations)

    expect(() => insert(db, 1, 'pizza')).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('migration 024 (timed photo challenges)', () => {
  const AT = '2026-06-20T21:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'u1@example.test', 'h', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('e1', 'u1', 'e1', 'e1', 'e1', 'live', '{}', 1000, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO event_missions (id, event_id, prompt, scope, created_at) VALUES ('m1', 'e1', 'selfie', 'guest', ?)`,
    ).run(AT)
  }

  const challenge = (db: Db): void => {
    db.prepare(
      `INSERT INTO event_challenges (id, event_id, mission_id, prompt, started_at, ends_at)
            VALUES ('c1', 'e1', 'm1', 'selfie', ?, ?)`,
    ).run(AT, AT)
  }

  it('is applied on top of a populated 023 database and keeps its rows', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 24),
    )
    seed(db)

    migrate(db, migrations)

    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_missions`).get()).toEqual({ n: 1 })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_challenges`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('keeps the challenge when its mission is deleted, and drops it with its event', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    challenge(db)

    db.prepare(`DELETE FROM event_missions WHERE id = 'm1'`).run()
    expect(db.prepare(`SELECT mission_id, prompt FROM event_challenges`).get()).toEqual({
      mission_id: null,
      prompt: 'selfie',
    })

    db.prepare(`DELETE FROM events WHERE id = 'e1'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_challenges`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 027 (the mission a clip is filed under)', () => {
  const AT = '2026-06-20T21:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'u1@example.test', 'h', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('e1', 'u1', 'e1', 'e1', 'e1', 'live', '{}', 1000, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guests (id, event_id, joined_at, last_seen_at) VALUES ('g1', 'e1', ?, ?)`,
    ).run(AT, AT)
    db.prepare(
      `INSERT INTO event_missions (id, event_id, prompt, scope, created_at) VALUES ('m1', 'e1', 'selfie', 'guest', ?)`,
    ).run(AT)
  }

  const job = (db: Db, id: string, missionColumn: boolean): void => {
    db.prepare(
      `INSERT INTO clip_jobs (id, event_id, photo_id, author_guest_id, status, source_hash,
                              source_byte_size, attempts, created_at, updated_at, not_before
                              ${missionColumn ? ', mission_id' : ''})
            VALUES (?, 'e1', ?, 'g1', 'queued', ?, 1000, 0, ?, ?, ? ${missionColumn ? ", 'm1'" : ''})`,
    ).run(id, `${id}-photo`, id.padEnd(64, '0'), AT, AT, AT)
  }

  it('keeps a queued job from 026 and gives it no mission', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 27),
    )
    seed(db)
    job(db, 'old', false)

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, mission_id FROM clip_jobs`).all()).toEqual([
      { id: 'old', mission_id: null },
    ])
    closeDatabase(db)
  })

  it('adds the nullable column and the index its foreign key is looked up through', () => {
    const db = freshDb()
    migrate(db, migrations)

    const columns = db
      .prepare<[], { name: string; notnull: number }>(`PRAGMA table_info(clip_jobs)`)
      .all()
    expect(columns.find((column) => column.name === 'mission_id')?.notnull).toBe(0)
    const indexes = db.prepare<[], { name: string }>(`PRAGMA index_list(clip_jobs)`).all()
    expect(indexes.map((index) => index.name)).toContain('idx_clip_jobs_mission')
    closeDatabase(db)
  })

  it('keeps the job when its mission is deleted, and clears the tag', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    job(db, 'tagged', true)

    db.prepare(`DELETE FROM event_missions WHERE id = 'm1'`).run()

    expect(db.prepare(`SELECT id, mission_id FROM clip_jobs`).all()).toEqual([
      { id: 'tagged', mission_id: null },
    ])
    closeDatabase(db)
  })
})

describe('migration 028, the guided tours an account was shown', () => {
  const seedAccount = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
            VALUES ('u-host', 'hote@example.test', 'hash:x', '2026-06-20T11:00:00.000Z')`,
    ).run()
  }

  it('keeps an account that existed before tours did, and says it was shown none', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 28),
    )
    seedAccount(db)

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, email FROM users`).all()).toEqual([
      { id: 'u-host', email: 'hote@example.test' },
    ])
    expect(db.prepare(`SELECT * FROM user_tours`).all()).toEqual([])
    closeDatabase(db)
  })

  it('refuses a tour outside the closed vocabulary', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedAccount(db)

    expect(() =>
      db
        .prepare(`INSERT INTO user_tours (user_id, tour, seen_at) VALUES ('u-host', 'nope', 'x')`)
        .run(),
    ).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('forgets what an account was shown when the account is deleted', () => {
    const db = freshDb()
    migrate(db, migrations)
    seedAccount(db)
    db.prepare(
      `INSERT INTO user_tours (user_id, tour, seen_at)
            VALUES ('u-host', 'eventPage', '2026-11-13T10:00:00.000Z')`,
    ).run()

    db.prepare(`DELETE FROM users WHERE id = 'u-host'`).run()

    expect(db.prepare(`SELECT * FROM user_tours`).all()).toEqual([])
    closeDatabase(db)
  })
})

/**
 * Migration 032 (spec 25): the recording behind a guestbook entry, in a table of its own. The
 * migration is additive, so the one thing to prove beyond its shape is that it touches nothing that
 * was there, and the one thing that can drift is the pair of frozen CHECK lists, which a test
 * holds to the domain.
 */
describe('migration 032: guestbook voices', () => {
  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  const ddlOf = (db: Db, name: string): string => {
    const row = db
      .prepare<[string], { readonly sql: string }>(`SELECT sql FROM sqlite_master WHERE name = ?`)
      .get(name)
    if (row === undefined) throw new Error(`no schema object named ${name}`)
    return row.sql
  }

  const listed = (sql: string, column: string): string[] => {
    const match = new RegExp(`${column} IN\\s*\\(([^)]*)\\)`).exec(sql)
    expect(match, `a CHECK on ${column}`).not.toBeNull()
    return (match?.[1] ?? '')
      .split(',')
      .map((part) => part.trim().replaceAll("'", ''))
      .filter((part) => part.length > 0)
      .sort()
  }

  const seedEntry = (db: Db, body = ''): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'e', 'live', '{}', 1, '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at)
       VALUES ('g', 'e', NULL, '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guestbook_entries (id, event_id, guest_id, body, status, created_at)
       VALUES ('m1', 'e', 'g', ?, 'published', '2026-06-20T21:00:00.000Z')`,
    ).run(body)
  }

  it('is the next number after the archive’s, and only adds a table', () => {
    const before = migratedAt(31)
    const after = migratedAt(32)

    expect(migrations.find((migration) => migration.id === 32)?.name).toBe('guestbook_voices')
    expect(tableNames(before)).not.toContain('guestbook_voices')
    expect(tableNames(after).filter((name) => !tableNames(before).includes(name))).toEqual([
      'guestbook_voices',
    ])
    closeDatabase(before)
    closeDatabase(after)
  })

  it('leaves the guestbook table and every row in it exactly as it was', () => {
    const db = migratedAt(31)
    const columnsOf = (): string[] =>
      (db.prepare(`PRAGMA table_info(guestbook_entries)`).all() as { name: string }[]).map(
        (column) => column.name,
      )
    const columnsBefore = columnsOf()
    seedEntry(db, 'Bravo')

    migrate(db, migrations)

    expect(columnsOf()).toEqual(columnsBefore)
    expect(db.prepare(`SELECT id, body, status FROM guestbook_entries`).all()).toEqual([
      { id: 'm1', body: 'Bravo', status: 'published' },
    ])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guestbook_voices`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('pins the two frozen CHECK lists to the sets of the domain, each read on its own', () => {
    // A migration never changes meaning, so its CHECKs carry literals. A sixth state added to
    // the domain would otherwise be counted by the quota and refused by the database, and nothing
    // would say so until a venue.
    const db = migratedAt(32)
    const table = ddlOf(db, 'guestbook_voices')

    expect(listed(table, 'state')).toEqual([...VOICE_STATES].sort())
    expect(listed(table, 'failure')).toEqual([...VOICE_FAILURES].sort())
    closeDatabase(db)
  })

  it('has reserved among its states, the one that lets the row come before the bytes', () => {
    const db = migratedAt(32)

    expect(listed(ddlOf(db, 'guestbook_voices'), 'state')).toContain('reserved')
    closeDatabase(db)
  })

  it('pins the partial indexes to the predicates that define their sets', () => {
    const db = migratedAt(32)

    expect(ddlOf(db, 'idx_guestbook_voices_queue')).toContain(
      `WHERE state IN (${VOICE_IN_FLIGHT_SQL})`,
    )
    expect(ddlOf(db, 'idx_guestbook_voices_source')).toContain('UNIQUE')
    expect(ddlOf(db, 'idx_guestbook_voices_source')).toContain('(event_id, source_hash)')
    // "Every state but failed", spelled as the one exclusion the migration writes.
    expect(ddlOf(db, 'idx_guestbook_voices_source')).toContain("WHERE state <> 'failed'")
    expect(VOICE_BLOCKING_RESEND_SQL).toBe(
      VOICE_STATES.filter((state) => state !== 'failed')
        .map((state) => `'${state}'`)
        .join(', '),
    )
    closeDatabase(db)
  })

  it('creates the three indexes the queries are written against', () => {
    const db = migratedAt(32)

    expect(indexNames(db)).toEqual(
      expect.arrayContaining([
        'idx_guestbook_voices_event_state',
        'idx_guestbook_voices_queue',
        'idx_guestbook_voices_source',
      ]),
    )
    closeDatabase(db)
  })

  it('indexes both foreign keys with an index that leads with the key', () => {
    const db = migratedAt(32)
    const planOf = (sql: string): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all('any') as { detail: string }[])
        .map((row) => row.detail)
        .join('; ')

    // The primary key leads with the entry, and (event_id, state) with the event: deleting either
    // parent is a seek, never a scan of every voice on the box.
    expect(planOf(`SELECT rowid FROM guestbook_voices WHERE entry_id = ?`)).toMatch(
      /SEARCH guestbook_voices USING (COVERING )?INDEX \S+ \(entry_id=\?\)/,
    )
    expect(planOf(`SELECT rowid FROM guestbook_voices WHERE event_id = ?`)).toMatch(
      /SEARCH guestbook_voices USING (COVERING )?INDEX idx_guestbook_voices_event_state \(event_id=\?\)/,
    )
    closeDatabase(db)
  })

  it('plans the queue’s queries against an index rather than a table scan', () => {
    const db = migratedAt(32)
    const planOf = (sql: string): string =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
        .map((row) => row.detail)
        .join('; ')

    // The depth, on a guest's upload, answered from an index and never from the table itself (the
    // planner may take the covering index of the counts or the partial one of the queue: both are
    // a few rows on a healthy box).
    expect(
      planOf(`SELECT COUNT(*) FROM guestbook_voices WHERE state IN (${VOICE_IN_FLIGHT_SQL})`),
    ).toMatch(/USING (COVERING )?INDEX idx_guestbook_voices_(queue|event_state)/)
    // This event's own depth: a seek on the leading event_id.
    expect(
      planOf(
        `SELECT COUNT(*) FROM guestbook_voices WHERE event_id = 'e1' AND state IN (${VOICE_IN_FLIGHT_SQL})`,
      ),
    ).toContain('idx_guestbook_voices_event_state (event_id=? AND state=?)')
    // The worker asking what is due: the very statement the repository runs. The in-flight filter
    // beside the narrower one is what lets SQLite take a partial index at all, since `state =
    // 'queued'` alone does not imply the index's own WHERE.
    const due = planOf(DUE_VOICE_SQL.replace('?', "'2026-06-20T21:00:00.000Z'"))
    expect(due).toContain('idx_guestbook_voices_queue')
    expect(due).not.toContain('SCAN v;')
    // And the shape that must not be written, which walks every voice the box ever held.
    expect(
      planOf(
        `SELECT entry_id FROM guestbook_voices
          WHERE state = 'queued' AND queued_at <= '2026-06-20T21:00:00.000Z'
          ORDER BY queued_at ASC LIMIT 1`,
      ),
    ).not.toContain('idx_guestbook_voices_queue')
    // The retry on venue Wi-Fi, a seek on the event whichever index the planner prefers (the unique
    // one by digest, or the counts' by event and state: an event holds a couple of hundred voices at
    // the most). What must never happen is a scan of the voices of every event on the box.
    const duplicate = planOf(
      `SELECT entry_id FROM guestbook_voices
        WHERE event_id = 'e1' AND source_hash = 'x' AND state IN (${VOICE_BLOCKING_RESEND_SQL})`,
    )
    expect(duplicate).toMatch(
      /SEARCH guestbook_voices USING (COVERING )?INDEX idx_guestbook_voices_/,
    )
    expect(duplicate).toContain('event_id=?')
    expect(duplicate).not.toContain('SCAN')
    closeDatabase(db)
  })

  it('refuses a state and a failure outside the lists, in the database itself', () => {
    const db = migratedAt(32)
    seedEntry(db)
    const insert = (state: string, failure: string | null) =>
      db
        .prepare(
          `INSERT INTO guestbook_voices (entry_id, event_id, state, source_hash, source_byte_size, failure, queued_at)
           VALUES ('m1', 'e', ?, 'h', 10, ?, '2026-06-20T21:00:00.000Z')`,
        )
        .run(state, failure)

    expect(() => insert('done', null)).toThrow(/CHECK constraint failed/)
    expect(() => insert('queued', 'exploded')).toThrow(/CHECK constraint failed/)
    expect(() => insert('queued', 'corrupt')).not.toThrow()
    closeDatabase(db)
  })
})

/**
 * Migration 033 (spec 27): messaging channels. It is additive, so beyond its shape the things to prove
 * are that a database mid-event keeps every row it had (and that an existing client gets the channels
 * switched off), that the frozen CHECK lists agree with the domain, and that the indexes the spec
 * relies on exist as written.
 */
describe('migration 033: messaging channels', () => {
  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  const ddlOf = (db: Db, name: string): string => {
    const row = db
      .prepare<[string], { readonly sql: string }>(`SELECT sql FROM sqlite_master WHERE name = ?`)
      .get(name)
    if (row === undefined) throw new Error(`no schema object named ${name}`)
    return row.sql
  }

  const listed = (sql: string, column: string): string[] => {
    const match = new RegExp(`${column} IN\\s*\\(([^)]*)\\)`).exec(sql)
    expect(match, `a CHECK on ${column}`).not.toBeNull()
    return (match?.[1] ?? '')
      .split(',')
      .map((part) => part.trim().replaceAll("'", ''))
      .filter((part) => part.length > 0)
      .sort()
  }

  const seedEventWithGuestAndClient = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'e', 'live', '{}', 1, '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at)
       VALUES ('g', 'e', 'Léa', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO clients (id, name, created_at) VALUES ('c', 'Camille', '2026-06-20T21:00:00.000Z')`,
    ).run()
  }

  it('adds three tables and nothing else, as the next migration after the voices', () => {
    const before = migratedAt(32)
    const after = migratedAt(33)

    expect(migrations.at(-1)?.id).toBeGreaterThanOrEqual(33)
    expect(migrations.find((migration) => migration.id === 33)?.name).toBe('channels')
    expect(tableNames(after).filter((name) => !tableNames(before).includes(name))).toEqual([
      'channel_bindings',
      'channel_cursors',
      'channel_media_jobs',
    ])
    closeDatabase(before)
    closeDatabase(after)
  })

  it('keeps every guest and client that existed, a guest of the web and a client with no channels', () => {
    const db = migratedAt(32)
    seedEventWithGuestAndClient(db)

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT id, display_name, channel, channel_sender_key FROM guests`).all(),
    ).toEqual([{ id: 'g', display_name: 'Léa', channel: null, channel_sender_key: null }])
    expect(db.prepare(`SELECT id, channels_allowed FROM clients`).all()).toEqual([
      { id: 'c', channels_allowed: 0 },
    ])
    closeDatabase(db)
  })

  it('pins the frozen status list of the queue, which no domain list owns, as a literal, and leaves the kind free', () => {
    const db = migratedAt(33)
    const table = ddlOf(db, 'channel_media_jobs')

    expect(listed(table, 'status')).toEqual(['done', 'failed', 'queued', 'running'])
    expect(table).not.toMatch(/kind\s+TEXT NOT NULL\s+CHECK/)
    closeDatabase(db)
  })

  it('takes another channel as a value: a whatsapp binding, job and guest insert without a rebuilt table', () => {
    const db = migratedAt(33)
    seedEventWithGuestAndClient(db)

    db.prepare(
      `INSERT INTO channel_bindings (id, event_id, channel, conversation_ref, conversation_title, bound_at)
       VALUES ('b', 'e', 'whatsapp', 'c1', 't', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO channel_media_jobs (id, event_id, binding_id, channel, conversation_ref, message_ref, sender_key, kind,
                                      file_ref, declared_name, created_at, available_at, updated_at)
       VALUES ('j', 'e', 'b', 'whatsapp', 'c1', 'm1', 'k', 'sticker', 'f', 'n',
               '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at, channel, channel_sender_key)
       VALUES ('g2', 'e', 'Tom', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z', 'whatsapp', 'k')`,
    ).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM channel_media_jobs`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it("holds a guest's channel and sender key together: one without the other is refused", () => {
    const db = migratedAt(33)
    seedEventWithGuestAndClient(db)

    expect(() =>
      db
        .prepare(
          `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at, channel)
           VALUES ('g3', 'e', 'Zoé', '2026-06-20T21:00:00.000Z', '2026-06-20T21:00:00.000Z', 'telegram')`,
        )
        .run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('holds the indexes the spec relies on, each as written', () => {
    const db = migratedAt(33)

    expect(ddlOf(db, 'idx_guests_channel_sender')).toContain('UNIQUE')
    expect(ddlOf(db, 'idx_guests_channel_sender')).toContain(
      '(event_id, channel, channel_sender_key)',
    )
    expect(ddlOf(db, 'idx_guests_channel_sender')).toContain('WHERE channel IS NOT NULL')
    expect(ddlOf(db, 'idx_channel_bindings_active')).toContain('UNIQUE')
    expect(ddlOf(db, 'idx_channel_bindings_active')).toContain('(channel, conversation_ref)')
    expect(ddlOf(db, 'idx_channel_bindings_active')).toContain('WHERE unbound_at IS NULL')
    expect(ddlOf(db, 'idx_channel_media_jobs_message')).toContain('UNIQUE')
    expect(ddlOf(db, 'idx_channel_media_jobs_message')).toContain(
      '(channel, conversation_ref, message_ref)',
    )
    closeDatabase(db)
  })

  it('refuses a channels_allowed that is not a flag', () => {
    const db = migratedAt(33)

    expect(() =>
      db
        .prepare(
          `INSERT INTO clients (id, name, created_at, channels_allowed) VALUES ('c', 'n', '2026-06-20T21:00:00.000Z', 2)`,
        )
        .run(),
    ).toThrow()
    closeDatabase(db)
  })
})

describe('migration 034: the photo book v2', () => {
  const AT = '2026-11-01T10:00:00.000Z'

  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  /** What a 3.14 server wrote: one book per state, each for its own event. */
  const V1_ROWS = [
    {
      id: 'e-queued',
      status: 'queued',
      layout: 'one',
      authors: true,
      captions: true,
      language: 'fr',
      title: 'Noces',
    },
    {
      id: 'e-running',
      status: 'running',
      layout: 'four',
      authors: false,
      captions: true,
      language: 'de',
      title: 'Fête « de Léa » 🎉',
    },
    {
      id: 'e-done',
      status: 'done',
      layout: 'four',
      authors: true,
      captions: false,
      language: 'en',
      title: 'Done',
    },
    {
      id: 'e-failed',
      status: 'failed',
      layout: 'one',
      authors: false,
      captions: false,
      language: 'es',
      title: 'Failed',
    },
    {
      id: 'e-stale',
      status: 'stale',
      layout: 'one',
      authors: true,
      captions: true,
      language: 'it',
      title: 'Stale',
    },
  ] as const

  const seedV1 = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    for (const row of V1_ROWS) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
         VALUES (?, 'u', ?, ?, ?, 'live', '{}', 1, ?)`,
      ).run(row.id, row.id, row.id, row.id, AT)
      const done = row.status === 'done'
      db.prepare(
        `INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at, invalidated_at,
                                  started_at, done_at, photo_count, skipped_count, page_count, byte_size,
                                  expires_at, failure_code, stale_reason)
         VALUES (@id, @status, @options, @at, @at, @invalidated, @started, @doneAt, @photos, @skipped,
                 @pages, @bytes, @expires, @failure, @reason)`,
      ).run({
        id: row.id,
        status: row.status,
        options: JSON.stringify({
          title: row.title,
          subtitle: 'sous-titre',
          language: row.language,
          layout: row.layout,
          showAuthors: row.authors,
          showCaptions: row.captions,
        }),
        at: AT,
        invalidated: row.status === 'stale' ? AT : null,
        started: row.status === 'queued' ? null : AT,
        doneAt: done ? AT : null,
        photos: done ? 118 : null,
        skipped: done ? 2 : null,
        pages: done ? 120 : null,
        bytes: done ? 4_000_000 : null,
        expires: done ? '2026-11-08T10:00:00.000Z' : null,
        failure: row.status === 'failed' ? 'tooLarge' : null,
        reason: row.status === 'stale' ? 'photoRemoved' : null,
      })
    }
    db.prepare(`INSERT INTO album_book_requests (event_id, requested_at) VALUES ('e-done', ?)`).run(
      AT,
    )
  }

  it('is the next number, and rebuilds album_books under its own name', () => {
    expect(migrations.find((migration) => migration.id === 34)?.name).toBe('album_books_v2')
    const db = migratedAt(34)
    expect(tableNames(db)).toContain('album_books')
    expect(tableNames(db)).not.toContain('album_books_before_034')
    closeDatabase(db)
  })

  it('keeps every row of a populated 3.14 database, column for column', () => {
    const db = migratedAt(33)
    seedV1(db)
    const before = db.prepare(`SELECT * FROM album_books ORDER BY event_id`).all() as Record<
      string,
      unknown
    >[]

    migrate(db, migrations)

    const after = db.prepare(`SELECT * FROM album_books ORDER BY event_id`).all() as Record<
      string,
      unknown
    >[]
    expect(after).toHaveLength(5)
    const unchanged = (row: Record<string, unknown>): Record<string, unknown> => {
      const { options_json: _options, ...rest } = row
      return rest
    }
    after.forEach((row, i) => {
      expect(
        unchanged(
          Object.fromEntries(Object.entries(row).filter(([k]) => before[i]![k] !== undefined)),
        ),
      ).toEqual(unchanged(before[i]!))
    })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_book_requests`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it('leaves a migrated row without a design choice of spec 46: an old row stays what it was', () => {
    const db = migratedAt(33)
    seedV1(db)

    migrate(db, migrations)

    const rows = db.prepare(`SELECT options_json FROM album_books`).all() as {
      options_json: string
    }[]
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const read = bookOptionsSchema.parse(JSON.parse(row.options_json)) as unknown as Record<
        string,
        unknown
      >
      for (const key of [
        'cover',
        'opener',
        'endpapers',
        'guestbook',
        'timeline',
        'hourFooter',
        'emptyCases',
      ]) {
        expect(read, key).not.toHaveProperty(key)
      }
    }
    closeDatabase(db)
  })

  it('rewrites every options_json as legacyBookOptions would, and reads it back through the strict schema', () => {
    const db = migratedAt(33)
    seedV1(db)
    const rows = db.prepare(`SELECT event_id, options_json FROM album_books`).all() as {
      event_id: string
      options_json: string
    }[]
    const v1 = new Map(
      rows.map((row) => [row.event_id, JSON.parse(row.options_json) as Record<string, unknown>]),
    )

    migrate(db, migrations)

    const migrated = db.prepare(`SELECT event_id, options_json FROM album_books`).all() as {
      event_id: string
      options_json: string
    }[]
    expect(migrated).toHaveLength(5)
    for (const row of migrated) {
      const old = v1.get(row.event_id)!
      const read = bookOptionsSchema.safeParse(JSON.parse(row.options_json))
      expect(read.success, row.event_id).toBe(true)
      expect(read.data).toEqual(
        legacyBookOptions({
          title: old['title'] as string,
          subtitle: old['subtitle'] as string,
          language: old['language'] as EventLanguage,
          layout: old['layout'] as 'one' | 'four',
          showAuthors: old['showAuthors'] as boolean,
          showCaptions: old['showCaptions'] as boolean,
        }),
      )
    }
    closeDatabase(db)
  })

  it('backfills selected_count from the photographs a 3.14 book drew, and adds no plan nor printer file', () => {
    const db = migratedAt(33)
    seedV1(db)

    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT event_id, selected_count, plan_json, print_byte_size, print_skipped
             FROM album_books WHERE event_id IN ('e-done', 'e-queued') ORDER BY event_id`,
        )
        .all(),
    ).toEqual([
      {
        event_id: 'e-done',
        selected_count: 118,
        plan_json: null,
        print_byte_size: null,
        print_skipped: null,
      },
      {
        event_id: 'e-queued',
        selected_count: null,
        plan_json: null,
        print_byte_size: null,
        print_skipped: null,
      },
    ])
    closeDatabase(db)
  })

  it('keeps both indexes under their names, the foreign key and its cascade, and a clean foreign-key check', () => {
    const db = migratedAt(33)
    seedV1(db)

    migrate(db, migrations)

    expect(indexNames(db).filter((name) => name.startsWith('idx_album_books'))).toEqual([
      'idx_album_books_expires',
      'idx_album_books_status',
    ])
    const partial = db
      .prepare<[string], { sql: string }>(`SELECT sql FROM sqlite_master WHERE name = ?`)
      .get('idx_album_books_expires')
    expect(partial?.sql).toMatch(/WHERE expires_at IS NOT NULL/)
    expect(db.pragma('foreign_key_check')).toEqual([])

    db.prepare(`DELETE FROM events WHERE id = 'e-done'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_books`).get()).toEqual({ n: 4 })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_book_requests`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('widens the stale_reason check to messageRemoved and refuses what is not on the list', () => {
    const db = migratedAt(34)
    seedV1Event(db)
    const insert = (reason: string): unknown =>
      db
        .prepare(
          `INSERT OR REPLACE INTO album_books (event_id, status, options_json, requested_at, snapshot_at, stale_reason)
           VALUES ('e-one', 'stale', '{}', ?, ?, ?)`,
        )
        .run(AT, AT, reason)

    expect(() => insert('messageRemoved')).not.toThrow()
    expect(() => insert('photoRemoved')).not.toThrow()
    expect(() => insert('somebodyDidSomething')).toThrow()
    closeDatabase(db)
  })

  it('checks the new columns: a plan must be JSON, a skip reason one of two, sizes not negative', () => {
    const db = migratedAt(34)
    seedV1Event(db)
    const insert = (column: string, value: unknown): unknown =>
      db
        .prepare(
          `INSERT OR REPLACE INTO album_books (event_id, status, options_json, requested_at, snapshot_at, ${column})
           VALUES ('e-one', 'queued', '{}', ?, ?, ?)`,
        )
        .run(AT, AT, value)

    expect(() => insert('plan_json', '{"ok":true}')).not.toThrow()
    expect(() => insert('plan_json', 'not json')).toThrow()
    expect(() => insert('print_skipped', 'tooManyPages')).not.toThrow()
    expect(() => insert('print_skipped', 'tooLarge')).not.toThrow()
    expect(() => insert('print_skipped', 'paper')).toThrow()
    expect(() => insert('selected_count', -1)).toThrow()
    expect(() => insert('print_byte_size', -1)).toThrow()
    closeDatabase(db)
  })

  it('keeps the other CHECK lists as they were (status, failure code)', () => {
    const db = migratedAt(34)
    seedV1Event(db)
    const insert = (column: string, value: string): unknown =>
      db
        .prepare(
          `INSERT OR REPLACE INTO album_books (event_id, status, options_json, requested_at, snapshot_at, ${column})
           VALUES ('e-one', 'queued', '{}', ?, ?, ?)`,
        )
        .run(AT, AT, value)

    expect(() => insert('failure_code', 'unexpected')).not.toThrow()
    expect(() => insert('failure_code', 'oops')).toThrow()
    expect(() =>
      db
        .prepare(
          `INSERT OR REPLACE INTO album_books (event_id, status, options_json, requested_at, snapshot_at)
           VALUES ('e-one', 'weird', '{}', ?, ?)`,
        )
        .run(AT, AT),
    ).toThrow()
    closeDatabase(db)
  })

  it('is refused by a 3.14 binary: a database migrated by this build is newer than that one', () => {
    const db = migratedAt(34)

    expect(() =>
      migrate(
        db,
        migrations.filter((migration) => migration.id <= 33),
      ),
    ).toThrow(/migrated by a newer version/)
    closeDatabase(db)
  })

  const seedV1Event = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e-one', 'u', 'e', 'e', 'e', 'live', '{}', 1, ?)`,
    ).run(AT)
  }
})

describe('migration 035: guest invitations', () => {
  const AT = '2026-11-21T10:00:00.000Z'

  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  const seedEvent = (db: Db, id = 'e-one'): void => {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES (?, 'u', ?, ?, ?, 'live', '{}', 1, ?)`,
    ).run(id, id, id, id, AT)
  }

  const insertInvite = (
    db: Db,
    { event = 'e-one', token = 'TOKEN000000000AA', enabled = 0, language = 'fr' } = {},
  ): void => {
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(event, token, enabled, language, AT)
  }

  it('adds the table without touching what a 034 database held', () => {
    const db = migratedAt(34)
    seedEvent(db)

    migrate(
      db,
      migrations.filter((migration) => migration.id <= 35),
    )

    expect(tableNames(db)).toContain('guest_invites')
    expect(db.prepare(`SELECT slug FROM events`).all()).toEqual([{ slug: 'e-one' }])
    expect(
      (db.prepare(`PRAGMA table_info(guest_invites)`).all() as { name: string }[]).map(
        (column) => column.name,
      ),
    ).toEqual([
      'event_id',
      'token',
      'enabled',
      'title',
      'starts_at',
      'ends_at',
      'time_zone',
      'venue_name',
      'address',
      'message',
      'language',
      'updated_at',
    ])
    closeDatabase(db)
  })

  it('holds at most one invitation per event and never two with the same token', () => {
    const db = migratedAt(35)
    seedEvent(db, 'e-one')
    seedEvent(db, 'e-two')
    insertInvite(db)

    expect(() => insertInvite(db, { token: 'OTHER00000000000' })).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(() => insertInvite(db, { event: 'e-two' })).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('refuses a switch that is not 0 or 1 and a language the product does not speak', () => {
    const db = migratedAt(35)
    seedEvent(db)

    expect(() => insertInvite(db, { enabled: 2 })).toThrow(/CHECK constraint failed/)
    expect(() => insertInvite(db, { language: 'pt' })).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('goes with its event: deleting the event deletes the invitation', () => {
    const db = migratedAt(35)
    seedEvent(db)
    insertInvite(db)

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_invites`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 036: guest replies (RSVP)', () => {
  const AT = '2026-11-22T10:00:00.000Z'

  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  const seedEvent = (db: Db, id = 'e-one'): void => {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES (?, 'u', ?, ?, ?, 'live', '{}', 1, ?)`,
    ).run(id, id, id, id, AT)
  }

  const columnsOf = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
      (column) => column.name,
    )

  const insertRsvp = (
    db: Db,
    values: Partial<{
      id: string
      event: string
      token: string | null
      answer: string
      adults: number
      kids: number
      details: string | null
      source: string
    }> = {},
  ): void => {
    const { id = 'r-1', event = 'e-one', token = null, answer = 'yes' } = values
    const { adults = 1, kids = 0, details = null, source = 'open' } = values
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, edit_token_hash, name, answer, adults, kids, details,
                                source, created_at, updated_at)
       VALUES (?, ?, ?, 'Léa', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, event, token, answer, adults, kids, details, source, AT, AT)
  }

  it('adds the columns and the table without touching what a 035 database held', () => {
    const db = migratedAt(35)
    seedEvent(db)
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, title, language, updated_at)
       VALUES ('e-one', 'TOKEN000000000AA', 1, 'Fête', 'fr', ?)`,
    ).run(AT)

    migrate(db, migrations)

    expect(db.prepare(`SELECT enabled, title FROM guest_invites`).get()).toEqual({
      enabled: 1,
      title: 'Fête',
    })
    expect(
      db
        .prepare(`SELECT rsvp_enabled, rsvp_deadline, rsvp_closed_at, rsvp_form FROM guest_invites`)
        .get(),
    ).toEqual({
      rsvp_enabled: 0,
      rsvp_deadline: null,
      rsvp_closed_at: null,
      rsvp_form: null,
    })
    expect(columnsOf(db, 'event_memberships')).toContain('rsvp_seen_at')
    expect(columnsOf(db, 'guest_rsvps')).toEqual([
      'id',
      'event_id',
      'household_id',
      'edit_token_hash',
      'name',
      'answer',
      'adults',
      'kids',
      'details',
      'diet',
      'message',
      'source',
      'created_at',
      'updated_at',
      // Migration 039 (the note of a guest who cannot come).
      'absent_note_guest_id',
      // Migration 054 (the guest's own last write, spec 45 G4).
      'guest_updated_at',
    ])
    closeDatabase(db)
  })

  it('refuses a switch that is not 0 or 1 and a form that is not JSON', () => {
    const db = migratedAt(36)
    seedEvent(db)
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, language, updated_at)
       VALUES ('e-one', 'TOKEN000000000AA', 'fr', ?)`,
    ).run(AT)

    expect(() => db.prepare(`UPDATE guest_invites SET rsvp_enabled = 2`).run()).toThrow(
      /CHECK constraint failed/,
    )
    expect(() => db.prepare(`UPDATE guest_invites SET rsvp_form = 'not json'`).run()).toThrow(
      /CHECK constraint failed/,
    )
    db.prepare(`UPDATE guest_invites SET rsvp_form = '{"maybe":true}'`).run()
    closeDatabase(db)
  })

  it('keeps the answer, the source, the counts and the details inside their vocabularies', () => {
    const db = migratedAt(36)
    seedEvent(db)

    expect(() => insertRsvp(db, { answer: 'perhaps' })).toThrow(/CHECK constraint failed/)
    expect(() => insertRsvp(db, { source: 'robot' })).toThrow(/CHECK constraint failed/)
    expect(() => insertRsvp(db, { adults: -1 })).toThrow(/CHECK constraint failed/)
    expect(() => insertRsvp(db, { kids: -1 })).toThrow(/CHECK constraint failed/)
    expect(() => insertRsvp(db, { details: 'not json' })).toThrow(/CHECK constraint failed/)
    // `waitlist` and `household` are allowed from the start: a CHECK cannot be changed later.
    insertRsvp(db, { id: 'r-a', answer: 'waitlist', source: 'household' })
    insertRsvp(db, { id: 'r-b', details: '{"companions":[]}' })
    closeDatabase(db)
  })

  it('never holds two replies with the same token digest, and any number without one', () => {
    const db = migratedAt(36)
    seedEvent(db)

    insertRsvp(db, { id: 'r-1', token: 'digest' })
    expect(() => insertRsvp(db, { id: 'r-2', token: 'digest' })).toThrow(/UNIQUE/)
    insertRsvp(db, { id: 'r-3', source: 'host' })
    insertRsvp(db, { id: 'r-4', source: 'host' })
    closeDatabase(db)
  })

  it('holds one reply per household in an event, and any number without a household', () => {
    const db = migratedAt(36)
    seedEvent(db)
    seedEvent(db, 'e-two')
    const withHousehold = (id: string, event: string, household: string | null): void => {
      db.prepare(
        `INSERT INTO guest_rsvps (id, event_id, household_id, name, answer, source, created_at, updated_at)
         VALUES (?, ?, ?, 'Léa', 'no', 'open', ?, ?)`,
      ).run(id, event, household, AT, AT)
    }

    withHousehold('r-1', 'e-one', 'h-1')
    expect(() => withHousehold('r-2', 'e-one', 'h-1')).toThrow(/UNIQUE/)
    withHousehold('r-3', 'e-two', 'h-1')
    withHousehold('r-4', 'e-one', null)
    withHousehold('r-5', 'e-one', null)
    closeDatabase(db)
  })

  it('goes with its event: deleting the event deletes its replies', () => {
    const db = migratedAt(36)
    seedEvent(db)
    insertRsvp(db)

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvps`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('looks an event up by an index that leads with event_id', () => {
    const db = migratedAt(36)
    seedEvent(db)

    const plan = db
      .prepare(`EXPLAIN QUERY PLAN SELECT * FROM guest_rsvps WHERE event_id = 'e-one'`)
      .all() as { detail: string }[]

    expect(plan.map((row) => row.detail).join(' ')).toContain('guest_rsvps_event')
    closeDatabase(db)
  })
})

describe('migration 037: guest households (spec 30, lot 3)', () => {
  const AT = '2026-11-23T10:00:00.000Z'

  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }

  const seedEvent = (db: Db, id = 'e-one'): void => {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES (?, 'u', ?, ?, ?, 'live', '{}', 1, ?)`,
    ).run(id, id, id, id, AT)
  }

  const insertHousehold = (
    db: Db,
    values: Partial<{
      id: string
      event: string
      token: string
      name: string
      places: number
      moments: string | null
    }> = {},
  ): void => {
    const {
      id = 'h-1',
      event = 'e-one',
      token = 'TOKEN000000000AA',
      name = 'Famille Martin',
    } = values
    const { places = 4, moments = null } = values
    db.prepare(
      `INSERT INTO guest_households (id, event_id, token, name, places, moments, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, event, token, name, places, moments, AT, AT)
  }

  it('creates the households table and leaves the reply household index to 036', () => {
    const db = migratedAt(37)

    const columns = (
      db.prepare(`PRAGMA table_info(guest_households)`).all() as { name: string }[]
    ).map((column) => column.name)
    expect(columns).toEqual([
      'id',
      'event_id',
      'token',
      'name',
      'places',
      'moments',
      'reminded_at',
      'created_at',
      'updated_at',
    ])
    const indexes = (
      db.prepare(`PRAGMA index_list(guest_rsvps)`).all() as { name: string }[]
    ).filter((index) => index.name === 'guest_rsvps_household')
    expect(indexes).toHaveLength(1)
    closeDatabase(db)
  })

  it('keeps the places, the name and the moments inside their bounds', () => {
    const db = migratedAt(37)
    seedEvent(db)

    expect(() => insertHousehold(db, { places: 0 })).toThrow(/CHECK constraint failed/)
    expect(() => insertHousehold(db, { places: 11 })).toThrow(/CHECK constraint failed/)
    expect(() => insertHousehold(db, { name: '' })).toThrow(/CHECK constraint failed/)
    expect(() => insertHousehold(db, { name: 'x'.repeat(81) })).toThrow(/CHECK constraint failed/)
    expect(() => insertHousehold(db, { moments: 'not json' })).toThrow(/CHECK constraint failed/)
    insertHousehold(db, { id: 'h-ok', places: 10, name: 'x'.repeat(80), moments: '["m-1"]' })
    closeDatabase(db)
  })

  it('refuses a token that is not 16 characters long', () => {
    const db = migratedAt(37)
    seedEvent(db)

    for (const token of ['', 'SHORT', 'TOKEN000000000AAA']) {
      expect(() => insertHousehold(db, { token }), token).toThrow(/CHECK constraint failed/)
    }
    insertHousehold(db, { token: 'TOKEN000000000AA' })
    closeDatabase(db)
  })

  it('never holds two households with the same token', () => {
    const db = migratedAt(37)
    seedEvent(db)
    seedEvent(db, 'e-two')

    insertHousehold(db, { id: 'h-1' })
    expect(() => insertHousehold(db, { id: 'h-2', event: 'e-two' })).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('goes with its event, and is looked up by an index that leads with event_id', () => {
    const db = migratedAt(37)
    seedEvent(db)
    insertHousehold(db)

    const plan = db
      .prepare(`EXPLAIN QUERY PLAN SELECT * FROM guest_households WHERE event_id = 'e-one'`)
      .all() as { detail: string }[]
    expect(plan.map((row) => row.detail).join(' ')).toContain('guest_households_event')

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_households`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 038: push subscriptions (spec 30, lot 4)', () => {
  const AT = '2026-11-23T10:00:00.000Z'
  const migrated = (): Db => {
    const db = freshDb()
    migrate(db, migrations)
    return db
  }
  const seed = (db: Db, event = 'e-one', user = 'u-one'): void => {
    db.prepare(
      `INSERT OR IGNORE INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'x', ?)`,
    ).run(user, `${user}@example.test`, AT)
    db.prepare(
      `INSERT OR IGNORE INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, 'live', '{}', 1, ?)`,
    ).run(event, user, event, event, event, AT)
  }
  const insert = (
    db: Db,
    id: string,
    event: string,
    user: string,
    endpoint = 'https://fcm.googleapis.com/x',
  ): void => {
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, event_id, endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?, 'k', 'a', ?)`,
    ).run(id, user, event, endpoint, AT)
  }

  it('is the 38th migration and creates the table with an index on each foreign key', () => {
    const db = migrated()

    expect(migrations.at(-1)?.id).toBeGreaterThanOrEqual(38)
    const indexes = (
      db.prepare(`PRAGMA index_list(push_subscriptions)`).all() as { name: string }[]
    ).map((row) => row.name)
    expect(indexes).toEqual(
      expect.arrayContaining(['push_subscriptions_user', 'push_subscriptions_event']),
    )
    closeDatabase(db)
  })

  it('holds one row per browser, event and account, and refuses the same triple twice', () => {
    const db = migrated()
    seed(db, 'e-one', 'u-one')
    seed(db, 'e-two', 'u-one')
    seed(db, 'e-one', 'u-two')
    insert(db, 's-1', 'e-one', 'u-one')

    // The same browser for another event, and for another account, is allowed.
    insert(db, 's-2', 'e-two', 'u-one')
    insert(db, 's-3', 'e-one', 'u-two')
    expect(() => insert(db, 's-4', 'e-one', 'u-one')).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('refuses an endpoint of more than 2048 characters or none', () => {
    const db = migrated()
    seed(db)

    expect(() => insert(db, 's-1', 'e-one', 'u-one', '')).toThrow(/CHECK/)
    expect(() => insert(db, 's-2', 'e-one', 'u-one', 'x'.repeat(2049))).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('goes with its event and with its account', () => {
    const db = migrated()
    seed(db, 'e-one', 'u-one')
    seed(db, 'e-two', 'u-two')
    insert(db, 's-1', 'e-one', 'u-one')
    insert(db, 's-2', 'e-two', 'u-two')

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()
    expect(db.prepare(`SELECT id FROM push_subscriptions`).all()).toEqual([{ id: 's-2' }])
    db.prepare(`DELETE FROM events WHERE owner_id = 'u-two'`).run()
    db.prepare(`DELETE FROM users WHERE id = 'u-two'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM push_subscriptions`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 039: the word of those who cannot come (spec 30, lot 4)', () => {
  const AT = '2026-11-24T10:00:00.000Z'
  const migrated = (): Db => {
    const db = freshDb()
    migrate(db, migrations)
    return db
  }
  const migratedAt = (id: number): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id <= id),
    )
    return db
  }
  const columnsOf = (db: Db, table: string): string[] =>
    (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
      (column) => column.name,
    )
  const guest = (db: Db, id: string, viaRsvp?: number): void => {
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at${viaRsvp === undefined ? '' : ', via_rsvp'})
            VALUES (?, 'e-one', 'Léa', ?, ?${viaRsvp === undefined ? '' : ', ?'})`,
    ).run(...[id, AT, AT, ...(viaRsvp === undefined ? [] : [viaRsvp])])
  }
  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u-one', 'one@example.test', 'h', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
            VALUES ('e-one', 'u-one', 'Fête', 'fete', 'AAAAAA', 'live', '{}', 1000, ?)`,
    ).run(AT)
  }

  it('adds the two columns, and leaves the guests and replies a 038 database held as they were', () => {
    const db = migratedAt(38)
    seed(db)
    guest(db, 'g-old')
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
            VALUES ('r-old', 'e-one', 'Léa', 'no', 0, 0, 'open', ?, ?)`,
    ).run(AT, AT)

    migrate(db, migrations)

    expect(columnsOf(db, 'guests')).toContain('via_rsvp')
    expect(db.prepare(`SELECT via_rsvp FROM guests WHERE id = 'g-old'`).get()).toEqual({
      via_rsvp: 0,
    })
    expect(db.prepare(`SELECT absent_note_guest_id AS note FROM guest_rsvps`).get()).toEqual({
      note: null,
    })
    closeDatabase(db)
  })

  it('holds 0 or 1 in via_rsvp and nothing else', () => {
    const db = migrated()
    seed(db)

    guest(db, 'g-1', 1)
    guest(db, 'g-0', 0)
    expect(() => guest(db, 'g-2', 2)).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('migration 040: a household-named reply is never shown (spec 30, lot 3)', () => {
  const AT = '2026-11-25T10:00:00.000Z'
  const LATER = '2026-11-25T12:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    for (const event of ['e-one', 'e-two']) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
         VALUES (?, 'u', ?, ?, ?, 'live', '{}', 1, ?)`,
      ).run(event, event, event, event, AT)
    }
    const household = (id: string, event: string, token: string, name: string): void => {
      db.prepare(
        `INSERT INTO guest_households (id, event_id, token, name, places, created_at, updated_at)
         VALUES (?, ?, ?, ?, 4, ?, ?)`,
      ).run(id, event, token, name, AT, AT)
    }
    household('h-martin', 'e-one', 'TOKEN000000000AA', 'Famille Martin')
    household('h-durand', 'e-one', 'TOKEN000000000BB', 'Les Durand')
    household('h-other', 'e-two', 'TOKEN000000000CC', 'Famille Petit')
    const reply = (id: string, event: string, household: string | null, name: string): void => {
      db.prepare(
        `INSERT INTO guest_rsvps (id, event_id, household_id, name, answer, adults, kids, details,
                                  source, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'yes', 2, 0, '{"showName":true,"companions":["Zoé"]}', 'household', ?, ?)`,
      ).run(id, event, household, name, AT, LATER)
    }
    reply('r-martin', 'e-one', 'h-martin', ' famille martin ')
    reply('r-durand', 'e-one', 'h-durand', 'Paul Durand')
    reply('r-open', 'e-one', null, 'Famille Martin')
    // Filed under another event's household: the event scope keeps it as it is.
    reply('r-cross', 'e-one', 'h-other', 'Famille Petit')
  }

  it('withdraws the tick of a reply named as its household, and only of it', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 40),
    )
    seed(db)

    migrate(db, migrations)

    const rows = db
      .prepare(
        `SELECT id, json_extract(details, '$.showName') AS shown,
                json_extract(details, '$.companions[0]') AS companion, updated_at
           FROM guest_rsvps ORDER BY id`,
      )
      .all()
    expect(rows).toEqual([
      { id: 'r-cross', shown: 1, companion: 'Zoé', updated_at: LATER },
      { id: 'r-durand', shown: 1, companion: 'Zoé', updated_at: LATER },
      { id: 'r-martin', shown: 0, companion: 'Zoé', updated_at: LATER },
      { id: 'r-open', shown: 1, companion: 'Zoé', updated_at: LATER },
    ])
    closeDatabase(db)
  })
})

describe('migration 042: mail to the host (spec 32)', () => {
  const AT = '2026-11-27T10:00:00.000Z'
  const migrated = (): Db => {
    const db = freshDb()
    migrate(db, migrations)
    return db
  }
  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u-one', 'a@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e-one', 'u-one', 'e-one', 'e-one', 'e-one', 'live', '{}', 1, ?)`,
    ).run(AT)
  }
  const note = (db: Db, kind: string, key: string): void => {
    db.prepare(
      `INSERT INTO event_mail_notices (event_id, kind, key, sent_at) VALUES ('e-one', ?, ?, ?)`,
    ).run(kind, key, AT)
  }

  it('gives an account both switches on, and a membership no digest, as an account before it had', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 42),
    )
    seed(db)
    db.prepare(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at) VALUES ('e-one', 'u-one', 'owner', ?)`,
    ).run(AT)

    migrate(db, migrations)

    expect(db.prepare(`SELECT mail_rsvp, mail_event FROM users`).get()).toEqual({
      mail_rsvp: 1,
      mail_event: 1,
    })
    expect(db.prepare(`SELECT rsvp_digest, rsvp_digest_at FROM event_memberships`).get()).toEqual({
      rsvp_digest: 0,
      rsvp_digest_at: null,
    })
    closeDatabase(db)
  })

  it('refuses a switch that is not 0 or 1', () => {
    const db = migrated()
    seed(db)
    db.prepare(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at) VALUES ('e-one', 'u-one', 'owner', ?)`,
    ).run(AT)

    expect(() => db.prepare(`UPDATE users SET mail_rsvp = 2`).run()).toThrow(/CHECK/)
    expect(() => db.prepare(`UPDATE users SET mail_event = -1`).run()).toThrow(/CHECK/)
    expect(() => db.prepare(`UPDATE event_memberships SET rsvp_digest = 3`).run()).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('holds one row per event, kind and key, and refuses the same notice twice', () => {
    const db = migrated()
    seed(db)
    note(db, 'rsvpErasure', '7@2027-01-12T00:00:00.000Z')

    note(db, 'rsvpErasure', '1@2027-01-12T00:00:00.000Z')
    note(db, 'rsvpFull', 'full@120')
    expect(() => note(db, 'rsvpFull', 'full@120')).toThrow(/UNIQUE|PRIMARY/)
    closeDatabase(db)
  })

  it('has no CHECK on the kind: the list grows and the domain judges it', () => {
    const db = migrated()
    seed(db)

    expect(() => note(db, 'aKindOfALaterBuild', 'x')).not.toThrow()
    closeDatabase(db)
  })

  it('goes with its event, which is how the purge and an offboarding reach it', () => {
    const db = migrated()
    seed(db)
    note(db, 'eventClosed', 'first')

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_mail_notices`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('counts a day once, and never a negative number', () => {
    const db = migrated()
    db.prepare(`INSERT INTO mail_daily_counts (day, count) VALUES ('2026-11-27', 3)`).run()

    expect(() =>
      db.prepare(`INSERT INTO mail_daily_counts (day, count) VALUES ('2026-11-27', 1)`).run(),
    ).toThrow(/UNIQUE|PRIMARY/)
    expect(() =>
      db.prepare(`INSERT INTO mail_daily_counts (day, count) VALUES ('2026-11-28', -1)`).run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('migration 043: announcements to the hosts (spec 32, lot 2)', () => {
  const AT = '2026-11-27T10:00:00.000Z'
  const migrated = (): Db => {
    const db = freshDb()
    migrate(db, migrations)
    return db
  }
  const user = (db: Db, id: string): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'x', ?)`,
    ).run(id, `${id}@example.test`, AT)
  }
  const announce = (db: Db, id: string, by: string | null): void => {
    db.prepare(
      `INSERT INTO host_announcements (id, subject, text, link, created_by, created_at) VALUES (?, 's', 't', NULL, ?, ?)`,
    ).run(id, by, AT)
  }
  const deliver = (db: Db, announcement: string, to: string): void => {
    db.prepare(
      `INSERT INTO host_announcement_deliveries (announcement_id, user_id, sent_at) VALUES (?, ?, ?)`,
    ).run(announcement, to, AT)
  }
  const count = (db: Db, table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

  it('writes to an account once per announcement: the primary key is the pair', () => {
    const db = migrated()
    user(db, 'u-one')
    announce(db, 'a-one', 'u-one')
    deliver(db, 'a-one', 'u-one')

    expect(() => deliver(db, 'a-one', 'u-one')).toThrow(/UNIQUE|PRIMARY/)
    announce(db, 'a-two', 'u-one')
    deliver(db, 'a-two', 'u-one')
    closeDatabase(db)
  })

  it('keeps the text when its author is deleted, and loses only the author', () => {
    const db = migrated()
    user(db, 'u-one')
    announce(db, 'a-one', 'u-one')

    db.prepare(`DELETE FROM users WHERE id = 'u-one'`).run()

    expect(
      db.prepare(`SELECT created_by FROM host_announcements WHERE id = 'a-one'`).get(),
    ).toEqual({
      created_by: null,
    })
    closeDatabase(db)
  })

  it('forgets who was reached when the announcement or the account goes', () => {
    const db = migrated()
    user(db, 'u-one')
    user(db, 'u-two')
    announce(db, 'a-one', null)
    deliver(db, 'a-one', 'u-one')
    deliver(db, 'a-one', 'u-two')

    db.prepare(`DELETE FROM users WHERE id = 'u-two'`).run()
    expect(count(db, 'host_announcement_deliveries')).toBe(1)
    db.prepare(`DELETE FROM host_announcements WHERE id = 'a-one'`).run()
    expect(count(db, 'host_announcement_deliveries')).toBe(0)
    closeDatabase(db)
  })

  it('refuses a delivery for an announcement or an account that does not exist', () => {
    const db = migrated()
    user(db, 'u-one')

    expect(() => deliver(db, 'nobody', 'u-one')).toThrow(/FOREIGN KEY/)
    closeDatabase(db)
  })
})

describe('migration 045: the preparation checklist and the rehearsal (spec 38)', () => {
  const AT = '2026-12-01T10:00:00.000Z'
  const DIGEST = 'a'.repeat(64)

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e-one', 'u', 'e', 'e', 'JOINCODE', 'live', '{}', 1, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guests (id, event_id, display_name, joined_at, last_seen_at) VALUES ('g-one', 'e-one', NULL, ?, ?)`,
    ).run(AT, AT)
  }

  const photo = (db: Db, id: string, hash: string, isTest: number): void => {
    db.prepare(
      `INSERT INTO photos (id, event_id, author_guest_id, status, content_hash, width, height,
                           byte_size, created_at, is_test)
       VALUES (?, 'e-one', 'g-one', 'published', ?, 10, 10, 1, ?, ?)`,
    ).run(id, hash, AT, isTest)
  }

  it('adds the table and the two flags, defaulted to a real photograph and guest', () => {
    const db = freshDb()
    migrate(db, migrations)
    const columns = (table: string): string[] =>
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
    expect(columns('event_preparation')).toEqual([
      'event_id',
      'appearance_ack_at',
      'moderation_ack_at',
      'print_opened_at',
      'wall_seen_at',
      'dismissed_at',
      'test_token_hash',
      'test_expires_at',
      'test_photo_id',
      'test_wall_served_at',
      // Migration 047 (spec 41): the host's agreement "no invitation".
      'invitations_declined_at',
    ])
    expect(columns('photos')).toContain('is_test')
    expect(columns('guests')).toContain('is_test')
    closeDatabase(db)
  })

  it('keeps every existing photograph and guest as a real one', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 45),
    )
    seed(db)
    db.prepare(
      `INSERT INTO photos (id, event_id, author_guest_id, status, content_hash, width, height, byte_size, created_at)
       VALUES ('p-old', 'e-one', 'g-one', 'published', ?, 10, 10, 1, ?)`,
    ).run(DIGEST, AT)

    migrate(db, migrations)

    expect(db.prepare(`SELECT id, is_test FROM photos`).all()).toEqual([
      { id: 'p-old', is_test: 0 },
    ])
    expect(db.prepare(`SELECT is_test FROM guests`).all()).toEqual([{ is_test: 0 }])
    closeDatabase(db)
  })

  it('lets a rehearsal photograph share its bytes with a real one, and never two real ones', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    photo(db, 'p-real', DIGEST, 0)
    photo(db, 'p-test', DIGEST, 1)

    expect(() => photo(db, 'p-twin', DIGEST, 0)).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('refuses a flag that is neither 0 nor 1', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    expect(() => photo(db, 'p-bad', DIGEST, 2)).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('keeps the lookup of every row naming a digest on an index', () => {
    const db = freshDb()
    migrate(db, migrations)
    const plan = (
      db
        .prepare(
          `EXPLAIN QUERY PLAN SELECT id FROM photos WHERE event_id = 'e' AND content_hash = 'x'`,
        )
        .all() as { detail: string }[]
    )
      .map((row) => row.detail)
      .join(' ')
    expect(plan).toContain('idx_photos_event_hash_any')
    closeDatabase(db)
  })
})

describe('migration 046: the wall remote control (spec 40, ADR 0023)', () => {
  const AT = '2026-12-02T10:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e-one', 'u', 'e', 'e', 'JOINCODE', 'live', '{}', 1, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO photos (id, event_id, author_user_id, status, content_hash, width, height, byte_size, created_at)
       VALUES ('p-one', 'e-one', 'u', 'published', ?, 10, 10, 1, ?)`,
    ).run('a'.repeat(64), AT)
  }

  const remote = (db: Db, photo: string | null = null): void => {
    db.prepare(
      `INSERT INTO event_wall_remote (event_id, paused_at, featured_photo_id, featured_until, updated_at)
       VALUES ('e-one', ?, ?, ?, ?)`,
    ).run(AT, photo, photo === null ? null : AT, AT)
  }

  it('adds the table: a pause, a featured photograph and a hidden QR card, none of them by default', () => {
    const db = freshDb()
    migrate(db, migrations)
    const columns = (
      db.prepare('PRAGMA table_info(event_wall_remote)').all() as { name: string }[]
    ).map((c) => c.name)
    expect(columns).toEqual([
      'event_id',
      'paused_at',
      'featured_photo_id',
      'featured_until',
      'qr_hidden_until',
      'updated_at',
      // migration 050: the host's moment
      'moment_kind',
      'moment_started_at',
      'moment_until',
    ])
    closeDatabase(db)
  })

  it('adds ended_at to announcements, null for every announcement that existed', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 46),
    )
    seed(db)
    db.prepare(
      `INSERT INTO event_announcements (id, event_id, text, at, kind, duration_seconds, countdown_seconds, created_at)
       VALUES ('a-old', 'e-one', 'Gateau', ?, 'fullscreen', 30, 0, ?)`,
    ).run(AT, AT)

    migrate(db, migrations)

    expect(db.prepare('SELECT id, ended_at FROM event_announcements').all()).toEqual([
      { id: 'a-old', ended_at: null },
    ])
    closeDatabase(db)
  })

  it('goes with its event (ON DELETE CASCADE)', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    remote(db)

    db.prepare(`DELETE FROM events WHERE id = 'e-one'`).run()

    expect(db.prepare('SELECT COUNT(*) AS n FROM event_wall_remote').get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('stops featuring a photograph that is erased (ON DELETE SET NULL) and keeps the row', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)
    remote(db, 'p-one')

    db.prepare(`DELETE FROM photos WHERE id = 'p-one'`).run()

    expect(
      db.prepare('SELECT event_id, paused_at, featured_photo_id FROM event_wall_remote').all(),
    ).toEqual([{ event_id: 'e-one', paused_at: AT, featured_photo_id: null }])
    closeDatabase(db)
  })

  it('refuses a row for an event that does not exist, and a photograph that does not exist', () => {
    const db = freshDb()
    migrate(db, migrations)
    seed(db)

    expect(() =>
      db
        .prepare(`INSERT INTO event_wall_remote (event_id, updated_at) VALUES ('nobody', ?)`)
        .run(AT),
    ).toThrow(/FOREIGN KEY/)
    expect(() => remote(db, 'p-ghost')).toThrow(/FOREIGN KEY/)
    closeDatabase(db)
  })
})

describe('migration 047: the preparation facts (spec 41)', () => {
  const AT = '2026-12-02T20:00:00.000Z'

  it('leaves a row of event_preparation as it was, "no invitation" null', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 47),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e-one', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, ?)`,
    ).run(AT)
    db.prepare("INSERT INTO event_preparation (event_id, print_opened_at) VALUES ('e-one', ?)").run(
      AT,
    )

    migrate(db, migrations)

    expect(
      db.prepare('SELECT print_opened_at, invitations_declined_at FROM event_preparation').all(),
    ).toEqual([{ print_opened_at: AT, invitations_declined_at: null }])
    closeDatabase(db)
  })
})

describe('migration 048: Dutch and Brazilian Portuguese (seven languages)', () => {
  const AT = '2026-12-03T12:00:00.000Z'

  /** A 3.21 database: a client with a member and an event, an invitation, a signup request. */
  const seededAt47 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 48),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO clients (id, name, created_at, locale) VALUES ('c', 'Les Martin', ?, 'it')`,
    ).run(AT)
    db.prepare(
      `INSERT INTO client_members (client_id, user_id, role, granted_at) VALUES ('c', 'u', 'owner', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at, client_id)
       VALUES ('e', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, ?, 'c')`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, title, language, updated_at, rsvp_enabled,
                                  rsvp_form, practical_info, address_after_reply)
       VALUES ('e', 'tok', 1, 'Noces « de Léa »', 'es', ?, 1, '{"meals":true}', '{"parking":"oui"}', 1)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at, client_id)
       VALUES ('s', 'new@example.test', 'Les Martin', 'de', 'unconfirmed', ?, 'c')`,
    ).run(AT)
    return db
  }

  it('copies every invitation and signup request, column for column', () => {
    const db = seededAt47()
    const invites = db.prepare('SELECT * FROM guest_invites').all()
    const signups = db.prepare('SELECT * FROM signup_requests').all()

    // Up to 048 only: a later migration adds columns to guest_invites, which is not what this test is about.
    migrate(
      db,
      migrations.filter((migration) => migration.id <= 48),
    )

    expect(db.prepare('SELECT * FROM guest_invites').all()).toEqual(invites)
    expect(db.prepare('SELECT * FROM signup_requests').all()).toEqual(signups)
    closeDatabase(db)
  })

  it('carries each client’s language into mail_locale and drops no row that references a client', () => {
    const db = seededAt47()

    migrate(db, migrations)

    expect(db.prepare('SELECT mail_locale FROM clients').all()).toEqual([{ mail_locale: 'it' }])
    expect(db.prepare('SELECT client_id FROM client_members').all()).toEqual([{ client_id: 'c' }])
    expect(db.prepare('SELECT client_id FROM events').all()).toEqual([{ client_id: 'c' }])
    expect(db.prepare('SELECT client_id FROM signup_requests').all()).toEqual([{ client_id: 'c' }])
    expect(db.pragma('foreign_key_check')).toEqual([])
    closeDatabase(db)
  })

  it('recreates the six signup indexes under their names, the one-unconfirmed rule included', () => {
    const db = seededAt47()

    migrate(db, migrations)

    expect(indexNames(db).filter((name) => name.startsWith('idx_signup_requests'))).toEqual(
      [
        'idx_signup_requests_client_id',
        'idx_signup_requests_decided_by',
        'idx_signup_requests_email',
        'idx_signup_requests_invitation_token_id',
        'idx_signup_requests_one_unconfirmed',
        'idx_signup_requests_status',
      ].sort(),
    )
    expect(() =>
      db
        .prepare(
          `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at)
           VALUES ('s2', 'new@example.test', 'Twice', 'fr', 'unconfirmed', ?)`,
        )
        .run(AT),
    ).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it.each(['nl', 'pt'])('accepts %s in the three language columns', (language) => {
    const db = seededAt47()
    migrate(db, migrations)

    db.prepare('UPDATE guest_invites SET language = ?').run(language)
    db.prepare('UPDATE signup_requests SET locale = ?').run(language)
    db.prepare('UPDATE clients SET mail_locale = ?').run(language)

    expect(db.prepare('SELECT mail_locale FROM clients').get()).toEqual({ mail_locale: language })
    closeDatabase(db)
  })

  it('still refuses a language nobody translated', () => {
    const db = seededAt47()
    migrate(db, migrations)

    expect(() => db.prepare("UPDATE guest_invites SET language = 'xx'").run()).toThrow(/CHECK/)
    expect(() => db.prepare("UPDATE signup_requests SET locale = 'xx'").run()).toThrow(/CHECK/)
    expect(() => db.prepare("UPDATE clients SET mail_locale = 'xx'").run()).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('migration 052: mails to the guests who ask for them (spec 45)', () => {
  const AT = '2026-12-17T12:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at)
       VALUES ('e', 'tok', 1, 'fr', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES ('r', 'e', 'Léa', 'yes', 1, 0, 'open', ?, ?)`,
    ).run(AT, AT)
    db.prepare(`INSERT INTO mail_daily_counts (day, count) VALUES ('2026-12-17', 4)`).run()
  }

  const contact = (db: Db, over: { stop?: string; recover?: string | null } = {}): void => {
    db.prepare(
      `INSERT INTO guest_rsvp_contacts (rsvp_id, event_id, email, stop_token, recover_token_hash, created_at)
       VALUES ('r', 'e', 'lea@example.test', ?, ?, ?)`,
    ).run(over.stop ?? 'stop-1', over.recover ?? null, AT)
  }

  const migratedFrom50 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 51),
    )
    seed(db)
    migrate(db, migrations)
    return db
  }

  it('adds the four tables and leaves every existing row as it was, the day count included', () => {
    const db = migratedFrom50()

    expect(tableNames(db)).toEqual(
      expect.arrayContaining([
        'guest_rsvp_contacts',
        'guest_address_changes',
        'guest_mail_notices',
        'guest_mail_throttle',
      ]),
    )
    expect(db.prepare(`SELECT day, count, guest_count FROM mail_daily_counts`).all()).toEqual([
      { day: '2026-12-17', count: 4, guest_count: 0 },
    ])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvps`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it('gives every invitation the switch on, and no tracked details, change or cancellation yet', () => {
    const db = migratedFrom50()

    expect(
      db
        .prepare(
          `SELECT guest_mails, mailed_details, details_changed_at, change_mails_sent,
                  last_change_mail_at, cancelled_at FROM guest_invites`,
        )
        .all(),
    ).toEqual([
      {
        guest_mails: 1,
        mailed_details: null,
        details_changed_at: null,
        change_mails_sent: 0,
        last_change_mail_at: null,
        cancelled_at: null,
      },
    ])
    closeDatabase(db)
  })

  it('refuses a switch that is not 0 or 1, details that are not JSON and a negative counter', () => {
    const db = migratedFrom50()

    expect(() => db.prepare(`UPDATE guest_invites SET guest_mails = 2`).run()).toThrow(/CHECK/)
    expect(() => db.prepare(`UPDATE guest_invites SET mailed_details = 'nope'`).run()).toThrow(
      /CHECK/,
    )
    expect(() => db.prepare(`UPDATE guest_invites SET change_mails_sent = -1`).run()).toThrow(
      /CHECK/,
    )
    expect(() => db.prepare(`UPDATE mail_daily_counts SET guest_count = -1`).run()).toThrow(/CHECK/)
    db.prepare(`UPDATE guest_invites SET mailed_details = '{"startsLocal":null}'`).run()
    closeDatabase(db)
  })

  it('refuses an outcome that is neither sent nor skipped, and indexes the queue by deadline, unsettled rows only', () => {
    const db = migratedFrom50()
    const note = (outcome: string | null) =>
      db
        .prepare(
          `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key, sent_at, outcome)
           VALUES ('r', 'e', 'receipt', ?, ?, ?)`,
        )
        .run('k-' + String(outcome), AT, outcome)

    expect(() => note('maybe')).toThrow(/CHECK/)
    note('sent')
    note('skipped')
    note(null)
    expect(
      db.prepare(`SELECT sql FROM sqlite_master WHERE name = 'idx_guest_mail_notices_due'`).get(),
    ).toEqual({
      sql: expect.stringContaining('WHERE sent_at IS NULL'),
    })
    closeDatabase(db)
  })

  it('keeps the day count of address changes with the reply, not with its address', () => {
    const db = migratedFrom50()
    contact(db)
    db.prepare(
      `INSERT INTO guest_address_changes (rsvp_id, day, changes) VALUES ('r', '2026-12-17', 3)`,
    ).run()

    db.prepare(`DELETE FROM guest_rsvp_contacts WHERE rsvp_id = 'r'`).run()
    expect(db.prepare(`SELECT changes FROM guest_address_changes`).all()).toEqual([{ changes: 3 }])
    expect(() => db.prepare(`UPDATE guest_address_changes SET changes = -1`).run()).toThrow(/CHECK/)
    db.prepare(`DELETE FROM guest_rsvps WHERE id = 'r'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_address_changes`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('holds one address per reply, and never two replies with the same stop token', () => {
    const db = migratedFrom50()
    contact(db)

    expect(() => contact(db, { stop: 'stop-2' })).toThrow(/UNIQUE|PRIMARY KEY/)
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES ('r2', 'e', 'Sacha', 'yes', 1, 0, 'open', ?, ?)`,
    ).run(AT, AT)
    expect(() =>
      db
        .prepare(
          `INSERT INTO guest_rsvp_contacts (rsvp_id, event_id, email, stop_token, created_at)
           VALUES ('r2', 'e', 'sacha@example.test', 'stop-1', ?)`,
        )
        .run(AT),
    ).toThrow(/UNIQUE/)
    closeDatabase(db)
  })

  it('lets two replies share one address: a couple, a family', () => {
    const db = migratedFrom50()
    contact(db)
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES ('r2', 'e', 'Sacha', 'yes', 1, 0, 'open', ?, ?)`,
    ).run(AT, AT)

    db.prepare(
      `INSERT INTO guest_rsvp_contacts (rsvp_id, event_id, email, stop_token, created_at)
       VALUES ('r2', 'e', 'lea@example.test', 'stop-2', ?)`,
    ).run(AT)

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvp_contacts`).get()).toEqual({ n: 2 })
    closeDatabase(db)
  })

  it('takes the address, the notices and nothing else of a reply with it when the reply is erased', () => {
    const db = migratedFrom50()
    contact(db)
    db.prepare(
      `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key, sent_at) VALUES ('r', 'e', 'receipt', 'once', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guest_mail_throttle (scope, kind, day, count) VALUES ('addr:abc', 'receipt', '2026-12-17', 2)`,
    ).run()

    db.prepare(`DELETE FROM guest_rsvps WHERE id = 'r'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvp_contacts`).get()).toEqual({ n: 0 })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_mail_notices`).get()).toEqual({ n: 0 })
    // The counters depend on no reply: erasing one and giving it again does not reset them.
    expect(db.prepare(`SELECT count FROM guest_mail_throttle`).all()).toEqual([{ count: 2 }])
    closeDatabase(db)
  })

  it('takes the address and the notices with the event, which is how a client erasure and the purge reach them', () => {
    const db = migratedFrom50()
    contact(db)
    db.prepare(
      `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key) VALUES ('r', 'e', 'cancelled', 'once')`,
    ).run()

    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()

    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvp_contacts`).get()).toEqual({ n: 0 })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_mail_notices`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('notes a mail once per reply, kind and key, and queues one with no sent_at and a limit', () => {
    const db = migratedFrom50()
    db.prepare(
      `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key, due_until)
       VALUES ('r', 'e', 'promoted', 'promoted@x', ?)`,
    ).run(AT)

    expect(() =>
      db
        .prepare(
          `INSERT INTO guest_mail_notices (rsvp_id, event_id, kind, key) VALUES ('r', 'e', 'promoted', 'promoted@x')`,
        )
        .run(),
    ).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(db.prepare(`SELECT sent_at, due_until FROM guest_mail_notices`).all()).toEqual([
      { sent_at: null, due_until: AT },
    ])
    closeDatabase(db)
  })

  it('counts a scope, kind and day once, and never a negative number', () => {
    const db = migratedFrom50()
    db.prepare(
      `INSERT INTO guest_mail_throttle (scope, kind, day, count) VALUES ('event:e', 'all', '2026-12-17', 1)`,
    ).run()

    expect(() =>
      db
        .prepare(
          `INSERT INTO guest_mail_throttle (scope, kind, day, count) VALUES ('event:e', 'all', '2026-12-17', 1)`,
        )
        .run(),
    ).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(() =>
      db
        .prepare(
          `INSERT INTO guest_mail_throttle (scope, kind, day, count) VALUES ('event:e', 'all', '2026-12-18', -1)`,
        )
        .run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('indexes the event of the address and of the notices, which the purge and the sweeps look up', () => {
    const db = migratedFrom50()

    expect(indexNames(db)).toEqual(
      expect.arrayContaining(['idx_guest_rsvp_contacts_event', 'idx_guest_mail_notices_event']),
    )
    closeDatabase(db)
  })

  it('names the invitation columns it adds', () => {
    const db = migratedFrom50()

    const columns = (
      db.prepare(`PRAGMA table_info(guest_invites)`).all() as { name: string }[]
    ).map((column) => column.name)
    expect(columns).toEqual(
      expect.arrayContaining([
        'guest_mails',
        'mailed_details',
        'details_changed_at',
        'change_mails_sent',
        'last_change_mail_at',
        'cancelled_at',
      ]),
    )
    closeDatabase(db)
  })
})

describe('migration 053: the recovery links of a reply (spec 45, G2)', () => {
  const AT = '2026-12-18T12:00:00.000Z'

  const seed = (db: Db): void => {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES ('r', 'e', 'Léa', 'yes', 1, 0, 'open', ?, ?)`,
    ).run(AT, AT)
  }
  const link = (db: Db, hash: string, rsvp = 'r', event = 'e'): void => {
    db.prepare(
      `INSERT INTO guest_recover_links (token_hash, rsvp_id, event_id, expires_at) VALUES (?, ?, ?, ?)`,
    ).run(hash, rsvp, event, AT)
  }
  const migratedFrom52 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 53),
    )
    seed(db)
    migrate(db, migrations)
    return db
  }

  it('adds the table and leaves the replies and the columns of 052 as they were', () => {
    const db = migratedFrom52()

    expect(tableNames(db)).toContain('guest_recover_links')
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_rsvps`).get()).toEqual({ n: 1 })
    expect(
      db
        .prepare(`SELECT name FROM pragma_table_info('guest_rsvp_contacts') ORDER BY cid`)
        .all()
        .map((row) => (row as { name: string }).name),
    ).toEqual(expect.arrayContaining(['recover_token_hash', 'recover_expires_at']))
    closeDatabase(db)
  })

  it('holds several links per reply, each digest once', () => {
    const db = migratedFrom52()

    link(db, 'h1')
    link(db, 'h2')

    expect(() => link(db, 'h1')).toThrow(/UNIQUE|PRIMARY KEY/)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_recover_links`).get()).toEqual({ n: 2 })
    closeDatabase(db)
  })

  it('refuses a link of a reply or an event that does not exist', () => {
    const db = migratedFrom52()

    expect(() => link(db, 'h1', 'nobody')).toThrow(/FOREIGN KEY/)
    expect(() => link(db, 'h1', 'r', 'nowhere')).toThrow(/FOREIGN KEY/)
    closeDatabase(db)
  })

  it('takes the links with their reply, and with their event', () => {
    const db = migratedFrom52()
    link(db, 'h1')
    db.prepare(`DELETE FROM guest_rsvps WHERE id = 'r'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_recover_links`).get()).toEqual({ n: 0 })

    db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES ('r', 'e', 'Léa', 'yes', 1, 0, 'open', ?, ?)`,
    ).run(AT, AT)
    link(db, 'h2')
    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM guest_recover_links`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('indexes the reply and the event of a link', () => {
    const db = migratedFrom52()

    expect(indexNames(db)).toEqual(
      expect.arrayContaining(['idx_guest_recover_links_rsvp', 'idx_guest_recover_links_event']),
    )
    closeDatabase(db)
  })
})

describe('migration 054: the guest-side timestamp of a reply (spec 45, G4)', () => {
  it('backfills it from updated_at for the replies guests wrote, and leaves the host-typed ones empty', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 54),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', '2026-12-18T12:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, '2026-12-18T12:00:00.000Z')`,
    ).run()
    const insert = db.prepare(
      `INSERT INTO guest_rsvps (id, event_id, name, answer, adults, kids, source, created_at, updated_at)
       VALUES (?, 'e', 'n', 'yes', 1, 0, ?, '2026-12-18T10:00:00.000Z', '2026-12-18T11:00:00.000Z')`,
    )
    insert.run('open', 'open')
    insert.run('household', 'household')
    insert.run('host', 'host')

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT id, guest_updated_at AS at FROM guest_rsvps ORDER BY id`).all(),
    ).toEqual([
      { id: 'host', at: null },
      { id: 'household', at: '2026-12-18T11:00:00.000Z' },
      { id: 'open', at: '2026-12-18T11:00:00.000Z' },
    ])
    closeDatabase(db)
  })
})

describe('migration 054: the mails that could not leave in time (spec 45)', () => {
  it('adds one counter per invitation, zero for the invitations that exist', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 54),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', '2026-12-18T12:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, '2026-12-18T12:00:00.000Z')`,
    ).run()
    db.prepare(
      `INSERT INTO guest_invites (event_id, token, enabled, language, updated_at) VALUES ('e', 'tok', 0, 'fr', '2026-12-18T12:00:00.000Z')`,
    ).run()

    migrate(db, migrations)

    expect(
      db
        .prepare(`SELECT unsent_guest_mails AS n, change_round_at AS round FROM guest_invites`)
        .get(),
    ).toEqual({
      n: 0,
      round: null,
    })
    expect(() => db.prepare(`UPDATE guest_invites SET unsent_guest_mails = -1`).run()).toThrow(
      /CHECK/,
    )
    closeDatabase(db)
  })
})

describe('migration 055: where a signup came from (the "Create your wall" line)', () => {
  const AT = '2026-12-17T10:00:00.000Z'

  const insertRequest = (db: Db, id: string, origin: string | null): void => {
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at, origin)
       VALUES (?, ?, 'Un espace', 'fr', 'unconfirmed', ?, ?)`,
    ).run(id, `${id}@example.test`, AT, origin)
  }

  const count = (db: Db, origin: string, requested = 1, opened = 0, day = '2026-12-17'): void => {
    db.prepare(
      `INSERT INTO signup_origin_counts (day, origin, requested, opened) VALUES (?, ?, ?, ?)`,
    ).run(day, origin, requested, opened)
  }

  it('accepts a null origin and the three origins, and refuses any other', () => {
    const db = freshDb()
    migrate(db, migrations)

    for (const origin of [null, 'gallery', 'invitation', 'feed']) {
      expect(() => insertRequest(db, `ok-${origin}`, origin)).not.toThrow()
    }
    for (const origin of ['direct', 'Gallery', 'wall', '', 'evt-1']) {
      expect(() => insertRequest(db, `bad-${origin}`, origin), origin).toThrow(
        /CHECK constraint failed/,
      )
    }
    closeDatabase(db)
  })

  it('reads origin null on the requests that existed', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 55),
    )
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at)
       VALUES ('old', 'old@example.test', 'Un espace', 'fr', 'unconfirmed', ?)`,
    ).run(AT)

    migrate(db, migrations)

    expect(db.prepare('SELECT id, origin FROM signup_requests').all()).toEqual([
      { id: 'old', origin: null },
    ])
    closeDatabase(db)
  })

  it('refuses a counter for an unknown origin, a malformed day and a negative count', () => {
    const db = freshDb()
    migrate(db, migrations)

    for (const origin of ['gallery', 'invitation', 'feed', 'direct']) {
      expect(() => count(db, origin)).not.toThrow()
    }
    expect(() => count(db, 'wall', 1, 0, '2026-12-18')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'feed', 1, 0, '17/12/2026')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'feed', -1, 0, '2026-12-19')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'feed', 0, -1, '2026-12-19')).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('holds one row per day and origin, and nothing that identifies anyone', () => {
    const db = freshDb()
    migrate(db, migrations)
    count(db, 'feed')

    expect(() => count(db, 'feed')).toThrow(/UNIQUE|PRIMARY KEY/)
    const columns = (
      db.prepare('PRAGMA table_info(signup_origin_counts)').all() as { name: string }[]
    ).map((c) => c.name)
    expect(columns).toEqual(['day', 'origin', 'requested', 'opened'])
    closeDatabase(db)
  })
})

describe('migration 061: which page of the showcase site a signup came from', () => {
  const AT = '2026-12-21T10:00:00.000Z'

  const insertRequest = (db: Db, id: string, sitePage: string | null): void => {
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at, site_page)
       VALUES (?, ?, 'Un espace', 'fr', 'unconfirmed', ?, ?)`,
    ).run(id, `${id}@example.test`, AT, sitePage)
  }

  const count = (db: Db, page: string, requested = 1, opened = 0, day = '2026-12-21'): void => {
    db.prepare(
      `INSERT INTO signup_site_page_counts (day, page, requested, opened) VALUES (?, ?, ?, ?)`,
    ).run(day, page, requested, opened)
  }

  it('accepts a null page and a short one, and refuses one over 80 characters', () => {
    const db = freshDb()
    migrate(db, migrations)

    for (const page of [null, 'accueil', 'a'.repeat(80)]) {
      expect(() => insertRequest(db, `ok-${page?.length ?? 'null'}`, page)).not.toThrow()
    }
    expect(() => insertRequest(db, 'bad', 'a'.repeat(81))).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('reads page null on the requests that existed', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 61),
    )
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at)
       VALUES ('old', 'old@example.test', 'Un espace', 'fr', 'unconfirmed', ?)`,
    ).run(AT)

    migrate(db, migrations)

    expect(db.prepare('SELECT id, site_page FROM signup_requests').all()).toEqual([
      { id: 'old', site_page: null },
    ])
    closeDatabase(db)
  })

  it('refuses a counter for an empty or long page, a malformed day and a negative count', () => {
    const db = freshDb()
    migrate(db, migrations)

    expect(() => count(db, 'accueil')).not.toThrow()
    expect(() => count(db, '', 1, 0, '2026-12-22')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'a'.repeat(81), 1, 0, '2026-12-22')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'accueil', 1, 0, '21/12/2026')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'accueil', -1, 0, '2026-12-23')).toThrow(/CHECK constraint failed/)
    expect(() => count(db, 'accueil', 0, -1, '2026-12-23')).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('holds one row per day and page, and nothing that identifies anyone', () => {
    const db = freshDb()
    migrate(db, migrations)
    count(db, 'accueil')

    expect(() => count(db, 'accueil')).toThrow(/UNIQUE|PRIMARY KEY/)
    const columns = (
      db.prepare('PRAGMA table_info(signup_site_page_counts)').all() as { name: string }[]
    ).map((c) => c.name)
    expect(columns).toEqual(['day', 'page', 'requested', 'opened'])
    closeDatabase(db)
  })
})

describe('migration 062: the point of interest of a photograph (spec 53, P2)', () => {
  const insert = (db: Db, id: string, x: number | null, y: number | null): void => {
    db.prepare('UPDATE photos SET auto_focal_x = ?, auto_focal_y = ? WHERE id = ?').run(x, y, id)
  }

  const seeded = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 62),
    )
    db.exec(`
      PRAGMA foreign_keys = OFF;
      INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
        VALUES ('e1', 'u1', 'Noces', 'noces', 'JOINCODE', 'draft', '{}', 1, '2026-12-23T10:00:00.000Z');
      INSERT INTO photos (id, event_id, author_guest_id, status, content_hash, width, height, byte_size, created_at)
        VALUES ('p1', 'e1', 'g1', 'pending', '${'a'.repeat(64)}', 100, 100, 10, '2026-12-23T10:00:00.000Z');
    `)
    migrate(db, migrations)
    return db
  }

  it('leaves the photographs that existed without a point', () => {
    const db = seeded()

    expect(db.prepare('SELECT auto_focal_x, auto_focal_y FROM photos').all()).toEqual([
      { auto_focal_x: null, auto_focal_y: null },
    ])
    closeDatabase(db)
  })

  it('keeps a share of the picture and refuses anything outside 0 to 1', () => {
    const db = seeded()

    expect(() => insert(db, 'p1', 0, 1)).not.toThrow()
    expect(() => insert(db, 'p1', 1.01, 0.5)).toThrow(/CHECK constraint failed/)
    expect(() => insert(db, 'p1', 0.5, -0.01)).toThrow(/CHECK constraint failed/)
    closeDatabase(db)
  })

  it('answers what is left to find from a partial index', () => {
    const db = seeded()

    const plan = db
      .prepare(
        `EXPLAIN QUERY PLAN SELECT DISTINCT event_id FROM photos
          WHERE auto_focal_x IS NULL AND media_kind = 'photo' AND is_test = 0`,
      )
      .all() as { detail: string }[]

    expect(plan.map((row) => row.detail).join(' ')).toContain('idx_photos_awaiting_auto_focal')
    closeDatabase(db)
  })
})

describe('migration 056: the co-host role', () => {
  const AT = '2026-12-17T12:00:00.000Z'
  const LATER = '2027-01-01T00:00:00.000Z'

  /** A 3.26 database: an owner, a moderator, an event, two invitations and a signup that points at one. */
  const seededAt55 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 56),
    )
    for (const id of ['owner', 'mod']) {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, 'x', ?)`,
      ).run(id, `${id}@example.test`, AT)
    }
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'owner', 'e', 'e', 'JOINCODE', 'draft', '{}', 1, ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at, rsvp_seen_at, rsvp_digest, rsvp_digest_at)
       VALUES ('e', 'owner', 'owner', ?, ?, 1, ?)`,
    ).run(AT, '2026-12-16T09:00:00.000Z', '2026-12-16T10:00:00.000Z')
    db.prepare(
      `INSERT INTO event_memberships (event_id, user_id, role, granted_at) VALUES ('e', 'mod', 'moderator', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO account_tokens (id, purpose, token_digest, email, event_id, event_role, delivery,
                                   created_by, created_at, expires_at)
       VALUES ('t1', 'invitation', ?, 'a@example.test', 'e', 'moderator', 'link', 'owner', ?, ?)`,
    ).run('a'.repeat(64), AT, LATER)
    db.prepare(
      `INSERT INTO account_tokens (id, purpose, token_digest, email, delivery, created_at, expires_at)
       VALUES ('t2', 'passwordReset', ?, 'b@example.test', 'link', ?, ?)`,
    ).run('b'.repeat(64), AT, LATER)
    db.prepare(
      `INSERT INTO signup_requests (id, email, client_name, locale, status, created_at, invitation_token_id)
       VALUES ('s', 'new@example.test', 'Les Martin', 'fr', 'pending', ?, 't1')`,
    ).run(AT)
    return db
  }

  it('056 keeps every membership row and its replies columns', () => {
    const db = seededAt55()
    const before = db.prepare('SELECT * FROM event_memberships ORDER BY user_id').all()

    migrate(db, migrations)

    expect(db.prepare('SELECT * FROM event_memberships ORDER BY user_id').all()).toEqual(before)
    expect(
      db
        .prepare(`SELECT rsvp_digest, rsvp_seen_at FROM event_memberships WHERE user_id = 'owner'`)
        .get(),
    ).toEqual({ rsvp_digest: 1, rsvp_seen_at: '2026-12-16T09:00:00.000Z' })
    closeDatabase(db)
  })

  it('056 keeps the columns in the same order, the primary key and the user index', () => {
    const db = seededAt55()
    const columns = (): unknown[] =>
      (
        db.prepare(`PRAGMA table_info(event_memberships)`).all() as {
          name: string
          pk: number
          notnull: number
          dflt_value: string | null
        }[]
      ).map(({ name, pk, notnull, dflt_value }) => ({ name, pk, notnull, dflt_value }))
    const before = columns()

    migrate(db, migrations)

    expect(columns()).toEqual(before)
    expect(indexNames(db)).toContain('idx_memberships_user')
    expect(
      (db.prepare(`PRAGMA index_info(idx_memberships_user)`).all() as { name: string }[]).map(
        (column) => column.name,
      ),
    ).toEqual(['user_id', 'event_id'])
    expect(db.pragma('foreign_key_check')).toEqual([])
    closeDatabase(db)
  })

  it('056 accepts cohost and still refuses an unknown role', () => {
    const db = seededAt55()
    migrate(db, migrations)

    db.prepare(`UPDATE event_memberships SET role = 'cohost' WHERE user_id = 'mod'`).run()

    expect(db.prepare(`SELECT role FROM event_memberships WHERE user_id = 'mod'`).get()).toEqual({
      role: 'cohost',
    })
    expect(() =>
      db.prepare(`UPDATE event_memberships SET role = 'admin' WHERE user_id = 'mod'`).run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('056 keeps the cascade of a deleted event and of a deleted account', () => {
    const db = seededAt55()
    migrate(db, migrations)

    db.prepare(`DELETE FROM users WHERE id = 'mod'`).run()
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_memberships').get()).toEqual({ n: 1 })
    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()
    expect(db.prepare('SELECT COUNT(*) AS n FROM event_memberships').get()).toEqual({ n: 0 })
    closeDatabase(db)
  })

  it('056 leaves signup_requests.invitation_token_id intact', () => {
    const db = seededAt55()

    migrate(db, migrations)

    expect(db.prepare(`SELECT invitation_token_id FROM signup_requests`).all()).toEqual([
      { invitation_token_id: 't1' },
    ])
    expect(db.prepare('SELECT COUNT(*) AS n FROM account_tokens').get()).toEqual({ n: 2 })
    closeDatabase(db)
  })

  it('056 backfills granted_event_role from event_role, and leaves other tokens null', () => {
    const db = seededAt55()

    migrate(db, migrations)

    expect(
      db.prepare(`SELECT id, event_role, granted_event_role FROM account_tokens ORDER BY id`).all(),
    ).toEqual([
      { id: 't1', event_role: 'moderator', granted_event_role: 'moderator' },
      { id: 't2', event_role: null, granted_event_role: null },
    ])
    closeDatabase(db)
  })

  it('056 accepts cohost in granted_event_role, refuses an unknown one, and event_role keeps its old list', () => {
    const db = seededAt55()
    migrate(db, migrations)

    db.prepare(`UPDATE account_tokens SET granted_event_role = 'cohost' WHERE id = 't1'`).run()

    expect(() =>
      db.prepare(`UPDATE account_tokens SET granted_event_role = 'owner' WHERE id = 't1'`).run(),
    ).toThrow(/CHECK/)
    expect(() =>
      db.prepare(`UPDATE account_tokens SET event_role = 'cohost' WHERE id = 't1'`).run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })
})

describe('migration 057: the photo-book drafts and the validated columns', () => {
  const AT = '2026-12-19T12:00:00.000Z'
  const PLAN = '{"chapters":[],"pages":[{"template":"title","slots":[]}]}'

  /** A 3.26 database: an event with a `done` book, a plan, and the request that made it. */
  const seededAt56 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 57),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('owner', 'o@example.test', 'x', ?)`,
    ).run(AT)
    for (const id of ['e', 'f']) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
         VALUES (?, 'owner', ?, ?, ?, 'draft', '{}', 1, ?)`,
      ).run(id, id, id, id.toUpperCase().repeat(6), AT)
    }
    db.prepare(
      `INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at, done_at, photo_count,
                                skipped_count, page_count, byte_size, expires_at, plan_json, selected_count)
       VALUES ('e', 'done', '{"title":"Mariage"}', ?, ?, ?, 12, 1, 24, 5000, ?, ?, 12)`,
    ).run(AT, AT, AT, '2027-01-01T00:00:00.000Z', PLAN)
    db.prepare(
      `INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at)
       VALUES ('f', 'queued', '{"title":"Gala"}', ?, ?)`,
    ).run(AT, AT)
    db.prepare(`INSERT INTO album_book_requests (event_id, requested_at) VALUES ('e', ?)`).run(AT)
    return db
  }

  it('057 keeps every book row and reads it as an automatic book of version 0', () => {
    const db = seededAt56()
    migrate(db, migrations)

    expect(
      db
        .prepare(
          `SELECT event_id, status, options_json, photo_count, page_count, byte_size, plan_json, selected_count,
                  version, from_draft_revision, validated_plan_json, validated_edits_json
             FROM album_books ORDER BY event_id`,
        )
        .all(),
    ).toEqual([
      {
        event_id: 'e',
        status: 'done',
        options_json: '{"title":"Mariage"}',
        photo_count: 12,
        page_count: 24,
        byte_size: 5000,
        plan_json: PLAN,
        selected_count: 12,
        version: 0,
        from_draft_revision: null,
        validated_plan_json: null,
        validated_edits_json: null,
      },
      {
        event_id: 'f',
        status: 'queued',
        options_json: '{"title":"Gala"}',
        photo_count: null,
        page_count: null,
        byte_size: null,
        plan_json: null,
        selected_count: null,
        version: 0,
        from_draft_revision: null,
        validated_plan_json: null,
        validated_edits_json: null,
      },
    ])
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_book_requests`).get()).toEqual({ n: 1 })
    closeDatabase(db)
  })

  it('057 adds the four columns to album_books without rebuilding it (same columns before them, same CHECKs)', () => {
    const db = seededAt56()
    const before = (db.prepare(`PRAGMA table_info(album_books)`).all() as { name: string }[]).map(
      (column) => column.name,
    )
    migrate(db, migrations)
    const after = (db.prepare(`PRAGMA table_info(album_books)`).all() as { name: string }[]).map(
      (column) => column.name,
    )

    expect(after).toEqual([
      ...before,
      'version',
      'from_draft_revision',
      'validated_plan_json',
      'validated_edits_json',
    ])
    expect(() =>
      db.prepare(`UPDATE album_books SET status = 'weird' WHERE event_id = 'e'`).run(),
    ).toThrow(/CHECK/)
    closeDatabase(db)
  })

  it('057 creates the drafts table: one row per event, valid JSON only, removed with the event', () => {
    const db = seededAt56()
    migrate(db, migrations)
    const insert = (event: string, plan = '{}'): void => {
      db.prepare(
        `INSERT INTO album_book_drafts (event_id, revision, page_seq, options_json, plan_json, edits_json,
                                        acks_json, notices_json, created_at, updated_at)
         VALUES (?, 1, 1, '{}', ?, '{}', '[]', '[]', ?, ?)`,
      ).run(event, plan, AT, AT)
    }

    insert('e')
    expect(() => insert('e')).toThrow(/UNIQUE|PRIMARY/)
    expect(() => insert('f', 'not json')).toThrow(/CHECK/)
    expect(() => insert('nobody')).toThrow(/FOREIGN KEY/)
    expect(() =>
      db.prepare(`UPDATE album_book_drafts SET revision = -1 WHERE event_id = 'e'`).run(),
    ).toThrow(/CHECK/)

    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_book_drafts`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 058: a request a book made void is given back for good', () => {
  const AT = '2026-12-19T12:00:00.000Z'
  const T2 = '2026-12-19T13:00:00.000Z'

  it('058 refunds the requests of the failed and removal-stale books, and only those', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 58),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('owner', 'o@example.test', 'x', ?)`,
    ).run(AT)
    const books: [string, string, string | null][] = [
      ['a', 'failed', null],
      ['b', 'stale', 'photoRemoved'],
      ['c', 'stale', 'fileMissing'],
      ['d', 'done', null],
    ]
    for (const [id, status, reason] of books) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
         VALUES (?, 'owner', ?, ?, ?, 'draft', '{}', 1, ?)`,
      ).run(id, id, id, id.toUpperCase().repeat(6), AT)
      db.prepare(
        `INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at, stale_reason, failure_code)
         VALUES (?, ?, '{}', ?, ?, ?, ?)`,
      ).run(id, status, T2, T2, reason, status === 'failed' ? 'unexpected' : null)
      // An older request of the same event stays counted; the book's own is the one given back.
      db.prepare(`INSERT INTO album_book_requests (event_id, requested_at) VALUES (?, ?)`).run(
        id,
        AT,
      )
      db.prepare(`INSERT INTO album_book_requests (event_id, requested_at) VALUES (?, ?)`).run(
        id,
        T2,
      )
    }
    migrate(db, migrations)
    expect(
      db
        .prepare(`SELECT event_id, requested_at, refunded FROM album_book_requests ORDER BY id`)
        .all()
        .filter((row) => (row as { refunded: number }).refunded === 1),
    ).toEqual([
      { event_id: 'a', requested_at: T2, refunded: 1 },
      { event_id: 'b', requested_at: T2, refunded: 1 },
    ])
    expect(
      db.prepare(`SELECT COUNT(*) AS n FROM album_book_requests WHERE refunded = 0`).get(),
    ).toEqual({ n: 6 })
    closeDatabase(db)
  })
})

describe('migration 059: a mission changed under a book', () => {
  const AT = '2026-12-20T12:00:00.000Z'

  const seededAt58 = (): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 59),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('owner', 'o@example.test', 'x', ?)`,
    ).run(AT)
    for (const id of ['e', 'f']) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
         VALUES (?, 'owner', ?, ?, ?, 'draft', '{}', 1, ?)`,
      ).run(id, id, id, id.toUpperCase().repeat(6), AT)
    }
    db.prepare(
      `INSERT INTO album_books (event_id, status, options_json, requested_at, snapshot_at, invalidated_at,
                                stale_reason, version, from_draft_revision, validated_plan_json, validated_edits_json)
       VALUES ('e', 'stale', '{"title":"Mariage"}', ?, ?, ?, 'photoRemoved', 2, 7, '{"p":1}', '{"e":1}')`,
    ).run(AT, AT, AT)
    return db
  }

  it('059 keeps every row and every column of the books it rebuilds', () => {
    const db = seededAt58()
    const before = db.prepare(`SELECT * FROM album_books`).all()
    migrate(db, migrations)
    expect(db.prepare(`SELECT * FROM album_books`).all()).toEqual(before)
    closeDatabase(db)
  })

  it('059 accepts missionChanged as a stale reason, and still refuses any other word', () => {
    const db = seededAt58()
    const stale = (reason: string) =>
      db.prepare(`UPDATE album_books SET stale_reason = ? WHERE event_id = 'e'`).run(reason)
    expect(() => stale('missionChanged')).toThrow()
    migrate(db, migrations)
    expect(() => stale('missionChanged')).not.toThrow()
    expect(() => stale('somethingElse')).toThrow()
    closeDatabase(db)
  })

  it('059 recreates the two indexes under their names and keeps the book removed with its event', () => {
    const db = seededAt58()
    migrate(db, migrations)
    const names = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'album_books'`)
      .all()
      .map((row) => (row as { name: string }).name)
    expect(names).toEqual(
      expect.arrayContaining(['idx_album_books_status', 'idx_album_books_expires']),
    )
    db.pragma('foreign_keys = ON')
    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM album_books`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 060: the event menus (spec 52)', () => {
  const AT = '2026-12-21T10:00:00.000Z'

  it('adds the table, leaves an existing event untouched, and erases a menu with its event', () => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 60),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@example.test', 'x', ?)`,
    ).run(AT)
    db.prepare(
      `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at)
       VALUES ('e', 'u', 'Gala', 'gala', 'JOINCODE', 'draft', '{}', 1, ?)`,
    ).run(AT)

    migrate(db, migrations)

    const columns = db.prepare(`PRAGMA table_info(event_menus)`).all() as { name: string }[]
    expect(columns.map((column) => column.name)).toEqual([
      'event_id',
      'menu',
      'show_on_invite',
      'updated_at',
    ])
    expect(db.prepare(`SELECT name FROM events`).all()).toEqual([{ name: 'Gala' }])
    db.prepare(
      `INSERT INTO event_menus (event_id, menu, updated_at) VALUES ('e', '{"courses":[]}', ?)`,
    ).run(AT)
    expect(db.prepare(`SELECT show_on_invite FROM event_menus`).get()).toEqual({
      show_on_invite: 1,
    })
    db.prepare(`DELETE FROM events WHERE id = 'e'`).run()
    expect(db.prepare(`SELECT COUNT(*) AS n FROM event_menus`).get()).toEqual({ n: 0 })
    closeDatabase(db)
  })
})

describe('migration 063: one date per evening', () => {
  const NOON = '2026-09-12T12:00:00.000Z'
  const EVENING = '2026-09-13T18:30:00.000Z'
  const ZONE = 'America/Montreal'
  const trace = (startsAt: string, startsLocal: string): string =>
    JSON.stringify({ startsAt, startsLocal, venueName: null, address: null })

  interface Seed {
    readonly id: string
    readonly startsAt: string | null
    readonly invite?: {
      readonly startsAt: string | null
      readonly endsAt?: string | null
      readonly mailed?: string | null
    }
  }

  const upgraded = (seeds: readonly Seed[]): Db => {
    const db = freshDb()
    migrate(
      db,
      migrations.filter((migration) => migration.id < 63),
    )
    db.prepare(
      `INSERT INTO users (id, email, password_hash, created_at)
       VALUES ('u1', 'hote@example.test', 'x', '2026-01-01T00:00:00.000Z')`,
    ).run()
    for (const [index, seed] of seeds.entries()) {
      db.prepare(
        `INSERT INTO events (id, owner_id, name, slug, join_code, status, settings, quota_bytes, created_at,
                             starts_at)
         VALUES (@id, 'u1', 'Fête', @id, @code, 'live', '{}', 1000, '2026-01-01T00:00:00.000Z', @startsAt)`,
      ).run({ id: seed.id, code: `AAAAA${index + 2}`, startsAt: seed.startsAt })
      if (seed.invite === undefined) continue
      db.prepare(
        `INSERT INTO guest_invites (event_id, token, enabled, starts_at, ends_at, time_zone, language,
                                    updated_at, mailed_details)
         VALUES (@id, @token, 1, @startsAt, @endsAt, @zone, 'fr', '2026-01-01T00:00:00.000Z', @mailed)`,
      ).run({
        id: seed.id,
        token: seed.id.padEnd(16, '0').toUpperCase(),
        startsAt: seed.invite.startsAt,
        endsAt: seed.invite.endsAt ?? null,
        zone: seed.invite.startsAt === null ? null : ZONE,
        mailed: seed.invite.mailed ?? null,
      })
    }
    migrate(db, migrations)
    return db
  }

  const dateOf = (db: Db, id: string): unknown =>
    db
      .prepare(
        `SELECT starts_at, ends_at, time_zone, start_time_known, date_saved_at FROM events WHERE id = ?`,
      )
      .get(id)

  const traceOf = (db: Db, id: string): unknown =>
    db
      .prepare(`SELECT mailed_details, details_changed_at FROM guest_invites WHERE event_id = ?`)
      .get(id)

  it('gives the invitation’s date the last word, and reads an hour in it', () => {
    const db = upgraded([
      { id: 'differs', startsAt: NOON, invite: { startsAt: EVENING } },
      { id: 'only-invite', startsAt: null, invite: { startsAt: EVENING } },
      {
        id: 'with-end',
        startsAt: NOON,
        invite: { startsAt: NOON, endsAt: EVENING },
      },
    ])

    for (const id of ['differs', 'only-invite']) {
      expect(dateOf(db, id), id).toEqual({
        starts_at: EVENING,
        ends_at: null,
        time_zone: ZONE,
        start_time_known: 1,
        date_saved_at: null,
      })
    }
    expect(dateOf(db, 'with-end')).toMatchObject({ ends_at: EVENING, start_time_known: 1 })
    closeDatabase(db)
  })

  it('knows no hour of a noon the invitation form copied back, and brings its trace to the day', () => {
    const db = upgraded([
      {
        id: 'same',
        startsAt: NOON,
        invite: { startsAt: NOON, mailed: trace(NOON, '2026-09-12T08:00') },
      },
    ])

    expect(dateOf(db, 'same')).toMatchObject({ time_zone: ZONE, start_time_known: 0 })
    expect(traceOf(db, 'same')).toEqual({
      mailed_details: trace('2026-09-12', '2026-09-12'),
      details_changed_at: null,
    })
    closeDatabase(db)
  })

  it('leaves alone a trace of another date', () => {
    const older = trace(EVENING, '2026-09-13T14:30')
    const db = upgraded([
      { id: 'moved', startsAt: NOON, invite: { startsAt: NOON, mailed: older } },
    ])

    expect(traceOf(db, 'moved')).toEqual({ mailed_details: older, details_changed_at: null })
    closeDatabase(db)
  })

  it('leaves alone the trace of an invitation whose hour is known, differing or with an end', () => {
    const differs = trace(EVENING, '2026-09-13T14:30')
    const ended = trace(NOON, '2026-09-12T08:00')
    const db = upgraded([
      { id: 'differs', startsAt: NOON, invite: { startsAt: EVENING, mailed: differs } },
      { id: 'ended', startsAt: NOON, invite: { startsAt: NOON, endsAt: EVENING, mailed: ended } },
    ])

    expect(traceOf(db, 'differs')).toEqual({ mailed_details: differs, details_changed_at: null })
    expect(traceOf(db, 'ended')).toEqual({ mailed_details: ended, details_changed_at: null })
    closeDatabase(db)
  })

  it('counts the sixty days from the upgrade wherever no invitation had dated the event', () => {
    const before = Date.now()
    const db = upgraded([
      { id: 'inherits', startsAt: NOON, invite: { startsAt: null } },
      { id: 'no-invite', startsAt: NOON },
      { id: 'undated', startsAt: null, invite: { startsAt: null } },
    ])

    const saved = (dateOf(db, 'inherits') as { date_saved_at: string }).date_saved_at
    expect(saved).toBe(new Date(saved).toISOString())
    expect(Math.abs(Date.parse(saved) - before)).toBeLessThan(60_000)
    expect(dateOf(db, 'no-invite')).toMatchObject({
      starts_at: NOON,
      time_zone: null,
      date_saved_at: expect.any(String),
    })
    expect(dateOf(db, 'undated')).toMatchObject({ date_saved_at: null, start_time_known: 0 })
    closeDatabase(db)
  })

  it('removes the invitation’s date columns and indexes the event’s', () => {
    const db = upgraded([])

    const columns = (db.pragma('table_info(guest_invites)') as { name: string }[]).map(
      (column) => column.name,
    )
    expect(columns).not.toContain('starts_at')
    expect(columns).not.toContain('ends_at')
    expect(columns).not.toContain('time_zone')
    expect(indexNames(db)).toContain('idx_events_starts_at')
    expect(indexNames(db)).not.toContain('idx_guest_invites_starts_at')
    closeDatabase(db)
  })
})
